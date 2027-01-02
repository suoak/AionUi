/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import SteeringHint from '@/renderer/pages/conversation/components/SteeringHint/SteeringHint';
import { Select, Tooltip } from '@arco-design/web-react';
import { AtSign, Comments, FolderClose, Lock } from '@icon-park/react';
import React, { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import useSWR from 'swr';

import { ipcBridge } from '@/common';
import type { ConversationInputMode } from '@/common/adapter/ipcBridge';
import type { IConversationMcpStatus } from '@/common/config/storage';
import type { TokenUsageData } from '@/common/config/storage';
import type { SlashCommandItem } from '@/common/chat/slash/types';
import { AgentLogoIcon } from '@/renderer/components/agent/AgentBadge';
import ContextUsageIndicator from '@/renderer/components/agent/ContextUsageIndicator';
import CommandQueuePanel from '@/renderer/components/chat/CommandQueuePanel';
import CrossSessionDisabledBanner from '@/renderer/components/chat/CrossSessionDisabledBanner';
import SendBox from '@/renderer/components/chat/SendBox';
import Chip from '@/renderer/components/design/Chip';
import FilePreview from '@/renderer/components/media/FilePreview';
import HorizontalFileList from '@/renderer/components/media/HorizontalFileList';
import { useCrossSessionMessageEnabled } from '@/renderer/hooks/chat/useCrossSessionMessageEnabled';
import { useLayoutContext } from '@/renderer/hooks/context/LayoutContext';
import { useConversationInputCapabilities } from '@/renderer/pages/conversation/platforms/useConversationInputCapabilities';
import { getChatSurfaceWidthClass } from '@/renderer/pages/conversation/utils/chatSurfaceWidth';
import { allSupportedExts } from '@/renderer/services/FileService';
import { emitter } from '@/renderer/utils/emitter';
import ComposerContextChips from './ComposerContextChips';
import { buildMentionChips, removeMentionChip, resolveSendControl } from './composerModel';
import ComposerPlusMenu from './ComposerPlusMenu';
import ComposerRuntimeButton, { type RuntimeSection } from './ComposerRuntimeButton';
import ComposerSendControl, { type ComposerSendAction } from './ComposerSendControl';
import type { ComposerController } from './useComposerController';

export type ComposerAgent = {
  backend?: string;
  name?: string;
};

export type ComposerProps = {
  conversationId: string;
  controller: ComposerController;
  agent: ComposerAgent;
  placeholder: string;
  /** Typing is off (e.g. no model chosen yet); the toolbar stays usable to fix it. */
  disabled?: boolean;
  slashCommands: SlashCommandItem[];
  enableBtw: boolean;
  /** A run is in progress (or the runtime cannot take a message yet). */
  busy: boolean;
  supportsMidturnDelivery: boolean;
  runtime: { sections: RuntimeSection[]; summary: string; loading?: boolean };
  context?: { tokenUsage: TokenUsageData | null; contextLimit: number };
  sendActions: ComposerSendAction[];
  /** Live status above the box (thinking / elapsed). */
  status?: React.ReactNode;
  skills: string[];
  mcpStatuses: IConversationMcpStatus[];
  /** Media chips: hint that this agent receives the file as a path. */
  mediaHint?: (path: string) => string | undefined;
};

const percentOf = (usage: TokenUsageData | null | undefined, limit: number): number | null => {
  if (!usage || !(limit > 0) || !(usage.total_tokens > 0)) return null;
  return Math.min(100, Math.round((usage.total_tokens / limit) * 100));
};

/**
 * 3.0 V5 unified Composer shell. One layout for every conversation backend:
 * reference chips, the text area, `+` · agent · 「模型 · 档位 · 权限」 · context % ·
 * send ▾, and where the conversation runs below the box. Platform adapters pass
 * the controller (shared wiring) plus how to send / stop and what the runtime
 * reports.
 */
const Composer: React.FC<ComposerProps> = ({
  conversationId,
  controller,
  agent,
  placeholder,
  disabled = false,
  slashCommands,
  enableBtw,
  busy,
  supportsMidturnDelivery,
  runtime,
  context,
  sendActions,
  status,
  skills,
  mcpStatuses,
  mediaHint,
}) => {
  const { t } = useTranslation();
  const layout = useLayoutContext();
  const isMobile = Boolean(layout?.isMobile);
  const { enabled: crossSessionEnabled } = useCrossSessionMessageEnabled();
  const { capabilities, inputMode, setInputMode, hasAlternateInputModes } =
    useConversationInputCapabilities(conversationId);
  const [stopping, setStopping] = useState(false);
  const {
    content,
    setContent,
    atPath,
    uploadFile,
    setUploadFile,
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
  } = controller;

  // `@@` chips need the conversation names; the ids are all the wire carries.
  const sessionKey = sessions.map((ref) => ref.id).join(',');
  const { data: sessionNames } = useSWR(sessionKey ? ['composer-session-names', sessionKey] : null, async () => {
    const entries = await Promise.all(
      sessions.map(async (ref) => {
        try {
          const row = await ipcBridge.conversation.get.invoke({ id: ref.id });
          return [ref.id, row?.name ?? ''] as const;
        } catch {
          return [ref.id, ''] as const;
        }
      })
    );
    return Object.fromEntries(entries.filter(([, name]) => name));
  });
  const chips = useMemo(
    () => buildMentionChips(atPath, sessions, (id) => sessionNames?.[id]),
    [atPath, sessionNames, sessions]
  );

  const handleStop = useCallback(async () => {
    setStopping(true);
    try {
      await stopRun();
    } finally {
      setStopping(false);
    }
  }, [stopRun]);

  const percent = percentOf(context?.tokenUsage, context?.contextLimit ?? 0);

  const tools = (
    <div className='flex items-center gap-4px min-w-0'>
      <ComposerPlusMenu
        conversationId={conversationId}
        onAddHostFiles={openFileSelector}
        onUploaded={handleFilesAdded}
        skills={skills}
        onUseSkill={(name) => emitter.emit('sendbox.fill', `/${name} `)}
        onOpenCommands={slashCommands.length > 0 && !content.trim() ? () => setContent('/') : undefined}
        mcpStatuses={mcpStatuses}
      />
      <Tooltip
        content={t('conversation.composer.agentLocked', { name: agent.name || agent.backend || '' })}
        position='top'
        mini
      >
        <span
          className='inline-flex items-center gap-2px h-24px px-6px rd-[var(--wm-radius-control)] bg-wm-raised text-t-secondary'
          data-testid='composer-agent-pill'
          aria-label={t('conversation.composer.agentLocked', { name: agent.name || agent.backend || '' })}
        >
          <AgentLogoIcon backend={agent.backend} agent_name={agent.name} />
          <Lock theme='outline' size='10' />
        </span>
      </Tooltip>
      <ComposerRuntimeButton sections={runtime.sections} summary={runtime.summary} loading={runtime.loading} />
    </div>
  );

  const rightTools =
    busy && hasAlternateInputModes && capabilities ? (
      <Select
        size='mini'
        value={inputMode}
        onChange={(value) => setInputMode(value as ConversationInputMode)}
        className='w-92px'
        aria-label={t('conversation.commandQueue.inputMode')}
      >
        <Select.Option value='followup'>{t('conversation.commandQueue.followup')}</Select.Option>
        {capabilities.steer ? (
          <Select.Option value='steer'>{t('conversation.commandQueue.steer')}</Select.Option>
        ) : null}
        {capabilities.inject ? (
          <Select.Option value='inject'>{t('conversation.commandQueue.inject')}</Select.Option>
        ) : null}
      </Select>
    ) : null;

  const prefix =
    chips.length > 0 || uploadFile.length > 0 ? (
      <div className='flex flex-col gap-6px mb-6px' data-testid='composer-chip-row'>
        {chips.length > 0 ? (
          <div className='flex flex-wrap items-center gap-6px'>
            {chips.map((chip) => (
              <Chip
                key={chip.key}
                icon={chip.kind === 'session' ? Comments : chip.kind === 'folder' ? FolderClose : AtSign}
                label={chip.kind === 'session' ? `@@${chip.label}` : `@${chip.label}`}
                title={chip.detail}
                onRemove={() => {
                  const next = removeMentionChip(chip, atPath, sessions);
                  if (next.atPath.length !== atPath.length) changeAtPath(next.atPath);
                  if (next.sessions.length !== sessions.length) setSessions(next.sessions);
                }}
              />
            ))}
          </div>
        ) : null}
        {uploadFile.length > 0 ? (
          <HorizontalFileList>
            {uploadFile.map((path) => (
              <FilePreview
                key={path}
                path={path}
                hint={mediaHint?.(path)}
                onRemove={() => setUploadFile(uploadFile.filter((value) => value !== path))}
              />
            ))}
          </HorizontalFileList>
        ) : null}
      </div>
    ) : null;

  return (
    <div className={`${getChatSurfaceWidthClass()} flex flex-col mt-auto mb-16px`} data-testid='composer'>
      <CommandQueuePanel
        items={queue.items}
        recentItems={queue.recentItems}
        mode={queue.mode}
        isMobile={isMobile}
        interactionLocked={queue.isInteractionLocked}
        onInteractionLock={queue.lockInteraction}
        onInteractionUnlock={queue.unlockInteraction}
        onEdit={editQueued}
        onSendNow={sendQueuedNow}
        onToggleMode={queue.toggleMode}
        onReorder={queue.reorder}
        onRemove={queue.remove}
        onRetry={queue.retry}
        onClear={queue.clear}
      />
      {status}
      <CrossSessionDisabledBanner />
      <SteeringHint running={busy} capabilities={capabilities} />
      <SendBox
        value={content}
        onChange={setContent}
        selectedWorkspaceItems={atPath}
        onSelectedWorkspaceItemsChange={changeAtPath}
        selectedSessions={sessions}
        onSelectedSessionsChange={setSessions}
        crossSessionEnabled={crossSessionEnabled}
        loading={busy}
        disabled={disabled}
        placeholder={placeholder}
        onStop={handleStop}
        className='z-10'
        onFilesAdded={handleFilesAdded}
        hasPendingAttachments={uploadFile.length > 0 || atPath.length > 0}
        enableBtw={enableBtw}
        supportedExts={allSupportedExts}
        defaultMultiLine
        lockMultiLine
        tools={tools}
        rightTools={rightTools}
        prefix={prefix}
        onSend={submit}
        slash_commands={slashCommands}
        onSlashBuiltinCommand={onSlashBuiltinCommand}
        allowSendWhileLoading
        onAddToDraft={queueDraft}
        addToDraftDisabled={!content.trim()}
        sendButtonPrefix={
          context?.tokenUsage ? (
            <span className='flex items-center gap-4px' data-testid='composer-context'>
              <ContextUsageIndicator
                tokenUsage={context.tokenUsage}
                context_limit={context.contextLimit}
                conversation_id={conversationId}
              />
              {percent !== null ? <span className='text-12px tabular-nums text-t-secondary'>{percent}%</span> : null}
            </span>
          ) : undefined
        }
        renderActions={(api) => (
          <ComposerSendControl
            state={resolveSendControl({ running: busy, hasDraft: api.hasDraft, canInterject: supportsMidturnDelivery })}
            api={api}
            actions={sendActions}
            stopping={stopping}
          />
        )}
      />
      <ComposerContextChips conversationId={conversationId} />
    </div>
  );
};

export default Composer;
