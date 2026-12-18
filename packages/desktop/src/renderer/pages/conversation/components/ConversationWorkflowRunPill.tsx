/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { ipcBridge } from '@/common';
import type { AgentWorkflowRun } from '@/common/types/agent/agentCenterTypes';
import { DEFAULT_PLAYBOOK_APPROVAL_MESSAGE, getPipelineStagesForRun } from '@/common/types/agent/agentWorkflow';
import { agentLibraryPath } from '@/renderer/pages/agent-center/agentLibraryRoutes';
import { summarizeWorkflowRunError } from '@/renderer/pages/agent-center/workflowRunError';
import { Button, Message, Popover, Tag } from '@arco-design/web-react';
import { Connection } from '@icon-park/react';
import classNames from 'classnames';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

const ACTIVE_REFRESH_MS = 3000;
const IDLE_REFRESH_MS = 15000;

/** Core writes the run id into the conversation extra when a playbook run starts this conversation. */
export const workflowRunIdOf = (extra: unknown): string | null => {
  if (!extra || typeof extra !== 'object') return null;
  const value = (extra as { agent_workflow_run_id?: unknown }).agent_workflow_run_id;
  return typeof value === 'string' && value.trim() ? value : null;
};

const isActiveRun = (run: AgentWorkflowRun): boolean =>
  run.status === 'running' ||
  run.status === 'waiting_approval' ||
  (run.status === 'cancelled' && run.cancellation_status === 'requested');

const statusColor = (run: AgentWorkflowRun): string | undefined => {
  if (run.status === 'completed') return 'green';
  if (run.status === 'failed' || run.status === 'rejected' || run.cancellation_status === 'failed') return 'red';
  if (run.status === 'waiting_approval' || run.cancellation_status === 'requested') return 'orange';
  if (run.status === 'cancelled') return undefined;
  return 'arcoblue';
};

type Props = {
  conversationId: string;
  extra: unknown;
};

/**
 * Workflow run status for the conversation a playbook run is executing in.
 * Reads the run by id (GET /api/agent-center/workflow-runs/{id}); renders nothing
 * for conversations that are not part of a workflow run.
 */
