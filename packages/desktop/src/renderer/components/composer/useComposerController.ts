/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { Message } from '@arco-design/web-react';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { SessionRef } from '@/common/adapter/ipcBridge';
import { getSendBoxDraftHook, type FileOrFolderItem } from '@/renderer/hooks/chat/useSendBoxDraft';
import { createSetUploadFile, useSendBoxFiles } from '@/renderer/hooks/chat/useSendBoxFiles';
import { useOpenFileSelector } from '@/renderer/hooks/file/useOpenFileSelector';
import { useLatestRef } from '@/renderer/hooks/ui/useLatestRef';
import {
  useConversationCommandQueue,
  type ConversationCommandQueueItem,
} from '@/renderer/pages/conversation/platforms/useConversationCommandQueue';
import { useOptionalPreviewContext } from '@/renderer/pages/conversation/Preview/context/PreviewContext';
import { emitter, useAddEventListener } from '@/renderer/utils/emitter';
import { localSelectionItems, mergeFileSelectionItems } from '@/renderer/utils/file/fileSelection';
import { collectChatFileRefs, splitChatFileRefs } from '@/renderer/utils/file/messageFiles';
import { resolveSubmitIntent } from './composerModel';

export type ComposerPlatform = 'acp' | 'aionrs';
export type ComposerCommand = Pick<ConversationCommandQueueItem, 'input' | 'files' | 'sessions'>;
export type ComposerRuntimeGate = { hydrated: boolean; canSendMessage: boolean; isProcessing: boolean };

// Same draft stores as the existing send boxes, so a draft survives switching
// the preview setting on or off.
const useAcpDraft = getSendBoxDraftHook('acp', { _type: 'acp', atPath: [], content: '', uploadFile: [] });
const useAionrsDraft = getSendBoxDraftHook('aionrs', { _type: 'aionrs', atPath: [], content: '', uploadFile: [] });

const DRAFT_HOOKS = { acp: useAcpDraft, aionrs: useAionrsDraft } as const;

const EMPTY_AT_PATH: Array<string | FileOrFolderItem> = [];
const EMPTY_UPLOADS: string[] = [];

const useComposerDraft = (platform: ComposerPlatform, conversationId: string) => {
  // An adapter is always one platform for its whole life, so the store is fixed per mount.
  const useDraft = DRAFT_HOOKS[platform] as typeof useAcpDraft;
  const { data, mutate } = useDraft(conversationId);
  const atPath = data?.atPath ?? EMPTY_AT_PATH;
  const uploadFile = data?.uploadFile ?? EMPTY_UPLOADS;
  const content = data?.content ?? '';
  const setAtPath = useCallback(
    (next: Array<string | FileOrFolderItem>) => mutate((prev) => ({ ...prev, atPath: next })),
    [mutate]
  );
  const setContent = useCallback((next: string) => mutate((prev) => ({ ...prev, content: next })), [mutate]);
  const setUploadFile = createSetUploadFile(mutate as Parameters<typeof createSetUploadFile>[0], data);
  return { atPath, uploadFile, content, setAtPath, setUploadFile, setContent };
};

export type ComposerControllerArgs = {
  conversationId: string;
  platform: ComposerPlatform;
  /** Sends one message for real (adapter: the platform's send endpoint + error surfacing). */
  execute: (command: ComposerCommand) => Promise<void>;
  /** Stops the running turn (best-effort). */
  stop: () => Promise<void>;
  supportsMidturnDelivery: boolean;
  isBusy: boolean;
  runtimeGate: ComposerRuntimeGate;
};

/**
 * The conversation wiring every send box used to repeat: the draft, attachments,
 * `@` / `@@` references, the command queue, stop, and the cross-component events
 * (preview "add to chat", `sendbox.fill`, explorer file picks, message retry).
 * Platform adapters only supply how to send and how to stop.
 */
