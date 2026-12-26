/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { ipcBridge } from '@/common';
import type { IConversationMcpStatus, IProvider, TChatConversation, TProviderWithModel } from '@/common/config/storage';
import type {
  AcceptanceCriterionStatus,
  PlanningIsolationLevel,
  TaskArtifactKind,
} from '@/common/types/agent/taskSession';
import { canStartAutomaticPlanning } from '@/common/types/agent/taskSession';
import { uuid } from '@/common/utils';
import addChatIcon from '@/renderer/assets/icons/add-chat.svg';
import { CronJobManager } from '@/renderer/pages/cron';
import { resolveCronJobId } from '@/renderer/pages/cron/cronUtils';
import { classifyConfigSetError, useAcpConfigOptions } from '@/renderer/hooks/agent/useAcpConfigOptions';
import { useLayoutContext } from '@/renderer/hooks/context/LayoutContext';
import { useUnifiedComposerEnabled } from '@/renderer/components/composer/composerSetting';
import { useComposerRuntimeReady } from '@/renderer/components/composer/composerRuntimeReady';
import {
  phoneDecisionForLatestApproval,
  usePhoneApprovalDecisions,
  useTaskApprovalChanged,
} from '@/renderer/hooks/system/inbox/taskApprovalStore';
import { usePresetAssistantInfo } from '@/renderer/hooks/agent/usePresetAssistantInfo';
import { iconColors } from '@/renderer/styles/colors';
import {
  Alert,
  Button,
  Dropdown,
  Input,
  Menu,
  Message,
  Modal,
  Radio,
  Space,
  Tag,
  Tooltip,
  Typography,
} from '@arco-design/web-react';
import { CheckCorrect, FileText, History, ListCheckbox } from '@icon-park/react';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import useSWR from 'swr';
import { emitter } from '../../../utils/emitter';
import AcpChat from '../platforms/acp/AcpChat';
import ChatLayout from './ChatLayout';
import { useHeaderMenuItem, useInHeaderMenu } from './ChatLayout/HeaderMenu';
import ProjectCrumb from './ProjectCrumb';
import ChatSlider from './ChatSlider.tsx';
import ConversationTrajectoryButton from './Trajectory';
import ConversationToolsButton from './ToolSurface/ConversationToolsButton';
import AcpModelSelector from '@/renderer/components/agent/AcpModelSelector';
import AcpRuntimeRestartButton from '@/renderer/components/agent/AcpRuntimeRestartButton';
import { getConversationOrNull } from '@/renderer/pages/conversation/utils/conversationCache';
import { getConversationCreateErrorMessage } from '@/renderer/pages/conversation/utils/conversationCreateError';
import GoogleModelSelector from '../platforms/gemini/GoogleModelSelector';
import AionrsChat from '../platforms/aionrs/AionrsChat';
import AionrsModelSelector from '../platforms/aionrs/AionrsModelSelector';
import { useAionrsModelSelection } from '../platforms/aionrs/useAionrsModelSelection';
import { useConversationRuntimeView } from '../runtime/useConversationRuntimeView';
import { isLegacyReadOnlyConversationType } from '../utils/conversationRuntime';
import { resolveConversationBackend } from '../utils/conversationAssistantIdentity';
import LegacyReadOnlyConversation from '../platforms/legacy/LegacyReadOnlyConversation';
import SingleChatEmptyState from './SingleChatEmptyState';
import TaskReviewPanel from './taskReview/TaskReviewPanel';
import ConversationTaskPill from './ConversationTaskPill';
import ConversationWorkflowRunPill from './ConversationWorkflowRunPill';
import NewTaskDialog from '@/renderer/pages/tasks/NewTaskDialog';
import { remoteRunOwnsApproval } from '@/renderer/pages/tasks/remoteApprovalModel';
import { useRemoteApprovalRequests } from '@/renderer/pages/tasks/useRemoteApprovalRequests';
import { useActiveLease } from '../hooks/useActiveLease';
import WorktreeStatusBadge from '../fanout/WorktreeStatusBadge';
import { usePublishConversationTerminalCwd } from '@/renderer/components/worktree-terminal/usePublishConversationTerminalCwd';
// import SkillRuleGenerator from './components/SkillRuleGenerator'; // Temporarily hidden

const configErrorMessageKey = (error: unknown) => {
  const errorKind = classifyConfigSetError(error);
  if (errorKind === 'command_ack') return 'agent.config.commandAck';
  if (errorKind === 'confirmation_timeout') return 'agent.config.timeout';
  if (errorKind === 'config_update_in_progress') return 'agent.config.busy';
  if (errorKind === 'config_persistence_failed') return 'agent.config.persistenceFailed';
  return 'agent.config.failed';
};

