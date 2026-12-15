import { Button, Collapse, Message, Modal, Tag, Tooltip, Typography } from '@arco-design/web-react';
import { ipcBridge } from '@/common';
import type { AgentCenterDetail, AgentVisibility, AgentWorkflowRun } from '@/common/types/agent/agentCenterTypes';
import {
  MAX_WORKFLOW_NODE_ATTEMPTS,
  canRetryWorkflowNode,
  formatWorkflowNodeOutput,
  getWorkflowNodeDurationMs,
  hasActiveWorkflowRuns,
} from '@/common/types/agent/agentWorkflow';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import AppPageShell from '@/renderer/components/layout/AppPageShell';
import SettingsPageHeader from '@/renderer/pages/settings/components/SettingsPageHeader';
import { formatAgentCenterError } from './agentCenterErrors';
import { mcpPolicyChip } from './mcpPolicyCopy';

const { Text } = Typography;
const ACTIVE_WORKFLOW_REFRESH_MS = 3000;
const IDLE_WORKFLOW_REFRESH_MS = 15000;

/**
 * ChatGPT-inspired agent detail hub: instructions, capabilities, skills, and
 * lifecycle actions. Skill evolution is intentionally a separate product area.
 */
const AgentCenterDetailPage: React.FC = () => {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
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
        agentCenterReturnTo: `/agents/${id}`,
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
        agentCenterReturnTo: `/agents/${id}`,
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
              agentCenterReturnTo: `/agents/${run.assistant_id}`,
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
      navigate(`/agents/${id}/edit`);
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
          navigate(`/agents/${id}/edit`);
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
      <AppPageShell data-testid='agent-center-detail'>
        <Text type='secondary'>{t('agent.agentCenter.detail.missingId')}</Text>
      </AppPageShell>
    );
  }

  const headerTitle = detail?.assistant.profile.name ?? t('agent.agentCenter.title');
  const headerDescription =
    detail?.assistant.profile.description ||
    (!loading && !loadError && !detail
      ? t('agent.agentCenter.detail.notFound')
      : t('agent.agentCenter.detail.noDescription'));

  return (
    <AppPageShell data-testid='agent-center-detail'>
      {messageContext}
      <div className='flex flex-col gap-16px'>
        <SettingsPageHeader
          sticky={false}
          data-testid='agent-center-detail-header'
          onBack={() => navigate('/agents')}
          backLabel={t('agent.agentCenter.wizard.back')}
          backTestId='agent-center-detail-back'
          title={headerTitle}
          description={
            detail ? (
              <span className='flex flex-col gap-8px'>
                <span>{headerDescription}</span>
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
            ) : (
              headerDescription
            )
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

      <div className='w-full max-w-880px'>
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
          <div className='rounded-8px border border-[var(--color-border-2)] p-16px'>
            <Text bold className='block mb-8px'>
              {t('agent.agentCenter.workflow.executionPath')}
            </Text>
            <div className='flex items-center gap-8px flex-wrap mb-8px'>
              {detail.meta.workflow.nodes.map((node, index) => (
                <React.Fragment key={node.id}>
                  {index > 0 ? <Text type='secondary'>→</Text> : null}
                  <Tag
                    bordered
                    className={
                      node.kind === 'agent'
                        ? '!bg-[rgba(var(--primary-6),0.12)] !text-primary !border-[rgba(var(--primary-6),0.35)]'
                        : node.kind === 'output'
                          ? '!bg-fill-2 !text-t-primary !border-border-2'
                          : '!bg-fill-1 !text-t-secondary !border-border-2'
                    }
                  >
                    {t(`agent.agentCenter.workflow.nodes.${node.kind as 'start' | 'agent' | 'output'}`)}
                  </Tag>
                </React.Fragment>
              ))}
            </div>
            <Text type='secondary' className='text-12px block'>
              {t('agent.agentCenter.workflow.contractSummary', {
                input: detail.meta.workflow.input.placeholder || t('agent.agentCenter.workflow.defaultInput'),
                output: t(
                  `agent.agentCenter.workflow.outputFormats.${
                    detail.meta.workflow.output.format === 'plain_text'
                      ? 'plainText'
                      : detail.meta.workflow.output.format
                  }`
                ),
              })}
            </Text>
            {detail.meta.workflow.output.schema?.length ? (
              <div className='mt-8px'>
                <Text type='secondary' className='text-12px block mb-6px'>
                  {t('agent.agentCenter.workflow.outputSchema.summary', {
                    count: detail.meta.workflow.output.schema.length,
                  })}
                </Text>
                <div className='flex items-center gap-6px flex-wrap'>
                  {detail.meta.workflow.output.schema.map((field) => (
                    <Tag key={field.name} size='small'>
                      {field.name}: {t(`agent.agentCenter.workflow.outputSchema.types.${field.type}`)}
                      {field.required ? ' *' : ''}
                    </Tag>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
          <div className='rounded-8px border border-[var(--color-border-2)] p-16px mt-16px'>
            <div className='flex items-center justify-between gap-8px mb-8px'>
              <Text bold>{t('agent.agentCenter.workflowRuns.title')}</Text>
              <Button size='mini' onClick={() => void load()}>
                {t('agent.agentCenter.workflowRuns.refresh')}
              </Button>
            </div>
            {workflowRuns.length === 0 ? (
              <Text type='secondary' className='text-12px'>
                {t('agent.agentCenter.workflowRuns.empty')}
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
                              : run.status === 'failed' || run.cancellation_status === 'failed'
                                ? 'red'
                                : run.cancellation_status === 'requested'
                                  ? 'orange'
                                  : 'arcoblue'
                          }
                        >
                          {run.status === 'cancelled' && run.cancellation_status === 'requested'
                            ? t('agent.agentCenter.workflowRuns.cancellationRequested')
                            : run.status === 'cancelled' && run.cancellation_status === 'failed'
                              ? t('agent.agentCenter.workflowRuns.cancellationFailed')
                              : run.status === 'cancelled'
                                ? t('common.cancel')
                                : t(`agent.agentCenter.workflowRuns.status.${run.status}`)}
                        </Tag>
                        <Tag size='small'>
                          {run.preview_mode === 'published'
                            ? t('agent.agentCenter.workflowRuns.publishedRevision', { revision: run.revision })
                            : t('agent.agentCenter.workflowRuns.draftRevision')}
                        </Tag>
                        <Text className='text-12px'>{run.id}</Text>
                      </div>
                      <Text type='secondary' className='text-12px'>
                        {new Date(run.updated_at).toLocaleString()}
                      </Text>
                    </div>
                    <div className='flex gap-4px flex-wrap mt-8px'>
                      {run.nodes.map((node) => (
                        <Tag key={node.node_id} size='small'>
                          {t(`agent.agentCenter.workflow.nodes.${node.kind}`)} ·{' '}
                          {node.status === 'cancelled'
                            ? t('common.cancel')
                            : t(`agent.agentCenter.workflowRuns.nodeStatus.${node.status}`)}
                        </Tag>
                      ))}
                    </div>
                    {run.output !== undefined ? (
                      <div className='mt-8px rounded-6px border border-[var(--color-border-2)] p-8px'>
                        <Text bold className='text-12px'>
                          {t('agent.agentCenter.workflowRuns.output')}
                        </Text>
                        <pre className='mb-0 mt-4px max-h-240px overflow-auto whitespace-pre-wrap text-12px text-t-secondary'>
                          {formatWorkflowNodeOutput(run.output)}
                        </pre>
                      </div>
                    ) : null}
                    {run.nodes.some(
                      (node) => node.output !== undefined || node.error || node.conversation_id || node.attempts?.length
                    ) ? (
                      <Collapse className='mt-8px' bordered={false}>
                        <Collapse.Item header={t('common.technical_details')} name='node-details'>
                          <div className='flex flex-col gap-8px'>
                            {run.nodes
                              .filter(
                                (node) =>
                                  node.output !== undefined ||
                                  node.error ||
                                  node.conversation_id ||
                                  node.attempts?.length
                              )
                              .map((node) => {
                                const duration = getWorkflowNodeDurationMs(node);
                                return (
                                  <div key={node.node_id} className='rounded-6px bg-[var(--color-fill-2)] p-8px'>
                                    <div className='flex items-center gap-6px'>
                                      <Text bold className='text-12px'>
                                        {t(`agent.agentCenter.workflow.nodes.${node.kind}`)}
                                      </Text>
                                      {node.kind === 'tool' ? (
                                        <Tag size='small'>
                                          {t('agent.agentCenter.workflowRuns.attempt', {
                                            attempt: node.attempt ?? 1,
                                            max: MAX_WORKFLOW_NODE_ATTEMPTS,
                                          })}
                                        </Tag>
                                      ) : null}
                                      {duration !== undefined ? (
                                        <Text type='secondary' className='text-12px'>
                                          {new Intl.NumberFormat(i18n.language, {
                                            style: 'unit',
                                            unit: 'second',
                                            unitDisplay: 'short',
                                            maximumFractionDigits: 1,
                                          }).format(duration / 1000)}
                                        </Text>
                                      ) : null}
                                      {node.conversation_id ? (
                                        <Text type='secondary' className='text-12px'>
                                          {node.conversation_id}
                                        </Text>
                                      ) : null}
                                    </div>
                                    {node.error ? (
                                      <Text type='error' className='mt-4px block text-12px'>
                                        {node.error}
                                      </Text>
                                    ) : null}
                                    {node.output !== undefined ? (
                                      <pre className='mb-0 mt-4px max-h-160px overflow-auto whitespace-pre-wrap text-12px text-t-secondary'>
                                        {formatWorkflowNodeOutput(node.output)}
                                      </pre>
                                    ) : null}
                                    {node.attempts?.length ? (
                                      <div className='mt-8px border-t border-[var(--color-border-2)] pt-8px'>
                                        <Text bold className='text-12px'>
                                          {t('agent.agentCenter.workflowRuns.attemptHistory')}
                                        </Text>
                                        <div className='mt-6px flex flex-col gap-6px'>
                                          {node.attempts.map((attempt) => (
                                            <div
                                              key={`${attempt.attempt}-${attempt.execution_id ?? 'legacy'}`}
                                              className='rounded-6px bg-[var(--color-fill-1)] p-6px'
                                            >
                                              <div className='flex items-center gap-6px flex-wrap'>
                                                <Tag size='small'>
                                                  {t('agent.agentCenter.workflowRuns.attemptNumber', {
                                                    attempt: attempt.attempt,
                                                  })}
                                                </Tag>
                                                <Tag
                                                  size='small'
                                                  color={attempt.status === 'failed' ? 'red' : undefined}
                                                >
                                                  {t(`agent.agentCenter.workflowRuns.nodeStatus.${attempt.status}`)}
                                                </Tag>
                                                {attempt.execution_id ? (
                                                  <Text type='secondary' className='text-12px'>
                                                    {attempt.execution_id}
                                                  </Text>
                                                ) : null}
                                                {attempt.conversation_id ? (
                                                  <Text type='secondary' className='text-12px'>
                                                    {attempt.conversation_id}
                                                  </Text>
                                                ) : null}
                                              </div>
                                              {attempt.error ? (
                                                <Text type='error' className='mt-4px block text-12px'>
                                                  {attempt.error}
                                                </Text>
                                              ) : null}
                                              {attempt.output !== undefined ? (
                                                <pre className='mb-0 mt-4px max-h-120px overflow-auto whitespace-pre-wrap text-12px text-t-secondary'>
                                                  {formatWorkflowNodeOutput(attempt.output)}
                                                </pre>
                                              ) : null}
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    ) : null}
                                  </div>
                                );
                              })}
                          </div>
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
                        <Text className='text-12px'>{run.next_action.message}</Text>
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
                        <Text type='error' className='text-12px'>
                          {run.nodes[run.current_node_index]?.error}
                        </Text>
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
    </AppPageShell>
  );
};

export default AgentCenterDetailPage;
