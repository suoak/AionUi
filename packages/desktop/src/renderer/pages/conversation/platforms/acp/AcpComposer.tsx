/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { Message } from '@arco-design/web-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import useSWR from 'swr';

import { ipcBridge } from '@/common';
import { isBackendHttpError } from '@/common/adapter/httpBridge';
import type { IConversationMcpStatus } from '@/common/config/storage';
import { isSideQuestionSupported } from '@/common/chat/sideQuestion';
import { parseError, uuid } from '@/common/utils';
import ThoughtDisplay from '@/renderer/components/chat/ThoughtDisplay';
import Composer from '@/renderer/components/composer/Composer';
import type { RuntimeSection } from '@/renderer/components/composer/ComposerRuntimeButton';
import type { ComposerSendAction } from '@/renderer/components/composer/ComposerSendControl';
import { runtimeSummary } from '@/renderer/components/composer/composerModel';
import { setComposerRuntimeReady } from '@/renderer/components/composer/composerRuntimeReady';
import { useComposerController, type ComposerCommand } from '@/renderer/components/composer/useComposerController';
import {
  configErrorMessageKey,
  optionLabel,
  useRuntimeConfigSections,
} from '@/renderer/components/composer/useRuntimeConfigSections';
import { useAcpConfigOptions } from '@/renderer/hooks/agent/useAcpConfigOptions';
import { useAcpModelInfo } from '@/renderer/hooks/agent/useAcpModelInfo';
import { useAutoTitle } from '@/renderer/hooks/chat/useAutoTitle';
import { useConversationContextSafe } from '@/renderer/hooks/context/ConversationContext';
import { useLatestRef } from '@/renderer/hooks/ui/useLatestRef';
import { useAddOrUpdateMessage } from '@/renderer/pages/conversation/Messages/hooks';
import { useConversationRuntimeView } from '@/renderer/pages/conversation/runtime/useConversationRuntimeView';
import { getConversationRuntimeWorkspaceErrorMessage } from '@/renderer/pages/conversation/utils/conversationCreateError';
import NewTaskDialog, { titleFromPrompt } from '@/renderer/pages/tasks/NewTaskDialog';
import { audioExts, getFileExtension, imageExts } from '@/renderer/services/FileService';
import { withAttachedTerminalContext } from '@/renderer/utils/chat/withAttachedTerminalContext';
import { emitter } from '@/renderer/utils/emitter';
import { classifyConversationBusyError } from '../conversationBusyError';
import { buildSendFailureError } from './buildSendFailureError';
import { useAcpInitialMessage } from './useAcpInitialMessage';
import type { UseAcpMessageReturn } from './useAcpMessage';

type Props = {
  conversation_id: string;
  backend: string;
  agent_name?: string;
  messageState: UseAcpMessageReturn;
};

/**
 * 3.0 V5 ACP adapter for the unified Composer: how an ACP conversation sends,
 * stops and reports model / effort / permission. Single conversations only —
 * team columns keep their own send box.
 */
