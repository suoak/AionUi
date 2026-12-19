import { agentLibraryPath } from './agentLibraryRoutes';
import SettingsPageWrapper from '../settings/components/SettingsPageWrapper';
import SettingsPageHeader from '../settings/components/SettingsPageHeader';
import { Button, Collapse, Message, Modal, Tag, Tooltip, Typography } from '@arco-design/web-react';
import { ipcBridge } from '@/common';
import type {
  AgentCenterDetail,
  AgentVisibility,
  AgentWorkflowNodeRun,
  AgentWorkflowRun,
} from '@/common/types/agent/agentCenterTypes';
import {
  DEFAULT_PLAYBOOK_APPROVAL_MESSAGE,
  MAX_WORKFLOW_NODE_ATTEMPTS,
  PIPELINE_STAGE_ORDER,
  canRetryWorkflowNode,
  getPipelineStagesForRun,
  getPlaybookSettings,
  getReadableWorkflowOutput,
  getWorkflowNodeDurationMs,
  hasActiveWorkflowRuns,
} from '@/common/types/agent/agentWorkflow';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { formatAgentCenterError } from './agentCenterErrors';
import { summarizeWorkflowRunError } from './workflowRunError';
import { mcpPolicyChip } from './mcpPolicyCopy';

const { Text } = Typography;
const ACTIVE_WORKFLOW_REFRESH_MS = 3000;
const IDLE_WORKFLOW_REFRESH_MS = 15000;

/**
 * ChatGPT-inspired agent detail hub: instructions, capabilities, skills, and
 * lifecycle actions. Skill evolution is intentionally a separate product area.
 */
/** Readable run error: unwraps provider JSON; the raw text stays on hover for diagnostics. */
const WorkflowRunErrorText: React.FC<{
  error: string | null | undefined;
  className?: string;
  testId?: string;
  withStatusLabel?: boolean;
}> = ({ error, className, testId, withStatusLabel }) => {
  const { t } = useTranslation();
  const summary = summarizeWorkflowRunError(error);
  if (!summary.message && !summary.code) return null;
  const localized =
    summary.code === 'overloaded'
      ? t('agent.agentCenter.workflowRuns.providerErrors.overloaded')
      : summary.code === 'rate_limited'
        ? t('agent.agentCenter.workflowRuns.providerErrors.rateLimited')
        : summary.code === 'invalid_api_key'
          ? t('agent.agentCenter.workflowRuns.providerErrors.invalidApiKey')
          : summary.code === 'local_test_failure'
            ? t('agent.agentCenter.workflowRuns.providerErrors.localTestFailure')
            : summary.message;
  const text =
    withStatusLabel && summary.status
      ? t('agent.agentCenter.workflowRuns.failedWithStatus', { status: summary.status, message: localized })
      : summary.status
        ? `${localized} (HTTP ${summary.status})`
        : localized;
  return (
    <Text type='error' className={className} data-testid={testId} title={error ?? undefined}>
      {text}
    </Text>
  );
};

type RawRecord = Record<string, unknown>;

const approvalDecision = (output: unknown): { decision: 'approve' | 'reject'; comment?: string } | undefined => {
  if (!output || typeof output !== 'object') return undefined;
  const record = output as RawRecord;
  if (record.decision !== 'approve' && record.decision !== 'reject') return undefined;
  return {
    decision: record.decision,
    comment: typeof record.comment === 'string' && record.comment.trim() ? record.comment : undefined,
  };
};

const collectRunRawData = (run: AgentWorkflowRun): RawRecord => {
  const raw: RawRecord = { run_id: run.id };
  if (run.variables?.input !== undefined) raw.input = run.variables.input;
  if (run.variables && Object.keys(run.variables).length > 0) raw.variables = run.variables;
  if (run.output !== undefined) raw.output = run.output;
  raw.steps = run.nodes.map((node) => {
    const step: RawRecord = { id: node.node_id, kind: node.kind, status: node.status };
    if (node.execution_id) step.execution_id = node.execution_id;
    if (node.conversation_id) step.conversation_id = node.conversation_id;
    if (node.output !== undefined) step.output = node.output;
    if (node.error) step.error = node.error;
    if (node.attempts?.length) step.attempts = node.attempts;
    return step;
  });
  return raw;
};

export const hasWorkflowRunDetails = (run: AgentWorkflowRun): boolean =>
  run.variables?.input !== undefined ||
  run.output !== undefined ||
  run.nodes.some(
    (node) =>
      node.output !== undefined ||
      Boolean(node.error) ||
      Boolean(node.conversation_id) ||
      Boolean(node.attempts?.length)
  );

/**
 * Technical details of one run, grouped by pipeline stage and limited to readable
 * input, output and error text. Ids and raw payloads sit behind a closed "raw data" toggle.
 */