const TaskSessionControl: React.FC<{ conversation: TChatConversation }> = ({ conversation }) => {
  const { t } = useTranslation();
  const [saving, setSaving] = useState(false);
  const [contractVisible, setContractVisible] = useState(false);
  const [reviewVisible, setReviewVisible] = useState(false);
  const [makeTaskOpen, setMakeTaskOpen] = useState(false);
  const [artifactKind, setArtifactKind] = useState<TaskArtifactKind>('plan');
  const [artifactContent, setArtifactContent] = useState('');
  const [criteriaText, setCriteriaText] = useState('');
  const { data, mutate } = useSWR(['taskSession', conversation.id], () =>
    ipcBridge.taskSession.list.invoke({ conversation_id: conversation.id })
  );
  const taskSession = data?.[0];
  const mode = taskSession?.mode;
  const { data: planningIsolation, mutate: mutatePlanningIsolation } = useSWR(
    taskSession && mode === 'plan' ? ['taskPlanningIsolation', taskSession.id] : null,
    () => ipcBridge.taskSession.planningIsolation.invoke({ id: taskSession!.id })
  );
  const { data: contractData, mutate: mutateContract } = useSWR(
    taskSession && mode !== 'agent' ? ['taskContract', taskSession.id] : null,
    async () => {
      const [artifacts, approvals, criteria] = await Promise.all([
        ipcBridge.taskSession.artifact.list.invoke({ id: taskSession!.id }),
        ipcBridge.taskSession.approval.list.invoke({ id: taskSession!.id }),
        ipcBridge.taskSession.acceptanceCriterion.list.invoke({ id: taskSession!.id }),
      ]);
      return { artifacts, approvals, criteria };
    }
  );
  const pendingApproval = contractData?.approvals.find((approval) => approval.status === 'pending');
  const pendingArtifact = contractData?.artifacts.find((artifact) => artifact.id === pendingApproval?.artifact_id);
  const approvedPlanApproval = contractData?.approvals.find(
    (approval) => approval.approval_type === 'plan' && approval.status === 'approved' && !approval.run_id
  );
  const approvedPlan = contractData?.artifacts.find(
    (artifact) => artifact.id === approvedPlanApproval?.artifact_id && artifact.status === 'approved'
  );
  const currentGoalArtifact = contractData?.artifacts.find(
    (artifact) => artifact.kind === 'goal' && artifact.status !== 'superseded'
  );

  const refreshContract = async () => {
    await Promise.all([mutate(), mutateContract(), mutatePlanningIsolation()]);
  };

  // E9-3: a decision made on a paired phone (or elsewhere) refreshes the card
  // in place. Since C9 a remote approval also starts the run.
  useTaskApprovalChanged(taskSession?.id, () => {
    void refreshContract();
  });
  usePhoneApprovalDecisions();
  const phoneDecision = phoneDecisionForLatestApproval(contractData?.approvals);
  const phoneDecisionLabel = phoneDecision
    ? t(
        phoneDecision.via === 'im'
          ? phoneDecision.status === 'approved'
            ? 'conversation.taskSession.contract.imApproved'
            : 'conversation.taskSession.contract.imRejected'
          : phoneDecision.status === 'approved'
            ? 'conversation.taskSession.contract.phoneApproved'
            : 'conversation.taskSession.contract.phoneRejected'
      )
    : null;
  // 3.0 U9: a plan approved on a phone or in IM runs at once (Core C9). Offer
  // a manual Execute only if that remote run could not start.
  const { requests: remoteRequests } = useRemoteApprovalRequests(taskSession?.id);
  const remoteRunPending = remoteRunOwnsApproval(remoteRequests, approvedPlanApproval?.id);
  const phoneApprovedAwaitingExecute =
    phoneDecision?.status === 'approved' && phoneDecision.approval_id === approvedPlanApproval?.id;

  const planningIsolationKey = {
    guaranteed: 'conversation.taskSession.planning.guaranteed',
    best_effort: 'conversation.taskSession.planning.bestEffort',
    unsupported: 'conversation.taskSession.planning.unsupported',
  } as const satisfies Record<PlanningIsolationLevel, string>;

  const handleContractAction = async (action: () => Promise<unknown>) => {
    if (saving) return;
    setSaving(true);
    try {
      await action();
      await refreshContract();
      Message.success(t('conversation.taskSession.contract.success'));
    } catch (error) {
      console.error('[TaskSession] Contract action failed:', error);
      Message.error(t('conversation.taskSession.contract.error'));
    } finally {
      setSaving(false);
    }
  };

  const submitArtifact = () =>
    handleContractAction(async () => {
      if (!taskSession) return;
      const acceptanceCriteria = criteriaText
        .split('\n')
        .map((criterion) => criterion.trim())
        .filter(Boolean);
      await ipcBridge.taskSession.artifact.submit.invoke({
        id: taskSession.id,
        artifact: {
          kind: artifactKind,
          content: artifactContent,
          acceptance_criteria: artifactKind === 'goal' ? acceptanceCriteria : [],
        },
      });
      setArtifactContent('');
      setCriteriaText('');
    });

  const startAutomaticPlanning = () =>
    handleContractAction(async () => {
      if (!taskSession || !canStartAutomaticPlanning(planningIsolation)) return;
      await ipcBridge.taskSession.automaticPlan.invoke({
        id: taskSession.id,
        input: { prompt: artifactContent },
      });
      setArtifactContent('');
    });

  const decideApproval = (decision: 'approve' | 'reject') =>
    handleContractAction(async () => {
      if (!taskSession || !pendingApproval) return;
      await ipcBridge.taskSession.approval.decide.invoke({
        id: taskSession.id,
        approval_id: pendingApproval.id,
        decision,
        artifact_id: pendingApproval.artifact_id,
        artifact_hash: pendingApproval.artifact_hash,
      });
    });

  const executePlan = () =>
    handleContractAction(async () => {
      if (!taskSession || !approvedPlanApproval || !approvedPlan) return;
      await ipcBridge.taskSession.execute.invoke({
        id: taskSession.id,
        approval_id: approvedPlanApproval.id,
        artifact_id: approvedPlan.id,
        artifact_hash: approvedPlan.content_hash,
      });
    });

  const verifyCriterion = (criterionId: string, status: AcceptanceCriterionStatus) =>
    handleContractAction(async () => {
      if (!taskSession) return;
      await ipcBridge.taskSession.acceptanceCriterion.verify.invoke({
        id: taskSession.id,
        criterion_id: criterionId,
        status,
        evidence: [{ kind: 'user_confirmation', summary: t('conversation.taskSession.contract.userEvidence') }],
      });
    });

  const inHeaderMenu = useInHeaderMenu();
  useHeaderMenuItem(
    inHeaderMenu && taskSession
      ? {
          key: 'task-review',
          order: 10,
          label: t('conversation.taskSession.review.open'),
          icon: <CheckCorrect theme='outline' size='14' fill='currentColor' />,
          testId: 'task-review-open',
          onSelect: () => setReviewVisible(true),
        }
      : null
  );
  useHeaderMenuItem(
    inHeaderMenu && taskSession && mode !== 'agent'
      ? {
          key: 'task-contract',
          order: 20,
          label: t('conversation.taskSession.contract.open'),
          icon: <FileText theme='outline' size='14' fill='currentColor' />,
          testId: 'task-session-contract-open',
          onSelect: () => setContractVisible(true),
        }
      : null
  );

  return (
    <div className='flex items-center gap-6px min-w-0 overflow-hidden' data-testid='task-session-control'>
      {/* 3.0 U5: no Execute/Plan/Goal switch any more. A conversation either
          runs for a task (pill → task detail) or can be turned into one. */}
      {taskSession ? (
        <ConversationTaskPill task={taskSession} />
      ) : (
        <Button
          size='mini'
          type='outline'
          data-testid='conversation-make-task'
          icon={<ListCheckbox theme='outline' size='12' />}
          onClick={() => setMakeTaskOpen(true)}
        >
          {t('conversation.taskBoard.newTask.fromMessage')}
        </Button>
      )}
      {makeTaskOpen ? (
        <NewTaskDialog
          visible={makeTaskOpen}
          prefill={{ title: conversation.name, projectId: conversation.project_id ?? undefined }}
          onClose={() => setMakeTaskOpen(false)}
          onCreated={() => void mutate()}
        />
      ) : null}
      {mode === 'plan' && planningIsolation ? (
        <Tag size='small' bordered>
          {t(planningIsolationKey[planningIsolation.level])}
        </Tag>
      ) : null}
      {phoneDecisionLabel ? (
        <Tag
          size='small'
          color={phoneDecision?.status === 'approved' ? 'green' : 'red'}
          data-testid='task-session-phone-decision'
        >
          {phoneDecisionLabel}
        </Tag>
      ) : null}
      {taskSession && mode !== 'agent' && !inHeaderMenu ? (
        <Button
          size='mini'
          type='outline'
          data-testid='task-session-contract-open'
          onClick={() => setContractVisible(true)}
        >
          {t('conversation.taskSession.contract.open')}
        </Button>
      ) : null}
      {taskSession && !inHeaderMenu ? (
        <Button size='mini' type='outline' data-testid='task-review-open' onClick={() => setReviewVisible(true)}>
          {t('conversation.taskSession.review.open')}
        </Button>
      ) : null}
      {taskSession ? (
        <TaskReviewPanel
          visible={reviewVisible}
          taskId={taskSession.id}
          conversationId={conversation.id}
          onCancel={() => setReviewVisible(false)}
        />
      ) : null}
      <Modal
        visible={contractVisible}
        title={t('conversation.taskSession.contract.title')}
        footer={null}
        unmountOnExit
        onCancel={() => setContractVisible(false)}
      >
        <Space direction='vertical' className='w-full'>
          {phoneDecisionLabel ? (
            <Alert
              type={phoneDecision?.status === 'approved' ? 'success' : 'warning'}
              data-testid='task-session-phone-decision-notice'
              content={
                phoneApprovedAwaitingExecute && remoteRunPending
                  ? `${phoneDecisionLabel} · ${t('conversation.taskSession.contract.phoneApprovedExecuteHint')}`
                  : phoneDecisionLabel
              }
            />
          ) : null}
          <Radio.Group
            type='button'
            value={artifactKind}
            onChange={(value) => setArtifactKind(value as TaskArtifactKind)}
          >
            <Radio value='plan'>{t('conversation.taskSession.mode.plan')}</Radio>
            {mode === 'goal' ? <Radio value='goal'>{t('conversation.taskSession.mode.goal')}</Radio> : null}
          </Radio.Group>
          <Input.TextArea
            value={artifactContent}
            autoSize={{ minRows: 5, maxRows: 12 }}
            placeholder={t('conversation.taskSession.contract.contentPlaceholder')}
            onChange={setArtifactContent}
          />
          {mode === 'plan' && planningIsolation ? (
            canStartAutomaticPlanning(planningIsolation) ? (
              <Button
                type='primary'
                loading={saving}
                disabled={!artifactContent.trim()}
                data-testid='task-session-automatic-plan-start'
                onClick={() => void startAutomaticPlanning()}
              >
                {t('conversation.taskSession.planning.start')}
              </Button>
            ) : (
              <Typography.Text type='secondary' data-testid='task-session-automatic-plan-unavailable'>
                {t('conversation.taskSession.planning.automaticUnavailable')}
              </Typography.Text>
            )
          ) : null}
          {artifactKind === 'goal' ? (
            <Input.TextArea
              value={criteriaText}
              autoSize={{ minRows: 3, maxRows: 8 }}
              placeholder={t('conversation.taskSession.contract.criteriaPlaceholder')}
              onChange={setCriteriaText}
            />
          ) : null}
          <Button
            type={mode === 'plan' && canStartAutomaticPlanning(planningIsolation) ? 'outline' : 'primary'}
            loading={saving}
            disabled={!artifactContent.trim()}
            onClick={() => void submitArtifact()}
          >
            {t('conversation.taskSession.contract.submit')}
          </Button>
          {pendingApproval ? (
            <div className='rounded border border-color-border-2 p-12px'>
              {pendingArtifact ? (
                <Space direction='vertical'>
                  <Tag>{t('conversation.taskSession.contract.version', { version: pendingArtifact.version })}</Tag>
                  <Typography.Text type='secondary'>
                    {new Date(pendingArtifact.created_at).toLocaleString()}
                  </Typography.Text>
                  <Typography.Paragraph>{pendingArtifact.content}</Typography.Paragraph>
                </Space>
              ) : null}
              <Space>
                <Button type='primary' loading={saving} onClick={() => void decideApproval('approve')}>
                  {t('conversation.taskSession.contract.approve')}
                </Button>
                <Button status='danger' loading={saving} onClick={() => void decideApproval('reject')}>
                  {t('conversation.taskSession.contract.reject')}
                </Button>
              </Space>
            </div>
          ) : null}
          {approvedPlan && approvedPlanApproval ? (
            <div className='rounded border border-color-border-2 p-12px'>
              <Tag>{t('conversation.taskSession.contract.version', { version: approvedPlan.version })}</Tag>
              <Typography.Text type='secondary' className='ml-8px'>
                {new Date(approvedPlan.created_at).toLocaleString()}
              </Typography.Text>
              <Typography.Paragraph className='mt-8px'>{approvedPlan.content}</Typography.Paragraph>
              {remoteRunPending ? (
                <Typography.Text type='secondary' className='block' data-testid='task-session-remote-run-pending'>
                  {t('conversation.taskSession.contract.phoneApprovedExecuteHint')}
                </Typography.Text>
              ) : (
                <Button type='primary' loading={saving} onClick={() => void executePlan()}>
                  {t('conversation.taskSession.contract.execute')}
                </Button>
              )}
            </div>
          ) : null}
          {contractData?.criteria
            .filter((criterion) => criterion.goal_artifact_id === currentGoalArtifact?.id)
            .map((criterion) => (
              <div key={criterion.id} className='rounded border border-color-border-2 p-12px'>
                <Typography.Paragraph>{criterion.description}</Typography.Paragraph>
                <Space>
                  <Button size='mini' onClick={() => void verifyCriterion(criterion.id, 'passed')}>
                    {t('conversation.taskSession.contract.pass')}
                  </Button>
                  <Button size='mini' status='danger' onClick={() => void verifyCriterion(criterion.id, 'failed')}>
                    {t('conversation.taskSession.contract.fail')}
                  </Button>
                  <Button size='mini' onClick={() => void verifyCriterion(criterion.id, 'needs_verification')}>
                    {t('conversation.taskSession.contract.review')}
                  </Button>
                </Space>
              </div>
            ))}
        </Space>
      </Modal>
    </div>
  );
};