const ConversationWorkflowRunPill: React.FC<Props> = ({ conversationId, extra }) => {
  const { t } = useTranslation();
  const runId = workflowRunIdOf(extra);
  const [run, setRun] = useState<AgentWorkflowRun | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!runId) return;
    try {
      const next = await ipcBridge.agentCenter.getWorkflowRun.invoke({ id: runId });
      setRun(next ?? null);
    } catch (error) {
      // Older cores or deleted runs: keep the conversation usable without the pill.
      console.warn('[Conversation] Workflow run status unavailable:', error);
    }
  }, [runId]);

  useEffect(() => {
    setRun(null);
    if (!runId) return undefined;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tick = async () => {
      if (disposed) return;
      let active = true;
      try {
        const next = await ipcBridge.agentCenter.getWorkflowRun.invoke({ id: runId });
        if (disposed) return;
        setRun(next ?? null);
        active = next ? isActiveRun(next) : false;
      } catch (error) {
        console.warn('[Conversation] Workflow run status unavailable:', error);
        active = false;
      }
      if (!disposed) timer = setTimeout(() => void tick(), active ? ACTIVE_REFRESH_MS : IDLE_REFRESH_MS);
    };
    void tick();
    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
    };
  }, [runId, conversationId]);

  if (!runId || !run) return null;

  const statusText =
    run.status === 'cancelled' && run.cancellation_status === 'requested'
      ? t('agent.agentCenter.workflowRuns.cancellationRequested')
      : run.status === 'cancelled' && run.cancellation_status === 'failed'
        ? t('agent.agentCenter.workflowRuns.cancellationFailed')
        : t(`agent.agentCenter.workflowRuns.status.${run.status}`);
  const pillLabel = `${t('conversation.workflowRun.label')} · ${statusText}`;
  const awaitingApproval = run.next_action?.kind === 'await_approval';
  const currentNode = run.nodes?.[run.current_node_index];
  const failedError = run.status === 'failed' ? summarizeWorkflowRunError(currentNode?.error) : null;
  const knownErrorKey =
    failedError?.code === 'overloaded'
      ? 'agent.agentCenter.workflowRuns.providerErrors.overloaded'
      : failedError?.code === 'rate_limited'
        ? 'agent.agentCenter.workflowRuns.providerErrors.rateLimited'
        : failedError?.code === 'invalid_api_key'
          ? 'agent.agentCenter.workflowRuns.providerErrors.invalidApiKey'
          : failedError?.code === 'local_test_failure'
            ? 'agent.agentCenter.workflowRuns.providerErrors.localTestFailure'
            : null;
  const failedErrorText = failedError?.message
    ? knownErrorKey
      ? t(knownErrorKey)
      : failedError.status
        ? t('agent.agentCenter.workflowRuns.failedWithStatus', {
            status: failedError.status,
            message: failedError.message,
          })
        : failedError.message
    : '';

  const act = async (action: () => Promise<unknown>, failureKey: string) => {
    setBusy(true);
    try {
      await action();
      await load();
    } catch (error) {
      console.error('[Conversation] Workflow run action failed:', error);
      Message.error(t(failureKey));
    } finally {
      setBusy(false);
    }
  };

  const content = (
    <div
      className='flex flex-col gap-10px w-300px max-w-[calc(100vw-32px)]'
      data-testid='conversation-workflow-run-panel'
    >
      <div className='flex items-center justify-between gap-8px'>
        <span className='text-13px font-medium text-t-primary'>{t('conversation.workflowRun.title')}</span>
        <Tag size='small' color={statusColor(run)} data-testid='conversation-workflow-run-status'>
          {statusText}
        </Tag>
      </div>
      <div className='flex flex-col items-start gap-2px' data-testid='conversation-workflow-run-pipeline'>
        {getPipelineStagesForRun(run).map(({ stage, state }, index) => (
          <span key={stage} className='inline-flex flex-col items-start gap-2px'>
            {index > 0 ? (
              <span className='text-12px leading-none text-t-tertiary ps-8px' aria-hidden='true'>
                ↓
              </span>
            ) : null}
            <Tag
              size='small'
              bordered
              className={
                state === 'pending' || state === 'skipped'
                  ? 'opacity-60'
                  : state === 'active' || state === 'waiting'
                    ? '!border-[rgb(var(--primary-6))] !text-[rgb(var(--primary-6))]'
                    : undefined
              }
              data-stage={stage}
              data-state={state}
            >
              {t(`agent.agentCenter.pipeline.stages.${stage}`)}
              {state === 'pending'
                ? null
                : ` · ${
                    state === 'active'
                      ? t('agent.agentCenter.pipeline.stages.running')
                      : state === 'waiting'
                        ? t('agent.agentCenter.workflowRuns.status.waiting_approval')
                        : t(`agent.agentCenter.pipeline.stageState.${state}`)
                  }`}
            </Tag>
          </span>
        ))}
      </div>
      {failedErrorText ? (
        <div
          className='text-12px text-[rgb(var(--danger-6))] break-words'
          data-testid='conversation-workflow-run-error'
        >
          {failedErrorText}
        </div>
      ) : null}
      {awaitingApproval && run.next_action?.kind === 'await_approval' ? (
        <div className='flex flex-col gap-6px' data-testid='conversation-workflow-run-approval'>
          <span className='text-12px text-t-secondary'>
            {!run.next_action.message || run.next_action.message === DEFAULT_PLAYBOOK_APPROVAL_MESSAGE
              ? t('agent.agentCenter.playbook.approvalPrompt')
              : run.next_action.message}
          </span>
          <div className='flex justify-end gap-6px'>
            <Button
              size='mini'
              status='danger'
              loading={busy}
              data-testid='conversation-workflow-run-reject'
              onClick={() =>
                void act(
                  () => ipcBridge.agentCenter.decideWorkflowApproval.invoke({ id: run.id, decision: 'reject' }),
                  'agent.agentCenter.workflowRuns.approvalError'
                )
              }
            >
              {t('agent.agentCenter.workflowRuns.reject')}
            </Button>
            <Button
              size='mini'
              type='primary'
              loading={busy}
              data-testid='conversation-workflow-run-approve'
              onClick={() =>
                void act(
                  () => ipcBridge.agentCenter.decideWorkflowApproval.invoke({ id: run.id, decision: 'approve' }),
                  'agent.agentCenter.workflowRuns.approvalError'
                )
              }
            >
              {t('agent.agentCenter.workflowRuns.approve')}
            </Button>
          </div>
        </div>
      ) : null}
      <div className='flex items-center justify-between gap-6px flex-wrap'>
        <Button
          size='mini'
          type='text'
          data-testid='conversation-workflow-run-open'
          onClick={() => {
            window.location.hash = agentLibraryPath.detail(run.assistant_id);
          }}
        >
          {t('conversation.workflowRun.openRuns')}
        </Button>
        <div className='flex gap-6px'>
          {run.status === 'running' || run.status === 'waiting_approval' ? (
            <Button
              size='mini'
              status='danger'
              loading={busy}
              data-testid='conversation-workflow-run-cancel'
              onClick={() =>
                void act(() => ipcBridge.agentCenter.cancelWorkflowRun.invoke({ id: run.id }), 'common.error')
              }
            >
              {t('common.cancel')}
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );

  return (
    <Popover content={content} trigger='click' position='br'>
      <button
        type='button'
        data-testid='conversation-workflow-run-pill'
        data-status={run.status}
        aria-label={pillLabel}
        className={classNames(
          'min-w-0 shrink max-w-220px flex items-center gap-6px h-24px px-8px rd-12px border border-solid cursor-pointer text-12px',
          run.status === 'waiting_approval'
            ? 'bg-[rgba(var(--warning-6),0.10)] border-[rgba(var(--warning-6),0.35)] text-[rgb(var(--warning-6))]'
            : run.status === 'failed' || run.status === 'rejected'
              ? 'bg-[rgba(var(--danger-6),0.08)] border-[rgba(var(--danger-6),0.30)] text-[rgb(var(--danger-6))]'
              : 'bg-fill-1 border-[var(--color-border-2)] text-t-secondary'
        )}
      >
        <Connection theme='outline' size='12' />
        <span className='truncate'>{pillLabel}</span>
      </button>
    </Popover>
  );
};

export default ConversationWorkflowRunPill;