const WorkflowRunDetails: React.FC<{ run: AgentWorkflowRun }> = ({ run }) => {
  const { t, i18n } = useTranslation();
  const stages = getPipelineStagesForRun(run);
  const stateOf = (stage: string) => stages.find((item) => item.stage === stage)?.state ?? 'pending';
  const inputText = run.variables?.input !== undefined ? getReadableWorkflowOutput(run.variables.input) : undefined;
  const executionNodes = run.nodes.filter((node) => ['agent', 'tool', 'condition'].includes(node.kind));
  const reviewNodes = run.nodes.filter((node) => node.kind === 'approval');

  const stateLabel = (state: string): string | undefined => {
    if (state === 'pending') return undefined;
    if (state === 'active') return t('agent.agentCenter.pipeline.stages.running');
    if (state === 'waiting') return t('agent.agentCenter.workflowRuns.status.waiting_approval');
    return t(`agent.agentCenter.pipeline.stageState.${state as 'completed'}`);
  };

  const formatDuration = (ms: number) =>
    new Intl.NumberFormat(i18n.language, {
      style: 'unit',
      unit: 'second',
      unitDisplay: 'short',
      maximumFractionDigits: 1,
    }).format(ms / 1000);

  const renderExecutionNode = (node: AgentWorkflowNodeRun) => {
    const duration = getWorkflowNodeDurationMs(node);
    const output = getReadableWorkflowOutput(node.output);
    const showKind = node.kind !== 'agent' || executionNodes.length > 1;
    return (
      <div key={node.node_id} className='flex flex-col gap-4px'>
        {showKind || duration !== undefined ? (
          <div className='flex items-center gap-6px flex-wrap'>
            {showKind ? (
              <Text bold className='text-12px'>
                {t(`agent.agentCenter.workflow.nodes.${node.kind}`)}
              </Text>
            ) : null}
            {node.kind === 'tool' && (node.attempt ?? 1) > 1 ? (
              <Tag size='small' bordered>
                {t('agent.agentCenter.workflowRuns.attempt', {
                  attempt: node.attempt ?? 1,
                  max: MAX_WORKFLOW_NODE_ATTEMPTS,
                })}
              </Tag>
            ) : null}
            {duration !== undefined ? (
              <Text type='secondary' className='text-12px'>
                {formatDuration(duration)}
              </Text>
            ) : null}
          </div>
        ) : null}
        {node.error ? <WorkflowRunErrorText error={node.error} className='block text-12px' /> : null}
        {output !== undefined ? (
          <pre className='m-0 max-h-200px overflow-auto whitespace-pre-wrap break-words text-12px text-t-secondary'>
            {output}
          </pre>
        ) : null}
        {node.attempts && node.attempts.length > 0 ? (
          <div className='mt-4px flex flex-col gap-4px border-t border-[var(--color-border-2)] pt-6px'>
            <Text bold className='text-12px'>
              {t('agent.agentCenter.workflowRuns.attemptHistory')}
            </Text>
            {node.attempts.map((attempt) => {
              const attemptOutput = getReadableWorkflowOutput(attempt.output);
              return (
                <div key={`${attempt.attempt}-${attempt.execution_id ?? 'legacy'}`} className='flex flex-col gap-2px'>
                  <div className='flex items-center gap-6px flex-wrap'>
                    <Text className='text-12px'>
                      {t('agent.agentCenter.workflowRuns.attemptNumber', { attempt: attempt.attempt })}
                    </Text>
                    <Text type='secondary' className='text-12px'>
                      {attempt.status === 'cancelled'
                        ? t('agent.agentCenter.workflowRuns.status.cancelled')
                        : t(`agent.agentCenter.workflowRuns.nodeStatus.${attempt.status}`)}
                    </Text>
                  </div>
                  {attempt.error ? <WorkflowRunErrorText error={attempt.error} className='block text-12px' /> : null}
                  {attemptOutput !== undefined ? (
                    <pre className='m-0 max-h-120px overflow-auto whitespace-pre-wrap break-words text-12px text-t-secondary'>
                      {attemptOutput}
                    </pre>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
    );
  };

  const section = (stage: 'input' | 'running' | 'review', body: React.ReactNode) => {
    const label = stateLabel(stateOf(stage));
    return (
      <div className='flex flex-col gap-4px' data-testid={`agent-run-details-${stage}`}>
        <div className='flex items-center gap-6px'>
          <Text bold className='text-12px'>
            {t(`agent.agentCenter.pipeline.stages.${stage}`)}
          </Text>
          {label ? (
            <Text type='secondary' className='text-12px'>
              · {label}
            </Text>
          ) : null}
        </div>
        {body}
      </div>
    );
  };

  const reviewState = stateOf('review');
  const decisions = reviewNodes.map((node) => approvalDecision(node.output)).filter(Boolean);

  return (
    <div className='flex flex-col gap-10px' data-testid='agent-run-details'>
      {section(
        'input',
        inputText ? (
          <pre className='m-0 max-h-160px overflow-auto whitespace-pre-wrap break-words text-12px text-t-secondary'>
            {inputText}
          </pre>
        ) : (
          <Text type='secondary' className='text-12px'>
            {t('agent.agentCenter.pipeline.details.noInput')}
          </Text>
        )
      )}
      {section(
        'running',
        executionNodes.some(
          (node) =>
            node.error || getReadableWorkflowOutput(node.output) !== undefined || (node.attempts?.length ?? 0) > 0
        ) ? (
          <div className='flex flex-col gap-6px'>{executionNodes.map(renderExecutionNode)}</div>
        ) : (
          <Text type='secondary' className='text-12px'>
            {t('agent.agentCenter.pipeline.details.noOutput')}
          </Text>
        )
      )}
      {reviewState !== 'skipped'
        ? section(
            'review',
            decisions.length ? (
              <div className='flex flex-col gap-2px'>
                {decisions.map((item, index) => (
                  <Text key={index} type='secondary' className='text-12px'>
                    {item!.decision === 'approve'
                      ? t('agent.agentCenter.workflowRuns.approvalApproved')
                      : t('agent.agentCenter.workflowRuns.approvalRejected')}
                    {item!.comment ? `：${item!.comment}` : ''}
                  </Text>
                ))}
              </div>
            ) : null
          )
        : null}
      <details className='text-12px' data-testid='agent-run-raw-data'>
        <summary className='cursor-pointer text-t-secondary'>{t('agent.agentCenter.pipeline.details.rawData')}</summary>
        <pre className='mb-0 mt-4px max-h-240px overflow-auto whitespace-pre-wrap break-words rounded-6px bg-[var(--color-fill-2)] p-8px text-12px text-t-secondary'>
          {JSON.stringify(collectRunRawData(run), null, 2)}
        </pre>
      </details>
    </div>
  );
};

const AgentCenterDetailPage: React.FC = () => {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const statusLabel: Record<string, string> = {
    draft: t('agent.agentCenter.list.status.draft'),
    published: t('agent.agentCenter.list.status.published'),
    archived: t('agent.agentCenter.list.status.archived'),
  };
  const visibilityLabel: Record<AgentVisibility, string> = {
    private: t('agent.agentCenter.list.visibility.private'),
    team: t('agent.agentCenter.list.visibility.team'),
    enterprise: t('agent.agentCenter.list.visibility.enterprise'),
  };
  const [message, messageContext] = Message.useMessage({ maxCount: 5 });
  const messageRef = useRef(message);
  messageRef.current = message;
  const [detail, setDetail] = useState<AgentCenterDetail | null>(null);
  const [instructions, setInstructions] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [workflowRuns, setWorkflowRuns] = useState<AgentWorkflowRun[]>([]);
  const [pageVisible, setPageVisible] = useState(() => document.visibilityState !== 'hidden');
  const workflowRefreshPendingRef = useRef<{ id: string; request: number } | null>(null);
  const workflowRefreshRequestRef = useRef(0);
  const loadRequestRef = useRef(0);
  const previousPageVisibleRef = useRef(pageVisible);

  const load = useCallback(async () => {
    if (!id) return;
    const loadRequest = ++loadRequestRef.current;
    const workflowRequest = ++workflowRefreshRequestRef.current;
    setLoading(true);
    setLoadError(null);
    try {
      const [agent, runs] = await Promise.all([
        ipcBridge.agentCenter.get.invoke({ id }),
        ipcBridge.agentCenter.listWorkflowRuns.invoke({ id }),
      ]);
      if (loadRequest !== loadRequestRef.current) return;
      setDetail(agent);
      if (workflowRequest === workflowRefreshRequestRef.current) setWorkflowRuns(runs);
      setInstructions(agent.assistant.rules?.content ?? '');
    } catch (error) {
      if (loadRequest !== loadRequestRef.current) return;
      console.error(error);
      const msg = formatAgentCenterError(error, t('agent.agentCenter.detail.loadFailed'));
      setDetail(null);
      setLoadError(msg);
      messageRef.current.error(msg);
    } finally {
      if (loadRequest === loadRequestRef.current) setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
    return () => {
      loadRequestRef.current += 1;
      workflowRefreshRequestRef.current += 1;
      if (workflowRefreshPendingRef.current?.id === id) workflowRefreshPendingRef.current = null;
    };
  }, [load]);

  const hasActiveRuns = useMemo(() => hasActiveWorkflowRuns(workflowRuns), [workflowRuns]);
  const playbookSettings = useMemo(() => (detail ? getPlaybookSettings(detail.meta.workflow) : null), [detail]);

  const refreshWorkflowRuns = useCallback(async () => {
    if (!id || workflowRefreshPendingRef.current?.id === id) return;
    const request = ++workflowRefreshRequestRef.current;
    workflowRefreshPendingRef.current = { id, request };
    try {
      const runs = await ipcBridge.agentCenter.listWorkflowRuns.invoke({ id });
      if (request === workflowRefreshRequestRef.current) setWorkflowRuns(runs);
    } catch (error) {
      console.error(error);
    } finally {
      if (workflowRefreshPendingRef.current?.request === request) workflowRefreshPendingRef.current = null;
    }
  }, [id]);

  useEffect(() => {
    const handleVisibilityChange = () => setPageVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, []);

  useEffect(() => {
    if (!id || !pageVisible) return;
    const timer = window.setInterval(
      () => {
        void refreshWorkflowRuns();
      },
      hasActiveRuns ? ACTIVE_WORKFLOW_REFRESH_MS : IDLE_WORKFLOW_REFRESH_MS
    );
    return () => window.clearInterval(timer);
  }, [hasActiveRuns, id, pageVisible, refreshWorkflowRuns]);

  useEffect(() => {
    if (pageVisible && !previousPageVisibleRef.current) void refreshWorkflowRuns();
    previousPageVisibleRef.current = pageVisible;
  }, [pageVisible, refreshWorkflowRuns]);

  const chips = useMemo(() => {
    if (!detail) return [] as string[];
    const out: string[] = [];
    out.push(visibilityLabel[detail.meta.visibility]);
    out.push(statusLabel[detail.meta.status] ?? detail.meta.status);
    if (detail.meta.version > 0) out.push(`v${detail.meta.version}`);
    out.push(`Skills ${detail.meta.skill_refs.length}`);
    out.push(mcpPolicyChip(detail.meta.mcp_policy, t));
    const model = detail.assistant.defaults.model;
    if (model.mode === 'fixed' && model.value)
      out.push(t('agent.agentCenter.detail.modelFixed', { model: model.value }));
    else out.push(t('agent.agentCenter.detail.modelAuto'));
    return out;
  }, [detail, t]);

  const handleTryRun = async () => {
    if (!id) return;
    navigate('/guid', {
      state: {
        selectedAssistantId: id,
        agentWorkflowStartAssistantId: id,
        agentWorkflowInputPlaceholder: detail?.meta.workflow.input.placeholder,
        agentCenterPreviewMode: detail?.meta.status === 'published' ? 'published' : 'draft',
        focusPrefill: true,
        agentCenterReturnTo: agentLibraryPath.detail(id),
      },
    });
  };

  // E3-5 beta: open Guid in Fan-out mode with this agent in slot 1, so the
  // same prompt runs in parallel worktrees and the results can be compared.
  const handleFanoutTrial = () => {
    if (!id) return;
    navigate('/guid', {
      state: {
        selectedAssistantId: id,
        agentCenterFanoutTrial: true,
        focusPrefill: true,
        agentCenterReturnTo: agentLibraryPath.detail(id),
      },
    });
  };

  const handleApproval = async (runId: string, decision: 'approve' | 'reject') => {
    setBusy(true);
    try {
      await ipcBridge.agentCenter.decideWorkflowApproval.invoke({ id: runId, decision });
      messageRef.current.success(
        t(
          decision === 'approve'
            ? 'agent.agentCenter.workflowRuns.approvalApproved'
            : 'agent.agentCenter.workflowRuns.approvalRejected'
        )
      );
      await load();
    } catch (error) {
      console.error(error);
      messageRef.current.error(formatAgentCenterError(error, t('agent.agentCenter.workflowRuns.approvalError')));
    } finally {
      setBusy(false);
    }
  };

  const handleCancelRun = (run: AgentWorkflowRun) => {
    const retryCancellation = run.status === 'cancelled' && run.cancellation_status === 'failed';
    Modal.confirm({
      title: retryCancellation ? t('agent.agentCenter.workflowRuns.retryCancellation') : t('common.confirm'),
      content: retryCancellation
        ? t('agent.agentCenter.workflowRuns.retryCancellationDescription')
        : `${t('common.cancel')} ${run.id}?`,
      okText: retryCancellation ? t('agent.agentCenter.workflowRuns.retryCancellation') : t('common.cancel'),
      cancelText: t('common.close'),
      onOk: async () => {
        setBusy(true);
        try {
          await ipcBridge.agentCenter.cancelWorkflowRun.invoke({ id: run.id });
          await load();
        } catch (error) {
          console.error(error);
          messageRef.current.error(formatAgentCenterError(error, t('common.error')));
          throw error;
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const handleRetryRun = (run: AgentWorkflowRun) => {
    const node = run.nodes[run.current_node_index];
    const isAgentRetry = node?.kind === 'agent';
    Modal.confirm({
      title: t(
        isAgentRetry
          ? 'agent.agentCenter.workflowRuns.agentRetryConfirmTitle'
          : 'agent.agentCenter.workflowRuns.retryConfirmTitle'
      ),
      content: t(
        isAgentRetry
          ? 'agent.agentCenter.workflowRuns.agentRetryConfirmDescription'
          : 'agent.agentCenter.workflowRuns.retryConfirmDescription',
        {
          attempt: node?.attempt ?? 1,
          max: MAX_WORKFLOW_NODE_ATTEMPTS,
        }
      ),
      okText: t('common.retry'),
      cancelText: t('common.cancel'),
      onOk: async () => {
        if (isAgentRetry) {
          navigate('/guid', {
            state: {
              selectedAssistantId: run.assistant_id,
              agentWorkflowRetryRunId: run.id,
              prefillPrompt: node?.agent_plan?.message,
              focusPrefill: true,
              agentCenterReturnTo: agentLibraryPath.detail(run.assistant_id),
            },
          });
          return;
        }
        setBusy(true);
        try {
          await ipcBridge.agentCenter.retryWorkflowRun.invoke({ id: run.id });
          await load();
        } catch (error) {
          console.error(error);
          messageRef.current.error(formatAgentCenterError(error, t('common.error')));
          throw error;
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const handlePublish = async () => {
    if (!id) return;
    setBusy(true);
    try {
      const published = await ipcBridge.agentCenter.publish.invoke({
        id,
        pin_skills_on_publish: true,
      });
      messageRef.current.success(t('agent.agentCenter.list.publishedToast', { version: published.meta.version }));
      await load();
    } catch (error) {
      console.error(error);
      messageRef.current.error(formatAgentCenterError(error, t('agent.agentCenter.list.publishFailed')));
    } finally {
      setBusy(false);
    }
  };

  const handleUnpublish = () => {
    if (!id) return;
    Modal.confirm({
      title: t('agent.agentCenter.unpublish.confirmTitle'),
      content: t('agent.agentCenter.unpublish.confirmDescription'),
      okText: t('agent.agentCenter.actions.unpublish'),
      cancelText: t('common.cancel'),
      onOk: async () => {
        setBusy(true);
        try {
          await ipcBridge.agentCenter.unpublish.invoke({ id });
          messageRef.current.success(t('agent.agentCenter.unpublish.success'));
          await load();
        } catch (error) {
          console.error(error);
          messageRef.current.error(formatAgentCenterError(error, t('agent.agentCenter.unpublish.error')));
          throw error;
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const handleEdit = () => {
    if (!id || !detail) return;
    if (detail.meta.status !== 'published') {
      navigate(agentLibraryPath.edit(id));
      return;
    }
    Modal.confirm({
      title: t('agent.agentCenter.unpublish.confirmTitle'),
      content: t('agent.agentCenter.unpublish.confirmDescription'),
      okText: t('agent.agentCenter.actions.unpublish'),
      cancelText: t('common.cancel'),
      onOk: async () => {
        setBusy(true);
        try {
          await ipcBridge.agentCenter.unpublish.invoke({ id });
          navigate(agentLibraryPath.edit(id));
        } catch (error) {
          console.error(error);
          messageRef.current.error(formatAgentCenterError(error, t('agent.agentCenter.unpublish.error')));
          throw error;
        } finally {
          setBusy(false);
        }
      },
    });
  };

  if (!id) {
    return (
      <div className='p-24px'>
        <Text type='secondary'>{t('agent.agentCenter.detail.missingId')}</Text>
      </div>
    );
  }

  return (
    <SettingsPageWrapper contentClassName='!max-w-none'>
      <div className='flex flex-col gap-16px' data-testid='agent-center-detail'>
        {messageContext}
        <SettingsPageHeader
          sticky={false}
          data-testid='agent-center-detail-header'
          onBack={() => navigate(agentLibraryPath.list)}
          backLabel={t('agent.agentCenter.wizard.back')}
          backTestId='agent-center-detail-back'
          title={detail?.assistant.profile.name ?? t('agent.agentCenter.title')}
          description={
            detail ? (
              <span className='flex flex-col gap-8px'>
                <span>{detail.assistant.profile.description || t('agent.agentCenter.detail.noDescription')}</span>
                {chips.length ? (
                  <span className='flex flex-wrap gap-6px'>
                    {chips.map((c) => (
                      <Tag key={c} size='small' bordered className='!bg-fill-2 !text-t-secondary !border-border-2'>
                        {c}
                      </Tag>
                    ))}
                  </span>
                ) : null}
              </span>
            ) : !loading && !loadError ? (
              t('agent.agentCenter.detail.notFound')
            ) : undefined
          }
          actions={
            detail ? (
              <>
                <Button type='primary' loading={busy} onClick={() => void handleTryRun()}>
                  {t('agent.agentCenter.list.tryRun')}
                </Button>
                {detail.meta.status === 'published' ? (
                  <Tooltip content={t('agent.agentCenter.detail.fanoutTooltip')}>
                    <Button loading={busy} onClick={handleFanoutTrial} data-testid='agent-center-fanout-trial'>
                      {t('agent.agentCenter.detail.fanout')}
                      <Tag size='small' color='orangered' className='ms-6px'>
                        {t('common.beta')}
                      </Tag>
                    </Button>
                  </Tooltip>
                ) : null}
                <Button loading={busy} onClick={handleEdit}>
                  {t('agent.agentCenter.list.edit')}
                </Button>
                {detail.meta.status === 'draft' || detail.meta.status === 'published' ? (
                  <Button loading={busy} onClick={() => void handlePublish()}>
                    {detail.meta.status === 'draft'
                      ? t('agent.agentCenter.list.publish')
                      : t('agent.agentCenter.detail.republish')}
                  </Button>
                ) : null}
                {detail.meta.status === 'published' ? (
                  <Button status='danger' loading={busy} onClick={handleUnpublish}>
                    {t('agent.agentCenter.actions.unpublish')}
                  </Button>
                ) : null}
              </>
            ) : undefined
          }
        />
        <div className='w-full max-w-880px flex flex-col'>
          {loading && <Text type='secondary'>{t('agent.agentCenter.list.loading')}</Text>}
          {!loading && loadError && (
            <div className='mb-12px flex items-center justify-between gap-12px'>
              <Text type='error'>{loadError}</Text>
              <Button size='small' onClick={() => void load()}>
                {t('agent.agentCenter.list.retry')}
              </Button>
            </div>
          )}
          {detail ? (
            <>
              <div className='grid grid-cols-1 lg:grid-cols-2 gap-16px mb-16px'>
                <div className='rounded-8px border border-[var(--color-border-2)] p-16px'>
                  <Text bold className='block mb-8px'>
                    {t('agent.agentCenter.detail.instructionsHeading')}
                  </Text>
                  {instructions.trim() ? (
                    <pre className='m-0 whitespace-pre-wrap text-12px text-[var(--color-text-2)] max-h-220px overflow-auto'>
                      {instructions.trim().slice(0, 1200)}
                      {instructions.trim().length > 1200 ? '…' : ''}
                    </pre>
                  ) : (
                    <Text type='secondary' className='text-12px'>
                      {t('agent.agentCenter.detail.noInstructions')}
                    </Text>
                  )}
                  {(detail.assistant.prompts?.recommended?.length ?? 0) > 0 ? (
                    <div className='mt-12px'>
                      <Text bold className='text-12px block mb-4px'>
                        {t('agent.agentCenter.starters.title')}
                      </Text>
                      <ul className='m-0 pl-18px text-12px text-t-secondary'>
                        {detail.assistant.prompts.recommended.slice(0, 5).map((p, i) => (
                          <li key={`${p}-${i}`}>{p}</li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <Text type='secondary' className='text-12px mt-8px block'>
                      {t('agent.agentCenter.detail.noStarters')}
                    </Text>
                  )}
                </div>

                <div className='rounded-8px border border-[var(--color-border-2)] p-16px'>
                  <Text bold className='block mb-8px'>
                    {t('agent.agentCenter.detail.pinnedSkills')}
                  </Text>
                  {detail.meta.skill_refs.length === 0 ? (
                    <Text type='secondary' className='text-12px'>
                      {t('agent.agentCenter.emptyPinnedSkills')}
                    </Text>
                  ) : (
                    <div className='flex flex-col gap-8px'>
                      {detail.meta.skill_refs.map((ref) => (
                        <div
                          key={`${ref.skill_key}-${ref.pinned_version ?? 'latest'}`}
                          className='text-13px flex justify-between gap-8px'
                        >
                          <span className='truncate font-medium'>{ref.skill_key}</span>
                          <Text type='secondary' className='text-12px shrink-0'>
                            {ref.version_policy === 'pin' ? `pin ${ref.pinned_version ?? ''}` : 'latest'}
                            {ref.source ? ` · ${ref.source}` : ''}
                          </Text>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div
                className='rounded-8px border border-[var(--color-border-2)] p-16px'
                data-testid='agent-playbook-summary'
              >
                <Text bold className='block mb-8px'>
                  {t('agent.agentCenter.playbook.summaryTitle')}
                </Text>
                <div className='flex items-center gap-6px flex-wrap mb-8px' data-testid='agent-detail-pipeline'>
                  {PIPELINE_STAGE_ORDER.map((stage, index) => (
                    <React.Fragment key={stage}>
                      {index > 0 ? <Text type='secondary'>→</Text> : null}
                      <Tag
                        size='small'
                        bordered
                        className={stage === 'review' && !playbookSettings?.requireReview ? 'opacity-60' : undefined}
                      >
                        {t(`agent.agentCenter.pipeline.stages.${stage}`)}
                        {stage === 'review' && !playbookSettings?.requireReview
                          ? ` · ${t('agent.agentCenter.pipeline.reviewSkipped')}`
                          : ''}
                      </Tag>
                    </React.Fragment>
                  ))}
                </div>
                {playbookSettings?.hasAdvancedNodes ? (
                  <div className='flex items-center gap-6px flex-wrap mb-8px' data-testid='agent-detail-advanced-steps'>
                    {detail.meta.workflow.nodes
                      .filter((node) => node.kind !== 'start' && node.kind !== 'output')
                      .map((node, index) => (
                        <React.Fragment key={node.id}>
                          {index > 0 ? <Text type='secondary'>→</Text> : null}
                          <Tag size='small' bordered>
                            {t(`agent.agentCenter.workflow.nodes.${node.kind}`)}
                          </Tag>
                        </React.Fragment>
                      ))}
                    <Text type='secondary' className='text-12px'>
                      {t('agent.agentCenter.playbook.advancedDetail')}
                    </Text>
                  </div>
                ) : null}
                <Text type='secondary' className='text-12px block'>
                  {t('agent.agentCenter.playbook.contractSummary', {
                    input: detail.meta.workflow.input.placeholder || t('agent.agentCenter.playbook.defaultInput'),
                    output: t(
                      `agent.agentCenter.playbook.outputFormats.${
                        detail.meta.workflow.output.format === 'plain_text'
                          ? 'plainText'
                          : detail.meta.workflow.output.format
                      }`
                    ),
                    review: playbookSettings?.requireReview
                      ? t('agent.agentCenter.playbook.reviewOn')
                      : t('agent.agentCenter.playbook.reviewOff'),
                  })}
                </Text>
                {detail.meta.workflow.output.schema?.length ? (
                  <div className='mt-8px'>
                    <Text type='secondary' className='text-12px block mb-6px'>
                      {t('agent.agentCenter.playbook.outputSchema.summary', {
                        count: detail.meta.workflow.output.schema.length,
                      })}
                    </Text>
                    <div className='flex items-center gap-6px flex-wrap'>
                      {detail.meta.workflow.output.schema.map((field) => (
                        <Tag key={field.name} size='small'>
                          {field.name}: {t(`agent.agentCenter.playbook.outputSchema.types.${field.type}`)}
                          {field.required ? ' *' : ''}
                        </Tag>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
              <div className='rounded-8px border border-[var(--color-border-2)] p-16px mt-16px'>
                <div className='flex items-center justify-between gap-8px mb-8px'>
                  <Text bold>{t('agent.agentCenter.pipeline.runsTitle')}</Text>
                  <Button size='mini' onClick={() => void load()}>
                    {t('agent.agentCenter.workflowRuns.refresh')}
                  </Button>
                </div>
                {workflowRuns.length === 0 ? (
                  <Text type='secondary' className='text-12px'>
                    {t('agent.agentCenter.pipeline.runsEmpty')}
                  </Text>
                ) : (
                  <div className='flex flex-col gap-8px'>
                    {workflowRuns.slice(0, 10).map((run) => (
                      <div key={run.id} className='rounded-6px bg-[var(--color-fill-1)] p-10px'>
                        <div className='flex items-center justify-between gap-8px flex-wrap'>
                          <div className='flex items-center gap-6px min-w-0'>
                            <Tag
                              size='small'
                              color={
                                run.status === 'completed'
                                  ? 'green'
                                  : run.status === 'failed' ||
                                      run.status === 'rejected' ||
                                      run.cancellation_status === 'failed'
                                    ? 'red'
                                    : run.cancellation_status === 'requested'
                                      ? 'orange'
                                      : run.status === 'cancelled'
                                        ? undefined
                                        : 'arcoblue'
                              }
                            >
                              {run.status === 'cancelled' && run.cancellation_status === 'requested'
                                ? t('agent.agentCenter.workflowRuns.cancellationRequested')
                                : run.status === 'cancelled' && run.cancellation_status === 'failed'
                                  ? t('agent.agentCenter.workflowRuns.cancellationFailed')
                                  : run.status === 'cancelled'
                                    ? t('agent.agentCenter.workflowRuns.status.cancelled')
                                    : t(`agent.agentCenter.workflowRuns.status.${run.status}`)}
                            </Tag>
                            <Tag size='small'>
                              {run.preview_mode === 'published'
                                ? t('agent.agentCenter.workflowRuns.publishedRevision', { revision: run.revision })
                                : t('agent.agentCenter.workflowRuns.draftRevision')}
                            </Tag>
                          </div>
                          <Text type='secondary' className='text-12px'>
                            {new Date(run.updated_at).toLocaleString()}
                          </Text>
                        </div>
                        <div className='mt-8px flex items-center gap-6px flex-wrap' data-testid='agent-run-pipeline'>
                          {getPipelineStagesForRun(run).map(({ stage, state }, index) => (
                            <React.Fragment key={stage}>
                              {index > 0 ? (
                                <Text type='secondary' className='text-12px'>
                                  →
                                </Text>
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
                            </React.Fragment>
                          ))}
                        </div>
                        {getReadableWorkflowOutput(run.output) !== undefined ? (
                          <div className='mt-8px rounded-6px border border-[var(--color-border-2)] p-8px'>
                            <Text bold className='text-12px'>
                              {t('agent.agentCenter.workflowRuns.output')}
                            </Text>
                            <pre className='mb-0 mt-4px max-h-240px overflow-auto whitespace-pre-wrap text-12px text-t-secondary'>
                              {getReadableWorkflowOutput(run.output) ?? ''}
                            </pre>
                          </div>
                        ) : null}
                        {hasWorkflowRunDetails(run) ? (
                          <Collapse className='mt-8px' bordered={false}>
                            <Collapse.Item header={t('common.technical_details')} name='node-details'>
                              <WorkflowRunDetails run={run} />
                            </Collapse.Item>
                          </Collapse>
                        ) : null}
                        {run.next_action?.kind === 'invoke_tool' ? (
                          <div className='mt-8px rounded-6px border border-[var(--color-border-2)] p-8px'>
                            <Text className='text-12px block'>
                              {t('agent.agentCenter.workflow.nodes.tool')}: {run.next_action.mcp_server_id} /{' '}
                              {run.next_action.tool_name}
                            </Text>
                            <pre className='mb-0 mt-6px max-h-120px overflow-auto whitespace-pre-wrap text-12px text-t-secondary'>
                              {JSON.stringify(run.next_action.arguments, null, 2)}
                            </pre>
                          </div>
                        ) : null}
                        {run.next_action?.kind === 'await_approval' ? (
                          <div className='mt-8px flex items-center justify-between gap-8px flex-wrap'>
                            <Text className='text-12px'>
                              {!run.next_action.message || run.next_action.message === DEFAULT_PLAYBOOK_APPROVAL_MESSAGE
                                ? t('agent.agentCenter.playbook.approvalPrompt')
                                : run.next_action.message}
                            </Text>
                            <div className='flex gap-6px'>
                              <Button
                                size='mini'
                                type='primary'
                                loading={busy}
                                onClick={() => void handleApproval(run.id, 'approve')}
                              >
                                {t('agent.agentCenter.workflowRuns.approve')}
                              </Button>
                              <Button
                                size='mini'
                                status='danger'
                                loading={busy}
                                onClick={() => void handleApproval(run.id, 'reject')}
                              >
                                {t('agent.agentCenter.workflowRuns.reject')}
                              </Button>
                            </div>
                          </div>
                        ) : null}
                        {run.status === 'running' || run.status === 'waiting_approval' ? (
                          <div className='mt-8px flex justify-end'>
                            <Button size='mini' status='danger' loading={busy} onClick={() => handleCancelRun(run)}>
                              {t('common.cancel')}
                            </Button>
                          </div>
                        ) : null}
                        {run.status === 'cancelled' && run.cancellation_status === 'failed' ? (
                          <div className='mt-8px flex justify-end'>
                            <Button size='mini' status='danger' loading={busy} onClick={() => handleCancelRun(run)}>
                              {t('agent.agentCenter.workflowRuns.retryCancellation')}
                            </Button>
                          </div>
                        ) : null}
                        {run.status === 'failed' ? (
                          <div className='mt-8px flex items-center justify-between gap-8px'>
                            <WorkflowRunErrorText
                              error={run.nodes[run.current_node_index]?.error}
                              className='text-12px'
                              testId='agent-workflow-run-error'
                              withStatusLabel
                            />
                            {run.nodes[run.current_node_index]?.kind === 'agent' ||
                            run.nodes[run.current_node_index]?.kind === 'tool' ? (
                              canRetryWorkflowNode(run.nodes[run.current_node_index]) ? (
                                <Button size='mini' loading={busy} onClick={() => handleRetryRun(run)}>
                                  {t('common.retry')}
                                </Button>
                              ) : (
                                <Text type='secondary' className='text-12px'>
                                  {t('agent.agentCenter.workflowRuns.retryLimitReached', {
                                    max: MAX_WORKFLOW_NODE_ATTEMPTS,
                                  })}
                                </Text>
                              )
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </SettingsPageWrapper>
  );
};

export default AgentCenterDetailPage;