const _AssociatedConversation: React.FC<{ conversation_id: string }> = ({ conversation_id }) => {
  const { data } = useSWR(['getAssociateConversation', conversation_id], () =>
    ipcBridge.conversation.getAssociateConversation.invoke({ conversation_id })
  );
  const navigate = useNavigate();
  const list = useMemo(() => {
    if (!data?.length) return [];
    return data.filter((conversation) => conversation.id !== conversation_id);
  }, [data]);
  if (!list.length) return null;
  return (
    <Dropdown
      droplist={
        <Menu
          onClickMenuItem={(key) => {
            Promise.resolve(navigate(`/conversation/${key}`)).catch((error) => {
              console.error('Navigation failed:', error);
            });
          }}
        >
          {list.map((conversation) => {
            return (
              <Menu.Item key={conversation.id}>
                <Typography.Ellipsis className={'max-w-300px'}>{conversation.name}</Typography.Ellipsis>
              </Menu.Item>
            );
          })}
        </Menu>
      }
      trigger={['click']}
    >
      <Button
        size='mini'
        icon={
          <History
            theme='filled'
            size='14'
            fill={iconColors.primary}
            strokeWidth={2}
            strokeLinejoin='miter'
            strokeLinecap='square'
          />
        }
      ></Button>
    </Dropdown>
  );
};