const AcpComposer: React.FC<Props> = ({ conversation_id, backend, agent_name, messageState }) => {
  const { t } = useTranslation();
  const {
    aiProcessing,
    setAiProcessing,
    turnStartedAtMs,
    resetState,
    hasThinkingMessage,
    slashCommands,
    tokenUsage,
    context_limit,
  } = messageState;
  const conversationContext = useConversationContextSafe();
  const { checkAndUpdateTitle } = useAutoTitle();
  const addOrUpdateMessage = useAddOrUpdateMessage();
  const addOrUpdateMessageRef = useLatestRef(addOrUpdateMessage);
  const runtimeView = useConversationRuntimeView(conversation_id);
  const { markSendStarted, markSendAccepted, markSendFailed, supportsMidturnDelivery } = runtimeView;
  const runtimeGate = {
    hydrated: runtimeView.hydrated,
    canSendMessage: runtimeView.canSendMessage,
    isProcessing: runtimeView.isProcessing,
  };
  const isBusy = runtimeView.state === 'cancelling' || runtimeGate.isProcessing || !runtimeGate.canSendMessage;

  const { data: conversation, mutate: mutateConversation } = useSWR(`conversation/${conversation_id}`, () =>
    ipcBridge.conversation.get.invoke({ id: conversation_id })
  );
  const initialModelId = (conversation?.extra as { current_model_id?: string } | undefined)?.current_model_id;

  const execute = useCallback(
    async ({ input, files, sessions }: ComposerCommand) => {
      const payloadInput = await withAttachedTerminalContext(input, conversationContext?.workspace);
      try {
        void checkAndUpdateTitle(conversation_id, input);
        markSendStarted();
        setAiProcessing(true);
        const result = await ipcBridge.acpConversation.sendMessage.invoke({
          input: payloadInput,
          conversation_id,
          files,
          sessions,
        });
        markSendAccepted(result.turn_id, result.runtime, result.msg_id);
        emitter.emit('chat.history.refresh');
      } catch (error: unknown) {
        const errorMsg =
          getConversationRuntimeWorkspaceErrorMessage(error, t) || parseError(error) || t('common.unknownError');
        const busyError = classifyConversationBusyError(error);
        if (busyError) {
          markSendFailed({
            kind: 'busy_conflict',
            reason: errorMsg,
            busyKind: busyError.kind,
            status: busyError.status,
            code: busyError.code,
          });
          throw error;
        }
        markSendFailed({ kind: 'ordinary', reason: errorMsg });
        if (isBackendHttpError(error) && error.code === 'CONVERSATION_ARCHIVED') {
          Message.error({ content: error.backendMessage || errorMsg, duration: 6000 });
          setAiProcessing(false);
          throw error;
        }
        const isAuthError = errorMsg.includes('[ACP-AUTH-') || errorMsg.includes('authentication failed');
        if (isAuthError) {
          const authMessage = {
            id: uuid(),
            msg_id: uuid(),
            turn_id: '',
            conversation_id,
            type: 'error',
            data: t('acp.auth.failed', { backend, error: errorMsg }),
          };
          ipcBridge.acpConversation.responseStream.emit(authMessage);
        } else {
          addOrUpdateMessageRef.current(
            {
              id: uuid(),
              msg_id: uuid(),
              type: 'tips',
              position: 'center',
              conversation_id,
              created_at: Date.now(),
              content: { content: errorMsg, type: 'error', error: buildSendFailureError(error, errorMsg) },
            },
            true
          );
        }
        resetState();
        setAiProcessing(false);
        throw error;
      }
      if (files.length > 0) emitter.emit('acp.workspace.refresh');
    },
    [
      addOrUpdateMessageRef,
      backend,
      checkAndUpdateTitle,
      conversationContext?.workspace,
      conversation_id,
      markSendAccepted,
      markSendFailed,
      markSendStarted,
      resetState,
      setAiProcessing,
      t,
    ]
  );

  const stop = useCallback(async () => {
    const turnId = runtimeView.activeTurnId;
    if (!turnId) {
      resetState();
      return;
    }
    runtimeView.markStopRequested(turnId);
    try {
      const result = await ipcBridge.conversation.stop.invoke({ conversation_id, turn_id: turnId });
      runtimeView.markStopAcknowledged(turnId, result.runtime);
    } catch (error) {
      console.warn('[AcpComposer] stop request failed', error);
      runtimeView.resetLocalGate('stop_failed');
    } finally {
      resetState();
    }
  }, [conversation_id, resetState, runtimeView]);

  const controller = useComposerController({
    conversationId: conversation_id,
    platform: 'acp',
    execute,
    stop,
    supportsMidturnDelivery,
    isBusy,
    runtimeGate,
  });

  // A message started from the home page or a task waits in sessionStorage.
  useAcpInitialMessage({
    conversation_id,
    backend,
    setAiProcessing,
    resetState,
    markSendStarted,
    markSendAccepted,
    markSendFailed,
    checkAndUpdateTitle,
    addOrUpdateMessage: addOrUpdateMessageRef.current,
  });

  // Model / effort / permission from the agent's config options.
  const runtimeConfig = useAcpConfigOptions({ conversation_id, enabled: true });
  const { model_info, canSwitch, selectModel, isRuntimeReady, isLoading } = useAcpModelInfo({
    conversation_id,
    backend,
    initialModelId,
    enabled: true,
    onSelectModelSuccess: () => {
      Message.success(t('agent.model.switchSuccess'));
      void mutateConversation();
    },
    onSelectModelFailed: (_modelId, error) => Message.error(t(configErrorMessageKey(error))),
  });
  useEffect(() => {
    setComposerRuntimeReady(conversation_id, isRuntimeReady);
    return () => setComposerRuntimeReady(conversation_id, false);
  }, [conversation_id, isRuntimeReady]);

  const configSections = useRuntimeConfigSections(runtimeConfig);
  const modelLabel =
    (model_info?.current_model_id &&
      model_info.available_models.find((model) => model.id === model_info.current_model_id)?.label) ||
    model_info?.current_model_label ||
    model_info?.current_model_id ||
    null;
  const sections = useMemo<RuntimeSection[]>(() => {
    const modelSection: RuntimeSection | null =
      model_info && (model_info.available_models.length > 0 || modelLabel)
        ? {
            key: 'model',
            title: t('conversation.composer.runtime.model'),
            current: model_info.current_model_id ?? modelLabel,
            options: canSwitch
              ? model_info.available_models.map((model) => ({
                  value: model.id,
                  label: model.label || model.id,
                  description: model.description,
                }))
              : [],
            onSelect: (value) => selectModel(value),
          }
        : null;
    return modelSection ? [modelSection, ...configSections] : configSections;
  }, [canSwitch, configSections, modelLabel, model_info, selectModel, t]);
  const summary = runtimeSummary([
    modelLabel,
    optionLabel(runtimeConfig.thoughtLevel),
    runtimeConfig.mode
      ? t(`agentMode.${runtimeConfig.mode.currentValue ?? ''}`, { defaultValue: optionLabel(runtimeConfig.mode) ?? '' })
      : null,
  ]);

  // Send ▾ → "Start as task" (a real task through Core) while the conversation has none.
  const { data: tasks } = useSWR(['taskSession', conversation_id], () =>
    ipcBridge.taskSession.list.invoke({ conversation_id })
  );
  const [taskPrompt, setTaskPrompt] = useState<string | null>(null);
  const sendActions = useMemo<ComposerSendAction[]>(
    () =>
      tasks && tasks.length === 0
        ? [
            {
              key: 'task',
              label: t('conversation.composer.startAsTask'),
              disabled: !controller.content.trim(),
              onSelect: () => setTaskPrompt(controller.content),
            },
          ]
        : [],
    [controller.content, t, tasks]
  );

  const promptCapability = conversationContext?.promptCapability;
  const mediaHint = useCallback(
    (path: string): string | undefined => {
      const ext = getFileExtension(path).toLowerCase();
      const isImage = ext !== '.svg' && imageExts.includes(ext);
      const isAudio = audioExts.includes(ext);
      if (!isImage && !isAudio) return undefined;
      if (isImage ? promptCapability?.image : promptCapability?.audio) return undefined;
      return t('conversation.sendbox.mediaPathFallback');
    },
    [promptCapability, t]
  );
  const mcpStatuses: IConversationMcpStatus[] =
    conversationContext?.loadedMcpStatuses ??
    (conversationContext?.loadedMcpServers ?? []).map((name) => ({ id: name, name, status: 'loaded' as const }));

  return (
    <>
      <Composer
        conversationId={conversation_id}
        controller={controller}
        agent={{ backend, name: agent_name }}
        placeholder={t('acp.sendbox.placeholder', { backend: agent_name || backend })}
        slashCommands={slashCommands}
        enableBtw={isSideQuestionSupported({ type: 'acp', backend })}
        busy={isBusy}
        supportsMidturnDelivery={supportsMidturnDelivery}
        runtime={{ sections, summary, loading: isLoading && !model_info }}
        context={{ tokenUsage, contextLimit: context_limit }}
        sendActions={sendActions}
        skills={conversationContext?.loadedSkills ?? []}
        mcpStatuses={mcpStatuses}
        mediaHint={mediaHint}
        status={
          <ThoughtDisplay
            running={aiProcessing && !hasThinkingMessage}
            externalElapsedSource={turnStartedAtMs != null}
            startedAtMs={turnStartedAtMs}
            onStop={() => void controller.stopRun()}
          />
        }
      />
      {taskPrompt !== null ? (
        <NewTaskDialog
          visible
          prefill={{
            prompt: taskPrompt,
            title: titleFromPrompt(taskPrompt),
            assistantId: conversationContext?.assistantId,
            projectId: conversation?.project_id ?? undefined,
          }}
          onClose={() => setTaskPrompt(null)}
          onCreated={() => {
            if (controller.content === taskPrompt) controller.setContent('');
            setTaskPrompt(null);
          }}
        />
      ) : null}
    </>
  );
};

export default AcpComposer;
