/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { Message } from '@arco-design/web-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import useSWR from 'swr';

import { ipcBridge } from '@/common';
import type { IConversationMcpStatus } from '@/common/config/storage';
import { type ChatFileRef, isChatFileRef, uploadFileRef } from '@/common/types/chatFile';
import ThoughtDisplay from '@/renderer/components/chat/ThoughtDisplay';
import Composer from '@/renderer/components/composer/Composer';
import type { RuntimeSection } from '@/renderer/components/composer/ComposerRuntimeButton';
import type { ComposerSendAction } from '@/renderer/components/composer/ComposerSendControl';
import { runtimeSummary } from '@/renderer/components/composer/composerModel';
import { useComposerController, type ComposerCommand } from '@/renderer/components/composer/useComposerController';
import { optionLabel, useRuntimeConfigSections } from '@/renderer/components/composer/useRuntimeConfigSections';
import { useAcpConfigOptions } from '@/renderer/hooks/agent/useAcpConfigOptions';
import { useAutoTitle } from '@/renderer/hooks/chat/useAutoTitle';
import { useSlashCommands } from '@/renderer/hooks/chat/useSlashCommands';
import { useConversationContextSafe } from '@/renderer/hooks/context/ConversationContext';
import { useConversationRuntimeView } from '@/renderer/pages/conversation/runtime/useConversationRuntimeView';
import { getConversationRuntimeWorkspaceErrorMessage } from '@/renderer/pages/conversation/utils/conversationCreateError';
import { ensureConversationRuntime } from '@/renderer/pages/conversation/utils/ensureConversationRuntime';
import NewTaskDialog, { titleFromPrompt } from '@/renderer/pages/tasks/NewTaskDialog';
import { withAttachedTerminalContext } from '@/renderer/utils/chat/withAttachedTerminalContext';
import { emitter } from '@/renderer/utils/emitter';
import { classifyConversationBusyError } from '../conversationBusyError';
import { useAionrsMessage } from './useAionrsMessage';
import type { AionrsModelSelection } from './useAionrsModelSelection';

type Props = {
  conversation_id: string;
  modelSelection: AionrsModelSelection;
  agent_name?: string;
};

const modelKey = (providerId: string, model: string) => `${providerId}::${model}`;

/**
 * 3.0 V5 aionrs adapter for the unified Composer: aionrs sends through the
 * generic conversation endpoint, never takes a message mid-turn (so a message
 * typed during a run is queued), and picks its model from the configured
 * providers.
 */