const _AddNewConversation: React.FC<{ conversation: TChatConversation }> = ({ conversation }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const isCreatingRef = useRef(false);
  if (!conversation.extra?.workspace) return null;
  return (
    <Tooltip content={t('conversation.workspace.createNewConversation')}>
      <Button
        size='mini'
        aria-label={t('conversation.workspace.createNewConversation')}
        icon={<img src={addChatIcon} alt='' className='w-14px h-14px block m-auto' />}
        onClick={async () => {
          if (isCreatingRef.current) return;
          isCreatingRef.current = true;
          try {
            const id = uuid();
            // Fetch latest conversation from DB to ensure session_mode is current
            const latest = await getConversationOrNull(conversation.id);
            const source = latest || conversation;
            await ipcBridge.conversation.createWithConversation.invoke({
              conversation: {
                ...source,
                id,
                created_at: Date.now(),
                modified_at: Date.now(),
                // Clear ACP session fields to prevent new conversation from inheriting old session context
                extra:
                  // Antigravity stores its resume anchor in the same fields, so
                  // it must be cleared too — otherwise the clone resumes the
                  // source conversation's agy session instead of starting clean.
                  source.type === 'acp' || source.type === 'antigravity'
                    ? { ...source.extra, acp_session_id: undefined, acp_session_updated_at: undefined }
                    : source.extra,
              } as TChatConversation,
            });
            void navigate(`/conversation/${id}`);
            emitter.emit('chat.history.refresh');
          } catch (error) {
            console.error('Failed to create conversation:', error);
            Message.error(getConversationCreateErrorMessage(error, t));
          } finally {
            isCreatingRef.current = false;
          }
        }}
      />
    </Tooltip>
  );
};