export const useComposerController = ({
  conversationId,
  platform,
  execute,
  stop,
  supportsMidturnDelivery,
  isBusy,
  runtimeGate,
}: ComposerControllerArgs) => {
  const { t } = useTranslation();
  const draft = useComposerDraft(platform, conversationId);
  const { atPath, uploadFile, content, setAtPath, setUploadFile, setContent } = draft;
  const [sessions, setSessions] = useState<SessionRef[]>([]);
  const contentRef = useLatestRef(content);
  const setContentRef = useLatestRef(setContent);
  const atPathRef = useLatestRef(atPath);
  const { handleFilesAdded, clearFiles } = useSendBoxFiles({ atPath, uploadFile, setAtPath, setUploadFile });
  const clearEvent = platform === 'acp' ? 'acp.selected.file.clear' : 'aionrs.selected.file.clear';

  const queue = useConversationCommandQueue({
    conversation_id: conversationId,
    enabled: true,
    isBusy,
    runtimeGate,
    onExecute: execute,
  });
  const { enqueue, remove, prioritize, resetActiveExecution } = queue;

  const takeAttachments = useCallback(() => {
    const files = collectChatFileRefs(uploadFile, atPath);
    const picked = sessions.length > 0 ? sessions : undefined;
    clearFiles();
    setSessions([]);
    emitter.emit(clearEvent);
    return { files, sessions: picked };
  }, [atPath, clearEvent, clearFiles, sessions, uploadFile]);

  /** The box's own submit (Enter / send / 立即插话). */
  const submit = useCallback(
    async (message: string): Promise<void | false> => {
      const intent = resolveSubmitIntent({ busy: isBusy, supportsMidturnDelivery });
      const picks = { atPath, uploadFile, sessions };
      const { files, sessions: picked } = takeAttachments();
      const command: ComposerCommand = picked ? { input: message, files, sessions: picked } : { input: message, files };
      if (intent === 'queue') {
        enqueue(command);
        Message.info(t('conversation.composer.queued'));
        return;
      }
      try {
        await execute(command);
      } catch {
        // The adapter already told the user why. Keep what they wrote: the box
        // puts the text back on `false`, the picks are restored here.
        setUploadFile(picks.uploadFile);
        setAtPath(picks.atPath);
        setSessions(picks.sessions);
        return false;
      }
    },
    [
      atPath,
      enqueue,
      execute,
      isBusy,
      sessions,
      setAtPath,
      setUploadFile,
      supportsMidturnDelivery,
      t,
      takeAttachments,
      uploadFile,
    ]
  );

  /** 「排队」: keep the typed message for after the current run. */
  const queueDraft = useCallback(() => {
    if (!content.trim()) return;
    const { files, sessions: picked } = takeAttachments();
    enqueue(picked ? { input: content, files, sessions: picked } : { input: content, files });
    setContent('');
  }, [content, enqueue, setContent, takeAttachments]);

  const stopRun = useCallback(async () => {
    try {
      await stop();
    } finally {
      resetActiveExecution('stop');
    }
  }, [resetActiveExecution, stop]);

  const editQueued = useCallback(
    (item: ConversationCommandQueueItem) => {
      remove(item.id);
      setContent(item.input);
      const { uploadFiles, atPath: restored } = splitChatFileRefs(item.files);
      setUploadFile(uploadFiles);
      setAtPath(restored);
      if (item.sessions?.length) setSessions(item.sessions);
      emitter.emit(clearEvent);
    },
    [clearEvent, remove, setAtPath, setContent, setUploadFile]
  );

  const sendQueuedNow = useCallback(
    async (item: ConversationCommandQueueItem) => {
      if (supportsMidturnDelivery) {
        // Remove first so the queue's own drain can never pick the same item.
        remove(item.id);
        try {
          await execute({ input: item.input, files: item.files, sessions: item.sessions });
        } catch {
          const restored = enqueue({ input: item.input, files: item.files, sessions: item.sessions });
          if (restored) prioritize(restored.id);
        }
        return;
      }
      // Stop the reply, then let the drain send the promoted item once the gate opens.
      await stopRun();
      prioritize(item.id);
    },
    [enqueue, execute, prioritize, remove, stopRun, supportsMidturnDelivery]
  );

  // "Add files" from the backend machine's own file system: `local` refs.
  const appendHostFiles = useCallback(
    (files: string[]) => {
      const merged = mergeFileSelectionItems(atPathRef.current, localSelectionItems(files));
      if (merged !== atPathRef.current) setAtPath(merged as Array<string | FileOrFolderItem>);
    },
    [atPathRef, setAtPath]
  );
  const { openFileSelector, onSlashBuiltinCommand } = useOpenFileSelector({ onFilesSelected: appendHostFiles });

  // Preview panel "add to chat".
  const preview = useOptionalPreviewContext();
  const setSendBoxHandler = preview?.setSendBoxHandler;
  useEffect(() => {
    if (!setSendBoxHandler) return;
    setSendBoxHandler((text: string) => {
      const prev = contentRef.current;
      setContentRef.current(prev ? `${prev}\n${text}` : text);
    });
  }, [contentRef, setContentRef, setSendBoxHandler]);

  useAddEventListener(
    'sendbox.fill',
    (text: string) => {
      const prev = contentRef.current;
      setContentRef.current(prev ? `${prev}${text}` : text);
    },
    []
  );

  const selectEvent = platform === 'acp' ? 'acp.selected.file' : 'aionrs.selected.file';
  const appendEvent = platform === 'acp' ? 'acp.selected.file.append' : 'aionrs.selected.file.append';
  useAddEventListener(
    selectEvent,
    (items: Array<string | FileOrFolderItem>, target: string | undefined) => {
      if (target === undefined || target === conversationId) setAtPath(items);
    },
    [conversationId, setAtPath]
  );
  useAddEventListener(
    appendEvent,
    (items: Array<string | FileOrFolderItem>, target: string | undefined) => {
      if (target !== undefined && target !== conversationId) return;
      const merged = mergeFileSelectionItems(atPathRef.current, items);
      if (merged !== atPathRef.current) setAtPath(merged as Array<string | FileOrFolderItem>);
    },
    [conversationId, setAtPath]
  );

  useAddEventListener(
    'sendbox.retry',
    (request) => {
      if (request.conversationType !== platform || request.conversationId !== conversationId) return;
      request.claimed = true;
      const command: ComposerCommand = { input: request.input, files: [] };
      if (!supportsMidturnDelivery && isBusy) {
        enqueue(command);
        request.onAccepted();
        return;
      }
      void execute(command).then(request.onAccepted).catch(request.onRejected);
    },
    [conversationId, enqueue, execute, isBusy, platform, supportsMidturnDelivery]
  );

  /** Picks from the explorer / `@` menu also tell the explorer about the new selection. */
  const changeAtPath = useCallback(
    (items: Array<string | FileOrFolderItem>) => {
      emitter.emit(selectEvent, items, conversationId);
      setAtPath(items);
    },
    [conversationId, selectEvent, setAtPath]
  );

  return {
    ...draft,
    changeAtPath,
    sessions,
    setSessions,
    handleFilesAdded,
    openFileSelector,
    onSlashBuiltinCommand,
    queue,
    submit,
    queueDraft,
    stopRun,
    editQueued,
    sendQueuedNow,
  };
};

export type ComposerController = ReturnType<typeof useComposerController>;