const AionrsComposer: React.FC<Props> = ({ conversation_id, modelSelection, agent_name }) => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const conversationContext = useConversationContextSafe();
  const { checkAndUpdateTitle } = useAutoTitle();
  const { current_model } = modelSelection;
  const { thought, running, turnStartedAtMs, tokenUsage, setActiveMsgId, setWaitingResponse, resetState } =
    useAionrsMessage(conversation_id, { currentModelId: current_model?.use_model || current_model?.id });
  const runtimeView = useConversationRuntimeView(conversation_id);
  const { markSendStarted, markSendAccepted, markSendFailed } = runtimeView;
  const runtimeGate = {
    hydrated: runtimeView.hydrated,
    canSendMessage: runtimeView.canSendMessage,
    isProcessing: runtimeView.isProcessing,
  };
  const isBusy = runtimeView.state === 'cancelling' || runtimeGate.isProcessing || !runtimeGate.canSendMessage;

  // Warm the runtime so slash commands and config options are available.
  const [agentWarmed, setAgentWarmed] = useState(false);
  useEffect(() => {
    setAgentWarmed(false);
    void ensureConversationRuntime(conversation_id)
      .then(() => setAgentWarmed(true))
      .catch((error) => Message.error(getConversationRuntimeWorkspaceErrorMessage(error, t)));
  }, [conversation_id, t]);
  const slashCommands = useSlashCommands(conversation_id, {
    conversation_type: 'aionrs',
    agentStatus: agentWarmed ? 'active' : null,
  });

  const execute = useCallback(
    async ({ input, files, sessions }: ComposerCommand) => {
      if (!current_model?.use_model) {
        Message.warning(t('conversation.chat.noModelSelected'));
        throw new Error('No model selected');
      }
      const payloadInput = await withAttachedTerminalContext(input, conversationContext?.workspace);
      try {
        void checkAndUpdateTitle(conversation_id, input);
        markSendStarted();
        setWaitingResponse(true);
        const res = await ipcBridge.conversation.sendMessage.invoke({
          input: payloadInput,
          conversation_id,
          files,
          sessions,
        });
        setActiveMsgId(res.msg_id);
        markSendAccepted(res.turn_id, res.runtime, res.msg_id);
        emitter.emit('chat.history.refresh');
        if (files.length > 0) emitter.emit('aionrs.workspace.refresh');
      } catch (error) {
        const reason =
          getConversationRuntimeWorkspaceErrorMessage(error, t) ||
          (error instanceof Error ? error.message : String(error));
        const busyError = classifyConversationBusyError(error);
        if (busyError) {
          markSendFailed({
            kind: 'busy_conflict',
            reason,
            busyKind: busyError.kind,
            status: busyError.status,
            code: busyError.code,
          });
          throw error;
        }
        markSendFailed({ kind: 'ordinary', reason });
        Message.error(reason);
        throw error;
      }
    },
    [
      checkAndUpdateTitle,
      conversationContext?.workspace,
      conversation_id,
      current_model?.use_model,
      markSendAccepted,
      markSendFailed,
      markSendStarted,
      setActiveMsgId,
      setWaitingResponse,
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
      console.warn('[AionrsComposer] stop request failed', error);
      runtimeView.resetLocalGate('stop_failed');
    } finally {
      resetState();
    }
  }, [conversation_id, resetState, runtimeView]);

  const controller = useComposerController({
    conversationId: conversation_id,
    platform: 'aionrs',
    execute,
    stop,
    supportsMidturnDelivery: false,
    isBusy,
    runtimeGate,
  });

  // A message started from the home page waits in sessionStorage until a model is ready.
  useEffect(() => {
    if (!current_model?.use_model) return;
    const storageKey = `aionrs_initial_message_${conversation_id}`;
    const processedKey = `aionrs_initial_processed_${conversation_id}`;
    if (sessionStorage.getItem(processedKey)) return;
    const stored = sessionStorage.getItem(storageKey);
    if (!stored) return;
    sessionStorage.setItem(processedKey, '1');
    sessionStorage.removeItem(storageKey);
    try {
      const { input, files } = JSON.parse(stored) as { input: string; files?: unknown[] };
      const refs: ChatFileRef[] = Array.isArray(files)
        ? files.map((f) => (typeof f === 'string' ? uploadFileRef(f) : f)).filter(isChatFileRef)
        : [];
      execute({ input, files: refs }).catch((error) => {
        console.error('[AionrsComposer] Failed to send initial message:', error);
        sessionStorage.removeItem(processedKey);
      });
    } catch (error) {
      console.error('[AionrsComposer] Bad initial message:', error);
    }
  }, [conversation_id, current_model?.use_model, execute]);

  const runtimeConfig = useAcpConfigOptions({ conversation_id, enabled: Boolean(conversation_id) });
  const configSections = useRuntimeConfigSections(runtimeConfig);
  const sections = useMemo<RuntimeSection[]>(() => {
    const options = modelSelection.providers.flatMap((provider) =>
      modelSelection.getAvailableModels(provider).map((model) => ({
        value: modelKey(provider.id, model),
        label: modelSelection.getDisplayModelName(model),
        group: provider.name,
      }))
    );
    const current = current_model?.use_model ? modelKey(current_model.id, current_model.use_model) : null;
    const modelSection: RuntimeSection = {
      key: 'model',
      title: t('conversation.composer.runtime.model'),
      current,
      currentLabel: current_model?.use_model ? modelSelection.getDisplayModelName(current_model.use_model) : null,
      options,
      action: { label: t('settings.addModel'), onSelect: () => void navigate('/settings/model') },
      onSelect: async (value) => {
        const [providerId, ...rest] = value.split('::');
        const provider = modelSelection.providers.find((item) => item.id === providerId);
        if (provider) await modelSelection.handleSelectModel(provider, rest.join('::'));
      },
    };
    return [modelSection, ...configSections];
  }, [configSections, current_model, modelSelection, navigate, t]);
  // The provider's declared window, when its settings give one; tokens only otherwise.
  const contextLimit =
    modelSelection.providers.find((provider) => provider.id === current_model?.id)?.context_limit ??
    current_model?.context_limit ??
    0;
  const summary = runtimeSummary([
    current_model?.use_model ? modelSelection.getDisplayModelName(current_model.use_model) : null,
    optionLabel(runtimeConfig.thoughtLevel),
    runtimeConfig.mode
      ? t(`agentMode.${runtimeConfig.mode.currentValue ?? ''}`, { defaultValue: optionLabel(runtimeConfig.mode) ?? '' })
      : null,
  ]);

  const { data: conversation } = useSWR(`conversation/${conversation_id}`, () =>
    ipcBridge.conversation.get.invoke({ id: conversation_id })
  );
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

  const mcpStatuses: IConversationMcpStatus[] =
    conversationContext?.loadedMcpStatuses ??
    (conversationContext?.loadedMcpServers ?? []).map((name) => ({ id: name, name, status: 'loaded' as const }));

  return (
    <>
      <Composer
        conversationId={conversation_id}
        controller={controller}
        agent={{ backend: 'aionrs', name: agent_name }}
        disabled={!current_model?.use_model}
        placeholder={
          current_model?.use_model
            ? t('acp.sendbox.placeholder', { backend: agent_name || 'CSBU WorkMate' })
            : t('conversation.chat.noModelSelected')
        }
        slashCommands={slashCommands}
        enableBtw={false}
        busy={isBusy}
        supportsMidturnDelivery={false}
        runtime={{ sections, summary }}
        context={{ tokenUsage, contextLimit }}
        sendActions={sendActions}
        skills={conversationContext?.loadedSkills ?? []}
        mcpStatuses={mcpStatuses}
        status={
          <ThoughtDisplay
            thought={thought}
            running={running}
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

export default AionrsComposer;