type AionrsConversation = Extract<TChatConversation, { type: 'aionrs' }>;

const AionrsConversationPanel: React.FC<{ conversation: AionrsConversation; sliderTitle: React.ReactNode }> = ({
  conversation,
  sliderTitle,
}) => {
  const runtimeView = useConversationRuntimeView(conversation.id);
  const onSelectModel = useCallback(
    async (_provider: IProvider, modelName: string) => {
      const selected = { ..._provider, use_model: modelName } as TProviderWithModel;
      // Kill running agent on model switch — will be rebuilt with new model on next message
      if (runtimeView.activeTurnId) {
        const result = await ipcBridge.conversation.stop.invoke({
          conversation_id: conversation.id,
          turn_id: runtimeView.activeTurnId,
        });
        runtimeView.markStopAcknowledged(runtimeView.activeTurnId, result.runtime);
      }
      const ok = await ipcBridge.conversation.update.invoke({ id: conversation.id, updates: { model: selected } });
      return Boolean(ok);
    },
    [conversation.id, runtimeView]
  );

  const modelSelection = useAionrsModelSelection({
    initialModel: conversation.model,
    onSelectModel,
  });
  // Project conversations get the Layout-level Explorer column (stage3 FULL);
  // ChatLayout's own right sider is only for no-project (legacy tree), so it does
  // not double up or reserve an empty column.
  const workspaceEnabled = Boolean(conversation.extra?.workspace) && !conversation.project_id;
  const cronJobId = resolveCronJobId(conversation.extra);
  const { info: presetAssistantInfo } = usePresetAssistantInfo(conversation);
  const aionrsAssistantId = presetAssistantInfo?.assistantId;
  const layout = useLayoutContext();
  // Mobile: model selection moved into the sendbox `+` action sheet to free up
  // header space; the dropdown stays available on desktop and tablets ≥768px.
  const isMobile = Boolean(layout?.isMobile);
  // 3.0 V5 preview: the Composer's 「模型 · 档位 · 权限」 replaces the header selector.
  const [unifiedComposer] = useUnifiedComposerEnabled();
  const headerModelSelector = !isMobile && !unifiedComposer;
  const { t } = useTranslation();
  const runtimeConfig = useAcpConfigOptions({
    conversation_id: conversation.id,
    enabled: headerModelSelector,
  });
  const handleThoughtLevelSetOption = useCallback(
    async (optionId: string, value: string) => {
      try {
        const result = await runtimeConfig.setConfigOption(optionId, value);
        Message.success(t('agent.thoughtLevel.switchSuccess'));
        return result;
      } catch (error) {
        Message.error(t(configErrorMessageKey(error)));
        throw error;
      }
    },
    [runtimeConfig, t]
  );

  const chatLayoutProps = {
    title: conversation.name,
    siderTitle: sliderTitle,
    sider: <ChatSlider conversation={conversation} />,
    breadcrumb: conversation.project_id ? <ProjectCrumb projectId={conversation.project_id} /> : undefined,
    titleAccessory: <WorktreeStatusBadge conversationId={conversation.id} extra={conversation.extra} />,
    headerExtra: (
      <div className='flex items-center gap-8px min-w-0'>
        <TaskSessionControl conversation={conversation} />
        <ConversationWorkflowRunPill conversationId={conversation.id} extra={conversation.extra} />
        <ConversationTrajectoryButton conversationId={conversation.id} />
        <ConversationToolsButton conversationId={conversation.id} />
        <CronJobManager conversation_id={conversation.id} cron_job_id={cronJobId} />
        {headerModelSelector && (
          <AionrsModelSelector
            selection={modelSelection}
            thoughtLevel={runtimeConfig.thoughtLevel}
            setStatus={runtimeConfig.setStatus}
            onSetThoughtLevel={handleThoughtLevelSetOption}
          />
        )}
      </div>
    ),
    workspaceEnabled,
    // For project conversations the preview panel is hoisted to the Layout-level
    // project host (structurally persistent across same-project conversation
    // switches — no remount). ChatLayout then renders chat only.
    previewHosted: Boolean(conversation.project_id),
    workspacePath: conversation.extra?.workspace,
    // Key the workspace-panel collapse preference per-project (falls back to
    // conversation_id inside ChatLayout when there is no project) so the panel's
    // open/closed state restores when switching conversations within a project.
    workspacePreferenceKey: conversation.project_id,
    isTemporaryWorkspace: (conversation.extra as { is_temporary_workspace?: boolean } | undefined)
      ?.is_temporary_workspace,
    backend: 'aionrs' as const,
    presetAssistant: presetAssistantInfo ? { ...presetAssistantInfo, id: aionrsAssistantId } : undefined,
  };

  const emptySlot = (
    <SingleChatEmptyState
      conversation_id={conversation.id}
      assistant_name={presetAssistantInfo?.name}
      assistant_backend={presetAssistantInfo?.backend}
    />
  );

  return (
    <ChatLayout {...chatLayoutProps} conversation_id={conversation.id}>
      <AionrsChat
        conversation_id={conversation.id}
        workspace={conversation.extra.workspace}
        emptySlot={emptySlot}
        modelSelection={modelSelection}
        session_mode={conversation.extra?.session_mode}
        cron_job_id={cronJobId}
        loadedSkills={(conversation.extra as { skills?: string[] } | undefined)?.skills}
        loadedMcpServers={(conversation.extra as { mcp_servers?: string[] } | undefined)?.mcp_servers}
        loadedMcpStatuses={
          (conversation.extra as { mcp_statuses?: IConversationMcpStatus[] } | undefined)?.mcp_statuses
        }
        agent_name={presetAssistantInfo?.name}
        assistantId={aionrsAssistantId}
        forkCapability={conversation.fork_capability}
        releaseLock={conversation.release_lock}
      />
    </ChatLayout>
  );
};

const ChatConversation: React.FC<{
  conversation?: TChatConversation;
  hideSendBox?: boolean;
}> = ({ conversation, hideSendBox }) => {
  const [runtimeReadyConversationId, setRuntimeReadyConversationId] = useState<string | null>(null);
  const { t } = useTranslation();
  // Stable identity: the selector reports readiness from an effect keyed on this
  // callback, so an inline arrow would re-run it on every render.
  const handleRuntimeReadyChange = useCallback(
    (ready: boolean) => setRuntimeReadyConversationId(ready ? (conversation?.id ?? null) : null),
    [conversation?.id]
  );
  useActiveLease({ type: 'conversation', id: conversation?.id });
  usePublishConversationTerminalCwd(conversation?.id, conversation?.extra);
  const workspaceEnabled = Boolean(conversation?.extra?.workspace) && !conversation?.project_id;
  const cronJobId = resolveCronJobId(conversation?.extra);
  const layout = useLayoutContext();
  const isMobile = Boolean(layout?.isMobile);
  const [unifiedComposer] = useUnifiedComposerEnabled();
  const composerRuntimeReady = useComposerRuntimeReady(conversation?.id);

  const isAionrsConversation = conversation?.type === 'aionrs';
  const isLegacyReadOnlyConversation = isLegacyReadOnlyConversationType(conversation?.type);
  const resolvedHideSendBox = hideSendBox || isLegacyReadOnlyConversationType(conversation?.type);

  // 使用统一的 Hook 获取预设助手信息（ACP/Codex 会话）
  // Use unified hook for preset assistant info (ACP/Codex conversations)
  const acpConversation = isAionrsConversation ? undefined : conversation;
  const { info: presetAssistantInfo, isLoading: isLoadingPreset } = usePresetAssistantInfo(acpConversation);
  const acpAssistantId = presetAssistantInfo?.assistantId;
  const resolvedConversationBackend = resolveConversationBackend(conversation, presetAssistantInfo?.backend);

  const conversationAgentName = (conversation?.extra as { agent_name?: string } | undefined)?.agent_name;
  const assistantDisplayName = presetAssistantInfo?.name || conversationAgentName;

  const conversationNode = useMemo(() => {
    if (!conversation || isAionrsConversation) return null;
    // Greeting shown while the conversation has no messages yet (freshly created
    // or cloned window). Each *Chat forwards it to MessageList's empty slot.
    const emptySlot = (
      <SingleChatEmptyState
        conversation_id={conversation.id}
        assistant_name={assistantDisplayName}
        assistant_backend={resolvedConversationBackend}
      />
    );
    if (isLegacyReadOnlyConversation) {
      return <LegacyReadOnlyConversation key={conversation.id} conversation={conversation} emptySlot={emptySlot} />;
    }
    switch (conversation.type) {
      case 'acp':
      // Antigravity reports its own conversation type but renders through the
      // ACP chat surface: same extra payload, same event stream, same send box.
      // Without this case it falls to `default: null` — the chat area renders
      // empty, no send box mounts, and the queued initial message in
      // `acp_initial_message_<id>` is never delivered, so the turn never starts.
      case 'antigravity':
        return (
          <AcpChat
            key={conversation.id}
            conversation_id={conversation.id}
            workspace={conversation.extra?.workspace}
            backend={resolvedConversationBackend || 'claude'}
            session_mode={conversation.extra?.session_mode}
            agent_name={assistantDisplayName}
            cron_job_id={cronJobId}
            hideSendBox={resolvedHideSendBox}
            emptySlot={emptySlot}
            loadedSkills={(conversation.extra as { skills?: string[] } | undefined)?.skills}
            loadedMcpServers={(conversation.extra as { mcp_servers?: string[] } | undefined)?.mcp_servers}
            loadedMcpStatuses={
              (conversation.extra as { mcp_statuses?: IConversationMcpStatus[] } | undefined)?.mcp_statuses
            }
            assistantId={acpAssistantId}
            forkCapability={conversation.fork_capability}
            promptCapability={conversation.prompt_capability}
            releaseLock={conversation.release_lock}
          ></AcpChat>
        );
      default:
        return null;
    }
  }, [
    conversation,
    isAionrsConversation,
    isLegacyReadOnlyConversation,
    resolvedConversationBackend,
    assistantDisplayName,
    cronJobId,
    resolvedHideSendBox,
    acpAssistantId,
  ]);

  const sliderTitle = useMemo(() => {
    return (
      <div className='flex items-center justify-between'>
        <span className='text-16px font-bold text-t-primary'>{t('conversation.workspace.title')}</span>
      </div>
    );
  }, [t]);

  // For ACP/Codex conversations, use AcpModelSelector that can show/switch models.
  // For other conversations, show disabled model selector.
  // Mobile: model selection moves into the sendbox `+` action sheet, so the
  // header selector is suppressed to free up vertical space.
  const modelSelector = useMemo(() => {
    if (!conversation || isAionrsConversation) return undefined;
    if (isMobile) return undefined;
    if (isLegacyReadOnlyConversation) return undefined;
    // Antigravity included: the backend discovers agy's model list and writes it
    // into the same catalog the ACP picker reads, so it must not fall through to
    // the disabled selector below.
    if (conversation.type === 'acp' || conversation.type === 'antigravity') {
      if (unifiedComposer && !resolvedHideSendBox) return undefined;
      const extra = conversation.extra as { current_model_id?: string };
      return (
        <AcpModelSelector
          conversation_id={conversation.id}
          backend={resolvedConversationBackend}
          initialModelId={extra.current_model_id}
          onRuntimeReadyChange={handleRuntimeReadyChange}
          waitForWarmup
        />
      );
    }
    return <GoogleModelSelector disabled={true} />;
  }, [
    conversation,
    isAionrsConversation,
    isMobile,
    isLegacyReadOnlyConversation,
    resolvedConversationBackend,
    resolvedHideSendBox,
    unifiedComposer,
  ]);

  if (conversation && conversation.type === 'aionrs') {
    return <AionrsConversationPanel key={conversation.id} conversation={conversation} sliderTitle={sliderTitle} />;
  }

  // 如果有预设助手信息，使用预设助手的 logo 和名称；加载中时不进入 fallback；否则使用 backend 的 logo
  // If preset assistant info exists, use preset logo/name; while loading, avoid fallback; otherwise use backend logo
  const chatLayoutProps = presetAssistantInfo
    ? {
        presetAssistant: { ...presetAssistantInfo, id: acpAssistantId },
      }
    : isLoadingPreset
      ? {} // Still loading custom agents — avoid showing backend logo prematurely
      : {
          backend: resolvedConversationBackend,
          agent_name: conversationAgentName,
        };

  const headerExtraNode = (
    <div className='flex items-center gap-8px min-w-0'>
      {conversation && (
        <>
          <TaskSessionControl conversation={conversation} />
          <ConversationWorkflowRunPill conversationId={conversation.id} extra={conversation.extra} />
          <ConversationTrajectoryButton conversationId={conversation.id} />
          <ConversationToolsButton conversationId={conversation.id} />
          <CronJobManager conversation_id={conversation.id} cron_job_id={cronJobId} />
        </>
      )}
      {modelSelector && <div className='min-w-0'>{modelSelector}</div>}
      {conversation && conversation.type === 'acp' && !isLegacyReadOnlyConversation && (
        <AcpRuntimeRestartButton
          conversation_id={conversation.id}
          availability={
            (
              unifiedComposer && !resolvedHideSendBox
                ? composerRuntimeReady
                : runtimeReadyConversationId === conversation.id
            )
              ? 'ready'
              : 'initializing'
          }
        />
      )}
    </div>
  );

  return (
    <ChatLayout
      title={conversation?.name}
      {...chatLayoutProps}
      headerExtra={headerExtraNode}
      breadcrumb={conversation?.project_id ? <ProjectCrumb projectId={conversation.project_id} /> : undefined}
      titleAccessory={
        conversation ? <WorktreeStatusBadge conversationId={conversation.id} extra={conversation.extra} /> : undefined
      }
      siderTitle={sliderTitle}
      sider={<ChatSlider conversation={conversation} />}
      workspaceEnabled={workspaceEnabled}
      previewHosted={Boolean(conversation?.project_id)}
      workspacePath={conversation?.extra?.workspace}
      workspacePreferenceKey={conversation?.project_id}
      isTemporaryWorkspace={
        (conversation?.extra as { is_temporary_workspace?: boolean } | undefined)?.is_temporary_workspace
      }
      conversation_id={conversation?.id}
    >
      {conversationNode}
    </ChatLayout>
  );
};

export default ChatConversation;
