/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * IPC Bridge → HTTP/WS adapter.
 *
 * This file replaces the original IPC bridge calls with HTTP REST and WebSocket
 * calls routed to aioncore. Electron-native operations (window controls,
 * native dialogs, auto-update, devtools, zoom, CDP, deep links) remain as IPC.
 */

import type {
  SkillGovernance,
  SkillRestoreResult,
  SkillReviewDecision,
  SkillSourceDetail,
  SkillSourceImportRequest,
  SkillSourceSyncResult,
  SkillVersionDiff,
  TeamSkillLibrary,
} from '@/common/types/skills/skillSources';
import type { EncryptionRootStatus } from '@/common/types/encryptionRoot';
import type { IConfirmation } from '@/common/chat/chatLib';
import type { AcpSlashCommandApiItem } from '@/common/chat/slash/types';
import { bridge } from '@/common/platform/bridge';
import {
  buildJournalTranscriptPath,
  buildTrajectoryPath,
  normalizeJournalTranscript,
  type ConversationHostPolicy,
  type JournalApprovalPolicy,
  type JournalTranscript,
  type JournalTranscriptVisibility,
  type ConversationTrajectoryChangedEvent,
  type RawTrajectoryProjection,
  type TrajectoryPageParams,
  type TrajectoryProjection,
  type TrajectoryRecord,
} from '@/common/types/journalTranscript';
import { buildListTasksPath } from './teamTaskPath';
import type {
  IDevice,
  IDevicePairingOffer,
  IDevicePairingView,
  ISetDevicePushInput,
  ITaskApprovalChangedEvent,
} from '../types/device';
import type {
  CreateLocalKbSourceRequest,
  LocalKbSearchHit,
  LocalKbSearchRequest,
  LocalKbSettings,
  LocalKbSource,
  UpdateLocalKbSettingsRequest,
} from '../types/localKb';
import type {
  IAgentPermissions,
  IAuditChainVerification,
  IAuditEventPage,
  IAuditQuery,
  IGovernanceMe,
  IGovernancePolicies,
  IGovernanceRoles,
  ISetAgentPermissionInput,
} from '../types/governance';
import type { OpenDialogOptions } from 'electron';
import type {
  ICssTheme,
  IMcpServer,
  IProvider,
  ISessionMcpServer,
  TChatConversation,
  TConversationRuntimeSummary,
  TProviderWithModel,
} from '../config/storage';
import type {
  Assistant,
  AssistantDetail,
  CreateAssistantRequest,
  ImportAssistantsRequest,
  ImportAssistantsResult,
  SetAssistantStateRequest,
  UpdateAssistantRequest,
} from '../types/agent/assistantTypes';
import type {
  AgentCenterRevision,
  AgentCenterRunPlan,
  AgentWorkflowRun,
  AdvanceAgentWorkflowRunRequest,
  CreateAgentCenterRequest,
  PublishAgentCenterRequest,
  StartAgentWorkflowRunRequest,
  UpdateAgentCenterRequest,
} from '../types/agent/agentCenterTypes';
import type {
  AcceptanceCriterion,
  AcceptanceCriterionStatus,
  AcceptanceEvidence,
  CreateTaskSessionInput,
  PlanningIsolation,
  StartAutomaticPlanningInput,
  SubmitTaskArtifactInput,
  SubmitTaskArtifactResponse,
  TaskApproval,
  TaskArtifact,
  TaskRun,
  TaskSession,
  TaskReview,
  TaskEvidence,
  TaskReviewFileCheck,
  TaskReviewFilePreview,
  TaskRunReplayPage,
  TaskRetryPolicyInput,
  UpdateTaskSessionInput,
  CreateReviewThreadInput,
  ListReviewThreadsInput,
  ReviewBatch,
  ReviewThread,
  SendReviewBatchInput,
  SendReviewBatchResult,
  UpdateReviewThreadInput,
  CreatePullRequestInput,
  CreatePullRequestResult,
  ScmDelivery,
  ScmHostStatus,
  ImportGithubIssuesInput,
  ImportGithubIssuesResult,
  TaskBoardItem,
  TaskBoardQuery,
  TaskBoardResponse,
  TaskBoardReviewInput,
  TaskBoardReviewResult,
  TaskComment,
  TaskCommentEvent,
  TaskBoardUpdatedEvent,
  UpdateTaskBoardInput,
  StartTaskInput,
  DeliverTaskInput,
  IssueCommentDraft,
  StartTaskResult,
} from '../types/agent/taskSession';
import type {
  CopyOnlyReplyDraft,
  CopyOnlyReplyDraftListResponse,
  CreateCopyOnlyReplyDraftRequest,
} from '../types/agent/taskSession';
import type {
  CreateWorktreeInput,
  ListWorktreesInput,
  RemoveWorktreeInput,
  WorktreeCapabilities,
  WorktreeEstimate,
  WorktreeChangedEvent,
  WorktreeDiffStat,
  WorktreeFileDiff,
  WorktreeInfo,
  WorktreeProgressEvent,
} from '../types/worktree';
import type {
  AdoptFanoutInput,
  CreateFanoutGroupInput,
  FanoutChangedEvent,
  FanoutCompare,
  FanoutGroup,
} from '../types/fanout';
import type {
  ApprovalRequest,
  ApprovalRequestChangedEvent,
  ApprovalRequestKind,
  RemoteApprovalSettings,
  RemoteApprover,
} from '@/common/types/remoteApproval';
import type { AgentPreflight } from '@/common/types/agent/agentPreflight';
import type { Delegation } from '../types/delegation';
import {
  normalizeAgentCenterDetail,
  normalizeAgentCenterListItem,
  type AgentCenterDetailWire,
  type AgentCenterListItemWire,
} from '../types/agent/agentCenterNormalization';
import type {
  ApplySkillEvolutionRequest,
  ApplySkillEvolutionResponse,
  ApproveSkillEvolutionResponse,
  CreateSkillEvolutionProposalRequest,
  CrossModelTransferNote,
  EvolveSkillEvolutionRequest,
  EvolveSkillEvolutionResponse,
  ExperienceArticle,
  ReviewSkillEvolutionRequest,
  SkillEvolutionProposal,
  SkillEvolutionSettings,
  UpdateSkillEvolutionSettingsRequest,
} from '../types/agent/skillEvolutionTypes';
import type {
  EnsureConversationRuntimeResponse,
  GetConfigOptionsResponse,
  SetConfigOptionRequest,
  SetConfigOptionResponse,
} from '../types/platform/acpTypes';
import type {
  CreateProviderRequest,
  FetchModelsAnonymousRequest,
  FetchModelsResponse,
  ProviderHealthCheckRequest,
  ProviderHealthCheckResponse,
  UpdateProviderRequest,
} from '../types/provider/providerApi';
import type {
  CreateProviderAccountRequest,
  DeleteProviderAccountParams,
  ActivateProviderAccountResponse,
  ProviderAccountLoginResponse,
  ProviderAccountPolicyView,
  ProviderAccountsListResponse,
  ProviderAccountView,
  TestProviderAccountResponse,
  UpdateProviderAccountRequest,
} from '../types/provider/providerAccountApi';
import type {
  ITeamAgentRemovedEvent,
  ITeamAgentRenamedEvent,
  ITeamAgentRuntimeStatusEvent,
  ITeamAgentSpawnedEvent,
  ITeamAgentStatusEvent,
  ITeamActivityPage,
  ITeamChildTurnEvent,
  ITeamCreatedEvent,
  ITeamListChangedEvent,
  ITeamMailboxChangedEvent,
  ITeamMailboxMessage,
  ITeamRemovedEvent,
  ITeamRenamedEvent,
  ITeamRunAck,
  ITeamRunEvent,
  ITeamRunStateResponse,
  ITeamSessionChangedEvent,
  ITeamSessionStatusChangedEvent,
  ITeamSlotWorkChangedEvent,
  ITeamTaskChangedEvent,
  ITeamTaskItem,
  ICancelTeamChildTurnParams,
  ICancelTeamRunParams,
  IInterruptTeamAgentParams,
  IPauseTeamSlotParams,
  ISendTeamAgentMessageParams,
  ISendTeamMessageParams,
  ITeamTeammateMessageEvent,
  ITeamInterruptAgentResponse,
  TTeam,
  TeamAssistant,
  TeamContextResetResponse,
} from '../types/team/teamTypes';
import type {
  AutoUpdateReadyResult,
  AutoUpdateStatus,
  InstallerLastFailureMarker,
  UpdateCheckRequest,
  UpdateCheckResult,
  UpdateDownloadCancelRequest,
  UpdateDownloadProgressEvent,
  UpdateDownloadRequest,
  UpdateDownloadResult,
} from '../update/updateTypes';
import type { AgentMetadata } from '@/renderer/utils/model/agentTypes';
import type { Theme } from '@/common/theme/types';
import type { AttachFolderRequest, ProjectDetailDto, ProjectEntryDto } from '@/common/types/project';
import type { ChatFileRef, ContentEncoding } from '@/common/types/chatFile';
import type {
  SquadBlueprint,
  SquadBlueprintCreateInput,
  SquadBlueprintLaunchInput,
  SquadInstantiateInput,
  SquadPreview,
  SquadTemplate,
  SquadTemplateInput,
  SquadTemplatePatch,
  SquadWorkItemWorktree,
} from '@/common/types/agent/squad';
import type {
  BatchItem,
  BatchItemUpdatedEvent,
  BatchJob,
  BatchJobUpdatedEvent,
  BatchRetryRequest,
  CreateBatchJobRequest,
} from '@/common/types/agent/batch';
import { toSquadRunPayload } from '@/common/types/agent/squadRun';
import type { ProtocolDetectionRequest, ProtocolDetectionResponse } from '../utils/protocolDetector';
import { normalizeLegacyBrandText } from '../utils/utils';
import {
  buildCreateConversationBody,
  fromApiConversation,
  fromApiPaginatedConversations,
  toApiModelOptional,
} from './apiModelMapper';
import {
  httpDelete,
  httpGet,
  httpPatch,
  httpPost,
  httpPut,
  httpRequest,
  stubProvider,
  withResponseMap,
  wsEmitter,
  wsMappedEmitter,
} from './httpBridge';
import { fromApiSearchResult, type ApiMessageSearchItem } from './searchMapper';
import { fromApiSidebar, fromApiSidebarItems } from './sidebarMapper';
import type { IAddTeamAssistantParams, ICreateTeamParams } from './teamMapper';
import {
  fromBackendAssistant,
  fromBackendTeam,
  fromBackendTeamList,
  fromBackendTeamOptional,
  toBackendAssistant,
} from './teamMapper';
import {
  absoluteToRelativePath,
  fromBackendSkillFileNodes,
  fromBackendWorkspaceFlatFiles,
  fromBackendWorkspaceList,
  resolveWebSkillFile,
  resolveWebSkillRoot,
  type RawSkillFileNode,
  type RawWorkspaceFlatFile,
} from './workspaceMapper';

const httpGetClientSetting = <T>(key: string) => ({
  provider: () => {},
  invoke: (async () => {
    const data = await httpRequest<Record<string, T | undefined>>(
      'GET',
      `/api/settings/client?keys=${encodeURIComponent(key)}`
    );
    return data?.[key];
  }) as () => Promise<T | undefined>,
});

// ---------------------------------------------------------------------------
// Shell — routed to POST /api/shell/*
// ---------------------------------------------------------------------------
export const shell = {
  openFile: httpPost<void, string>('/api/shell/open-file', (file_path) => ({ file_path })),
  showItemInFolder: httpPost<void, string>('/api/shell/show-item-in-folder', (file_path) => ({ file_path })),
  openExternal: httpPost<void, string>('/api/shell/open-external', (url) => ({ url })),
  checkToolInstalled: httpPost<boolean, { tool: string }>('/api/shell/check-tool-installed'),
  openFolderWith: httpPost<void, { folder_path: string; tool: 'vscode' | 'terminal' | 'explorer' }>(
    '/api/shell/open-folder-with'
  ),
};

// ---------------------------------------------------------------------------
// Assistants — routed to /api/assistants/*
// ---------------------------------------------------------------------------

type AssistantCollectionKey =
  | 'name_i18n'
  | 'description_i18n'
  | 'enabled_skills'
  | 'custom_skill_names'
  | 'disabled_builtin_skills'
  | 'context_i18n'
  | 'prompts'
  | 'prompts_i18n'
  | 'models';

type AssistantWire = Omit<Assistant, AssistantCollectionKey> & Partial<Pick<Assistant, AssistantCollectionKey>>;

type AssistantProfileWire = Omit<AssistantDetail['profile'], 'name_i18n' | 'description_i18n'> &
  Partial<Pick<AssistantDetail['profile'], 'name_i18n' | 'description_i18n'>>;

type AssistantPromptsWire = Omit<AssistantDetail['prompts'], 'recommended' | 'recommended_i18n'> &
  Partial<Pick<AssistantDetail['prompts'], 'recommended' | 'recommended_i18n'>>;

type AssistantCapabilitiesWire = {
  [Key in keyof AssistantDetail['capabilities']]?: AssistantDetail['capabilities'][Key];
};

type AssistantPreferencesWire = Omit<
  AssistantDetail['preferences'],
  'last_skill_ids' | 'last_disabled_builtin_skill_ids' | 'last_mcp_ids'
> &
  Partial<Pick<AssistantDetail['preferences'], 'last_skill_ids' | 'last_disabled_builtin_skill_ids' | 'last_mcp_ids'>>;

type AssistantDefaultListWire = Omit<AssistantDetail['defaults']['skills'], 'value'> &
  Partial<Pick<AssistantDetail['defaults']['skills'], 'value'>>;

type AssistantDetailWire = Omit<
  AssistantDetail,
  'profile' | 'prompts' | 'defaults' | 'capabilities' | 'preferences'
> & {
  profile: AssistantProfileWire;
  prompts: AssistantPromptsWire;
  defaults: Omit<AssistantDetail['defaults'], 'skills' | 'mcps'> & {
    skills: AssistantDefaultListWire;
    mcps: AssistantDefaultListWire;
  };
  capabilities: AssistantCapabilitiesWire;
  preferences: AssistantPreferencesWire;
};

const normalizeLocalizedText = (values?: Record<string, string> | null): Record<string, string> =>
  Object.fromEntries(Object.entries(values ?? {}).map(([locale, value]) => [locale, normalizeLegacyBrandText(value)]));

const normalizeLocalizedLists = (values?: Record<string, string[]> | null): Record<string, string[]> =>
  Object.fromEntries(
    Object.entries(values ?? {}).map(([locale, items]) => [locale, items.map(normalizeLegacyBrandText)])
  );

const normalizeAssistantBranding = (assistant: AssistantWire): Assistant => ({
  ...assistant,
  name: normalizeLegacyBrandText(assistant.name),
  name_i18n: normalizeLocalizedText(assistant.name_i18n),
  description: assistant.description ? normalizeLegacyBrandText(assistant.description) : assistant.description,
  description_i18n: normalizeLocalizedText(assistant.description_i18n),
  enabled_skills: assistant.enabled_skills ?? [],
  custom_skill_names: assistant.custom_skill_names ?? [],
  disabled_builtin_skills: assistant.disabled_builtin_skills ?? [],
  context: assistant.context ? normalizeLegacyBrandText(assistant.context) : assistant.context,
  context_i18n: normalizeLocalizedText(assistant.context_i18n),
  prompts: (assistant.prompts ?? []).map(normalizeLegacyBrandText),
  prompts_i18n: normalizeLocalizedLists(assistant.prompts_i18n),
  models: assistant.models ?? [],
  agent_status_message: assistant.agent_status_message
    ? normalizeLegacyBrandText(assistant.agent_status_message)
    : assistant.agent_status_message,
  team_block_reason: assistant.team_block_reason
    ? normalizeLegacyBrandText(assistant.team_block_reason)
    : assistant.team_block_reason,
});

const normalizeAssistantDetailBranding = (detail: AssistantDetailWire): AssistantDetail => ({
  ...detail,
  profile: {
    ...detail.profile,
    name: normalizeLegacyBrandText(detail.profile.name),
    name_i18n: normalizeLocalizedText(detail.profile.name_i18n),
    description: detail.profile.description
      ? normalizeLegacyBrandText(detail.profile.description)
      : detail.profile.description,
    description_i18n: normalizeLocalizedText(detail.profile.description_i18n),
  },
  agent_status_message: detail.agent_status_message
    ? normalizeLegacyBrandText(detail.agent_status_message)
    : detail.agent_status_message,
  team_block_reason: detail.team_block_reason
    ? normalizeLegacyBrandText(detail.team_block_reason)
    : detail.team_block_reason,
  rules: { ...detail.rules, content: normalizeLegacyBrandText(detail.rules.content) },
  prompts: {
    ...detail.prompts,
    recommended: (detail.prompts.recommended ?? []).map(normalizeLegacyBrandText),
    recommended_i18n: normalizeLocalizedLists(detail.prompts.recommended_i18n),
  },
  defaults: {
    ...detail.defaults,
    skills: { ...detail.defaults.skills, value: detail.defaults.skills.value ?? [] },
    mcps: { ...detail.defaults.mcps, value: detail.defaults.mcps.value ?? [] },
  },
  capabilities: {
    default_skill_ids: detail.capabilities.default_skill_ids ?? [],
    custom_skill_names: detail.capabilities.custom_skill_names ?? [],
    default_disabled_builtin_skill_ids: detail.capabilities.default_disabled_builtin_skill_ids ?? [],
  },
  preferences: {
    ...detail.preferences,
    last_skill_ids: detail.preferences.last_skill_ids ?? [],
    last_disabled_builtin_skill_ids: detail.preferences.last_disabled_builtin_skill_ids ?? [],
    last_mcp_ids: detail.preferences.last_mcp_ids ?? [],
  },
});

type BrandableAgent = Pick<AgentMetadata, 'name' | 'name_i18n' | 'description' | 'description_i18n'> &
  Partial<Pick<AgentMetadata, 'last_check_error_message' | 'last_check_guidance'>>;

const normalizeAgentBranding = <T extends BrandableAgent>(agent: T): T => ({
  ...agent,
  name: normalizeLegacyBrandText(agent.name),
  name_i18n: agent.name_i18n ? normalizeLocalizedText(agent.name_i18n) : agent.name_i18n,
  description: agent.description ? normalizeLegacyBrandText(agent.description) : agent.description,
  description_i18n: agent.description_i18n ? normalizeLocalizedText(agent.description_i18n) : agent.description_i18n,
  last_check_error_message: agent.last_check_error_message
    ? normalizeLegacyBrandText(agent.last_check_error_message)
    : agent.last_check_error_message,
  last_check_guidance: agent.last_check_guidance
    ? normalizeLegacyBrandText(agent.last_check_guidance)
    : agent.last_check_guidance,
});

export const assistants = {
  list: withResponseMap(httpGet<AssistantWire[], void>('/api/assistants'), (items) =>
    items.map(normalizeAssistantBranding)
  ),
  get: withResponseMap(
    httpGet<AssistantDetailWire, { id: string; locale?: string }>(
      ({ id, locale }) =>
        `/api/assistants/${encodeURIComponent(id)}${locale ? `?locale=${encodeURIComponent(locale)}` : ''}`
    ),
    normalizeAssistantDetailBranding
  ),
  create: withResponseMap(
    httpPost<AssistantWire, CreateAssistantRequest>('/api/assistants'),
    normalizeAssistantBranding
  ),
  update: withResponseMap(
    httpPut<AssistantWire, UpdateAssistantRequest>((p) => `/api/assistants/${p.id}`),
    normalizeAssistantBranding
  ),
  delete: httpDelete<void, { id: string }>((p) => `/api/assistants/${p.id}`),
  setState: withResponseMap(
    httpPatch<AssistantWire, SetAssistantStateRequest>(
      (p) => `/api/assistants/${p.id}/state`,
      (p) => {
        const { id: _id, ...body } = p;
        return body;
      }
    ),
    normalizeAssistantBranding
  ),
  import: httpPost<ImportAssistantsResult, ImportAssistantsRequest>('/api/assistants/import'),
};

// ---------------------------------------------------------------------------
// Agent Center — routed to /api/agent-center/agents* (CSBU WorkMate 智能体中心)
// ---------------------------------------------------------------------------

export const agentCenter = {
  list: withResponseMap(
    httpGet<AgentCenterListItemWire[], { scope?: string; team_id?: string } | undefined>((p) => {
      const params = new URLSearchParams();
      params.set('scope', p?.scope ?? 'mine');
      if (p?.team_id) params.set('team_id', p.team_id);
      return `/api/agent-center/agents?${params.toString()}`;
    }),
    (items) => items.map(normalizeAgentCenterListItem)
  ),
  get: withResponseMap(
    httpGet<AgentCenterDetailWire, { id: string }>((p) => `/api/agent-center/agents/${encodeURIComponent(p.id)}`),
    normalizeAgentCenterDetail
  ),
  create: withResponseMap(
    httpPost<AgentCenterDetailWire, CreateAgentCenterRequest>('/api/agent-center/agents'),
    normalizeAgentCenterDetail
  ),
  update: withResponseMap(
    httpPut<AgentCenterDetailWire, UpdateAgentCenterRequest & { id: string }>(
      (p) => `/api/agent-center/agents/${encodeURIComponent(p.id)}`,
      (p) => {
        const { id: _id, ...body } = p;
        return body;
      }
    ),
    normalizeAgentCenterDetail
  ),
  publish: withResponseMap(
    httpPost<AgentCenterDetailWire, PublishAgentCenterRequest & { id: string }>(
      (p) => `/api/agent-center/agents/${encodeURIComponent(p.id)}/publish`,
      (p) => {
        const { id: _id, ...body } = p;
        return body;
      }
    ),
    normalizeAgentCenterDetail
  ),
  unpublish: withResponseMap(
    httpPost<AgentCenterDetailWire, { id: string }>(
      (p) => `/api/agent-center/agents/${encodeURIComponent(p.id)}/unpublish`,
      () => ({})
    ),
    normalizeAgentCenterDetail
  ),
  versions: httpGet<AgentCenterRevision[], { id: string }>(
    (p) => `/api/agent-center/agents/${encodeURIComponent(p.id)}/versions`
  ),
  run: httpPost<AgentCenterRunPlan, { id: string }>(
    (p) => `/api/agent-center/agents/${encodeURIComponent(p.id)}/run`,
    () => ({})
  ),
  startWorkflowRun: httpPost<AgentWorkflowRun, StartAgentWorkflowRunRequest & { id: string }>(
    (p) => `/api/agent-center/agents/${encodeURIComponent(p.id)}/workflow-runs`,
    (p) => {
      const { id: _id, ...body } = p;
      return body;
    }
  ),
  listWorkflowRuns: httpGet<AgentWorkflowRun[], { id: string }>(
    (p) => `/api/agent-center/agents/${encodeURIComponent(p.id)}/workflow-runs`
  ),
  getWorkflowRun: httpGet<AgentWorkflowRun, { id: string }>(
    (p) => `/api/agent-center/workflow-runs/${encodeURIComponent(p.id)}`
  ),
  advanceWorkflowRun: httpPost<AgentWorkflowRun, AdvanceAgentWorkflowRunRequest & { id: string }>(
    (p) => `/api/agent-center/workflow-runs/${encodeURIComponent(p.id)}/advance`,
    (p) => {
      const { id: _id, ...body } = p;
      return body;
    }
  ),
  decideWorkflowApproval: httpPost<AgentWorkflowRun, { id: string; decision: 'approve' | 'reject'; comment?: string }>(
    (p) => `/api/agent-center/workflow-runs/${encodeURIComponent(p.id)}/approval`,
    (p) => {
      const { id: _id, ...body } = p;
      return body;
    }
  ),
  cancelWorkflowRun: httpPost<AgentWorkflowRun, { id: string }>(
    (p) => `/api/agent-center/workflow-runs/${encodeURIComponent(p.id)}/cancel`,
    () => ({})
  ),
  retryWorkflowRun: httpPost<AgentWorkflowRun, { id: string }>(
    (p) => `/api/agent-center/workflow-runs/${encodeURIComponent(p.id)}/retry`,
    () => ({})
  ),
};

// ---------------------------------------------------------------------------
// Skill Evolution — /api/skill-evolution/* (CSBU WorkMate 技能进化)
// ---------------------------------------------------------------------------

export const skillEvolution = {
  listProposals: httpGet<
    SkillEvolutionProposal[],
    { status?: string; assistant_id?: string; limit?: number } | undefined
  >((p) => {
    const params = new URLSearchParams();
    if (p?.status) params.set('status', p.status);
    if (p?.assistant_id) params.set('assistant_id', p.assistant_id);
    if (p?.limit != null) params.set('limit', String(p.limit));
    const qs = params.toString();
    return `/api/skill-evolution/proposals${qs ? `?${qs}` : ''}`;
  }),
  getProposal: httpGet<SkillEvolutionProposal, { id: string }>(
    (p) => `/api/skill-evolution/proposals/${encodeURIComponent(p.id)}`
  ),
  createProposal: httpPost<SkillEvolutionProposal, CreateSkillEvolutionProposalRequest>(
    '/api/skill-evolution/proposals'
  ),
  submitProposal: httpPost<SkillEvolutionProposal, { id: string }>(
    (p) => `/api/skill-evolution/proposals/${encodeURIComponent(p.id)}/submit`,
    () => ({})
  ),
  approveProposal: httpPost<ApproveSkillEvolutionResponse, ReviewSkillEvolutionRequest & { id: string }>(
    (p) => `/api/skill-evolution/proposals/${encodeURIComponent(p.id)}/approve`,
    (p) => {
      const { id: _id, ...body } = p;
      return body;
    }
  ),
  rejectProposal: httpPost<SkillEvolutionProposal, ReviewSkillEvolutionRequest & { id: string }>(
    (p) => `/api/skill-evolution/proposals/${encodeURIComponent(p.id)}/reject`,
    (p) => {
      const { id: _id, ...body } = p;
      return body;
    }
  ),
  applyProposal: httpPost<ApplySkillEvolutionResponse, ApplySkillEvolutionRequest & { id: string }>(
    (p) => `/api/skill-evolution/proposals/${encodeURIComponent(p.id)}/apply`,
    (p) => {
      const { id: _id, ...body } = p;
      return body;
    }
  ),
  rollbackProposal: httpPost<SkillEvolutionProposal, ReviewSkillEvolutionRequest & { id: string }>(
    (p) => `/api/skill-evolution/proposals/${encodeURIComponent(p.id)}/rollback`,
    (p) => {
      const { id: _id, ...body } = p;
      return body;
    }
  ),
  evolveProposal: httpPost<EvolveSkillEvolutionResponse, EvolveSkillEvolutionRequest & { id: string }>(
    (p) => `/api/skill-evolution/proposals/${encodeURIComponent(p.id)}/evolve`,
    (p) => {
      const { id: _id, ...body } = p;
      return body;
    }
  ),
  evolveFromConversation: httpPost<
    EvolveSkillEvolutionResponse,
    EvolveSkillEvolutionRequest & { conversation_id: string }
  >(
    (p) => `/api/skill-evolution/from-conversation/${encodeURIComponent(p.conversation_id)}/evolve`,
    (p) => {
      const { conversation_id: _cid, ...body } = p;
      return body;
    }
  ),
  listExperience: httpGet<
    ExperienceArticle[],
    { assistant_id?: string; visibility?: string; team_id?: string; limit?: number } | undefined
  >((p) => {
    const params = new URLSearchParams();
    if (p?.assistant_id) params.set('assistant_id', p.assistant_id);
    if (p?.visibility) params.set('visibility', p.visibility);
    if (p?.team_id) params.set('team_id', p.team_id);
    if (p?.limit != null) params.set('limit', String(p.limit));
    const qs = params.toString();
    return `/api/skill-evolution/experience${qs ? `?${qs}` : ''}`;
  }),
  createExperience: httpPost<
    ExperienceArticle,
    {
      title: string;
      body_md?: string;
      kind?: string;
      assistant_id?: string;
      team_id?: string;
      visibility?: string;
      source_conversation_ids?: string[];
      tags?: string[];
    }
  >('/api/skill-evolution/experience'),
  getSettings: httpGet<SkillEvolutionSettings, void>('/api/skill-evolution/settings'),
  updateSettings: httpPut<SkillEvolutionSettings, UpdateSkillEvolutionSettingsRequest>('/api/skill-evolution/settings'),
  crossModelNotes: httpGet<CrossModelTransferNote[], void>('/api/skill-evolution/cross-model-notes'),
};

// ---------------------------------------------------------------------------
// Cross-session mentions — the `@@` picker's data source.
// ---------------------------------------------------------------------------

/** A conversation the user referenced with `@@`. Id only, deliberately: the
 *  name is mutable (an agent can rename a conversation), so a client-supplied
 *  name may already be stale. The backend resolves it from the id. */
export type SessionRef = { id: string };

export type SessionMentionTarget = {
  id: string;
  name: string;
  /** Project name, for the picker's secondary line. Absent when unbound. */
  project?: string;
  modified_at: number;
};

export type SessionMentionableParams = {
  /** Excluded from the results — you cannot `@@` the conversation you are in. */
  current_conversation_id: string;
  q?: string;
  project_id?: string;
  limit?: number;
  cursor?: string;
  /** Narrow to one conversation, to ask "is this id still mentionable?" and to
   *  read back its CURRENT name. Used when mentioning a conversation off an
   *  earlier message, where the chip's name may be stale and the target may have
   *  become ineligible since. */
  id?: string;
};

export type SessionMessageRateLimitedPayload = {
  /** REQUIRED for filtering: the event bus fans out to every connection, so
   *  dropping this would show one user's conversation names to everyone. */
  user_id: string;
  from_conversation_id: string;
  from_name: string;
  to_conversation_id: string;
  to_name: string;
  window_count: number;
  gate: 'outbound' | 'pair';
};

export const sessionMessage = {
  rateLimited: wsEmitter<SessionMessageRateLimitedPayload>('sessionMessage.rateLimited'),
};

export const sessionMention = {
  list: httpGet<{ items: SessionMentionTarget[]; next_cursor?: string }, SessionMentionableParams>((p) => {
    const params = new URLSearchParams({ current_conversation_id: p.current_conversation_id });
    if (p.q) params.set('q', p.q);
    if (p.project_id) params.set('project_id', p.project_id);
    if (p.limit) params.set('limit', String(p.limit));
    if (p.cursor) params.set('cursor', p.cursor);
    if (p.id) params.set('id', p.id);
    return `/api/session-messages/mentionable?${params.toString()}`;
  }),
};

// ---------------------------------------------------------------------------
// Auth — identity of the current client
// ---------------------------------------------------------------------------

export const auth = {
  /**
   * Which user id the backend attributes THIS client's requests to.
   *
   * Deliberately not `GET /api/auth/user`: the auth router builds its own
   * `AuthState` whose identity mode is only ever `AionPro` or `UserSession`, so
   * in local identity mode that endpoint answers 401 while every ordinary route
   * is happily serving an injected default user. `/api/system/current-user`
   * sits behind the ORDINARY auth middleware, so it reports the same identity
   * the rest of the API scopes data by — in every identity mode.
   *
   * Desktop needs this at all because `AuthContext` keeps `user` null there.
   */
  currentUser: httpGet<{ id: string; username: string }>('/api/system/current-user'),
};

// ---------------------------------------------------------------------------
// Conversation — REST + WS
// ---------------------------------------------------------------------------

/** POST /api/conversations/{id}/journal/seed — opaque text items only, never a source path. */
export type ISeedJournalItem = {
  transcript_kind: string;
  content: string;
  call_id?: string;
};

export type ISeedJournalResponse = {
  conversation_id: string;
  event_count: number;
  model_visible_count: number;
  journal_sha256: string;
};

export const conversation = {
  create: withResponseMap(
    httpPost<TChatConversation, ICreateConversationParams>('/api/conversations', (p) => buildCreateConversationBody(p)),
    fromApiConversation
  ),
  createWithConversation: withResponseMap(
    httpPost<TChatConversation, { conversation: TChatConversation }>('/api/conversations/clone', (p) => {
      const isAionrs = p.conversation.type === 'aionrs';
      const { model: _rawModel, ...rest } = p.conversation as TChatConversation & {
        model?: TProviderWithModel;
      };
      const clonedConversation: Record<string, unknown> = { ...rest };
      if (isAionrs) {
        const model = toApiModelOptional(_rawModel);
        if (model) clonedConversation.model = model;
      }
      return {
        conversation: clonedConversation,
      };
    }),
    fromApiConversation
  ),
  get: withResponseMap(
    httpGet<TChatConversation, { id: string }>((p) => `/api/conversations/${p.id}`, { silentStatuses: [404] }),
    fromApiConversation
  ),
  getAssociateConversation: withResponseMap(
    httpGet<TChatConversation[], { conversation_id: string }>(
      (p) => `/api/conversations/${p.conversation_id}/associated`
    ),
    (list) => list.map(fromApiConversation)
  ),
  listByCronJob: withResponseMap(
    httpGet<TChatConversation[], { cron_job_id: string }>((p) => `/api/cron/jobs/${p.cron_job_id}/conversations`),
    (list) => list.map(fromApiConversation)
  ),
  remove: httpDelete<boolean, { id: string }>((p) => `/api/conversations/${p.id}`),
  // `name_source` qualifies a `name` change: 'user' = explicit rename (backend
  // locks the name against agent-generated titles; also the default when absent),
  // 'auto' = frontend-derived default title (stays agent-overwritable).
  update: httpPatch<
    boolean,
    { id: string; updates: Partial<TChatConversation> & { name_source?: 'user' | 'auto' }; merge_extra?: boolean }
  >(
    (p) => `/api/conversations/${p.id}`,
    (p) => {
      const updates = p.updates as Record<string, unknown>;
      const { model: rawModel, ...rest } = updates;
      const model = toApiModelOptional(rawModel as TProviderWithModel | undefined);
      return {
        ...rest,
        ...(model ? { model } : {}),
        merge_extra: p.merge_extra,
      };
    }
  ),
  reset: httpPost<void, IResetConversationParams>((p) => `/api/conversations/${p.id}/reset`),
  /**
   * Fork the conversation at a message (inclusive) into a new conversation.
   * The backend session materializes on the fork's first open — callers should
   * follow up with `ensureRuntime` on the returned id to surface failures
   * eagerly. Error reasons carry stable `FORK_*` prefixes for i18n mapping.
   */
  fork: withResponseMap(
    httpPost<TChatConversation, { conversation_id: string; message_id: string }>(
      (p) => `/api/conversations/${p.conversation_id}/fork`,
      (p) => ({ message_id: p.message_id })
    ),
    fromApiConversation
  ),
  ensureRuntime: httpPost<EnsureConversationRuntimeResponse, { conversation_id: string }>(
    (p) => `/api/conversations/${p.conversation_id}/runtime/ensure`,
    () => undefined
  ),
  /**
   * Restart the conversation's agent runtime: tears down the cached CLI agent
   * process (cancelling any active turn) and respawns it, resuming the session
   * when possible. Chat history is preserved. Used after external CLI config
   * changes (e.g. a ccswitch channel switch) that a running process cannot
   * pick up on its own.
   */
  restartRuntime: httpPost<EnsureConversationRuntimeResponse, { conversation_id: string }>(
    (p) => `/api/conversations/${p.conversation_id}/runtime/restart`,
    () => undefined
  ),
  activeLease: httpPost<void, { conversation_id: string }>(
    (p) => `/api/conversations/${p.conversation_id}/active-lease`,
    () => undefined
  ),
  stop: httpPost<
    { runtime: TConversationRuntimeSummary; cancellation_state?: CancellationState },
    { conversation_id: string; turn_id: string }
  >(
    (p) => `/api/conversations/${p.conversation_id}/cancel`,
    (p) => ({ turn_id: p.turn_id })
  ),
  killTerminal: httpPost<void, { conversation_id: string; terminal_id: string }>(
    (p) => `/api/conversations/${p.conversation_id}/terminals/${encodeURIComponent(p.terminal_id)}/kill`,
    () => undefined
  ),
  activeCount: httpGet<{ count: number }>('/api/conversations/active-count'),
  sendMessage: httpPost<ISendMessageResult, ISendMessageParams>(
    (p) => `/api/conversations/${p.conversation_id}/messages`,
    (p) => ({
      content: p.input,
      files: p.files,
      // `@@` session references. Omitting this silently breaks the feature end
      // to end: the backend's send-boundary resolver would always see an empty
      // list and neither side would report an error.
      sessions: p.sessions,
      loading_id: p.loading_id,
      inject_skills: p.inject_skills,
    })
  ),
  submitInput: httpPost<IConversationInputReceipt, ISubmitConversationInputParams>(
    (p) => `/api/conversations/${p.conversation_id}/inputs`,
    (p) => ({
      mode: p.mode,
      content: p.input,
      files: p.files,
      inject_skills: p.inject_skills,
      hidden: p.hidden,
      client_key: p.client_key,
    })
  ),
  listInputs: httpGet<IConversationInput[], { conversation_id: string; terminal_limit?: number }>(
    (p) =>
      `/api/conversations/${p.conversation_id}/inputs${p.terminal_limit === undefined ? '' : `?terminal_limit=${p.terminal_limit}`}`
  ),
  cancelInput: httpDelete<IConversationInput, { conversation_id: string; input_id: string }>(
    (p) => `/api/conversations/${p.conversation_id}/inputs/${encodeURIComponent(p.input_id)}`
  ),
  getCapabilities: httpGet<IConversationCapabilities, { conversation_id: string }>(
    (p) => `/api/conversations/${p.conversation_id}/capabilities`
  ),
  getSlashCommands: httpGet<AcpSlashCommandApiItem[], { conversation_id: string }>(
    (p) => `/api/conversations/${p.conversation_id}/slash-commands`
  ),
  // Latest context-usage snapshot (ACP UsageUpdate shape: tokens in context /
  // window size / cumulative cost, with per-turn counters under _meta).
  // Null until the agent reports usage.
  getUsage: httpGet<
    {
      used: number;
      size: number;
      cost?: { amount: number; currency: string };
      _meta?: Record<string, unknown>;
    } | null,
    { conversation_id: string }
  >((p) => `/api/conversations/${p.conversation_id}/usage`),
  // Context-window composition (Core E5-3). Older Core builds lack the route
  // and answer 404 — callers treat that as "no breakdown" and keep the plain
  // used/size ring from getUsage.
  getContextBreakdown: httpGet<IContextBreakdown, { conversation_id: string }>(
    (p) => `/api/conversations/${p.conversation_id}/context-breakdown`
  ),
  getRetainedOutput: httpGet<
    { reference: string; sha256: string; size: number; content: string },
    { conversation_id: string; reference: string }
  >((p) => `/api/conversations/${p.conversation_id}/outputs/${encodeURIComponent(p.reference)}`),
  getJournalTranscript: withResponseMap(
    httpGet<Partial<JournalTranscript> | null, { conversation_id: string; visibility?: JournalTranscriptVisibility }>(
      (p) => buildJournalTranscriptPath(p.conversation_id, p.visibility ?? 'host')
    ),
    (raw) => normalizeJournalTranscript(raw, raw?.conversation_id ?? '')
  ),
  /** Seed a parsed import into an empty Host journal (Core journal/seed). Older Hosts 404 — callers fail soft. */
  seedImportedJournal: httpPost<
    ISeedJournalResponse,
    {
      conversation_id: string;
      items: ISeedJournalItem[];
      source?: string;
      source_session_id?: string;
    }
  >(
    (p) => `/api/conversations/${encodeURIComponent(p.conversation_id)}/journal/seed`,
    (p) => ({
      items: p.items,
      source: p.source,
      source_session_id: p.source_session_id,
    })
  ),
  getTrajectory: httpGet<TrajectoryProjection, TrajectoryPageParams>((p) => buildTrajectoryPath(p)),
  getRawTrajectory: httpGet<RawTrajectoryProjection, TrajectoryPageParams>((p) => buildTrajectoryPath(p, true)),
  getTrajectoryRecord: httpGet<TrajectoryRecord, { conversation_id: string; record_id: string }>(
    (p) => `/api/conversations/${p.conversation_id}/trajectory/${encodeURIComponent(p.record_id)}`
  ),
  setHostPolicy: httpPut<
    ConversationHostPolicy,
    { conversation_id: string; approval?: JournalApprovalPolicy; compaction_keep_n?: number }
  >(
    (p) => `/api/conversations/${p.conversation_id}/host-policy`,
    (p) => ({
      approval: p.approval,
      compaction_keep_n: p.compaction_keep_n,
    })
  ),
  askSideQuestion: httpPost<ConversationSideQuestionResult, { conversation_id: string; question: string }>(
    (p) => `/api/conversations/${p.conversation_id}/side-question`,
    (p) => ({ question: p.question })
  ),
  confirmMessage: httpPost<void, IConfirmMessageParams>(
    (p) => `/api/conversations/${p.conversation_id}/confirmations/${encodeURIComponent(p.call_id)}/confirm`,
    (p) => ({ msg_id: p.msg_id, data: p.confirm_key })
  ),
  // Dedicated answer channel for the structured question card (AskUserQuestion)
  // — question answers must not ride the permission confirm endpoint
  // (2026-08-05 ruling). Send either answers[] or decline:true, never both.
  answerAsk: httpPost<void, IAnswerAskParams>(
    (p) => `/api/conversations/${p.conversation_id}/asks/${encodeURIComponent(p.request_id)}/answer`,
    (p) => (p.decline ? { decline: true } : { answers: p.answers ?? [] })
  ),
  listArtifacts: httpGet<IConversationArtifact[], { conversation_id: string }>(
    (p) => `/api/conversations/${p.conversation_id}/artifacts`
  ),
  updateArtifact: httpPatch<
    IConversationArtifact,
    { conversation_id: string; artifact_id: string; status: IConversationArtifactStatus }
  >(
    (p) => `/api/conversations/${p.conversation_id}/artifacts/${p.artifact_id}`,
    (p) => ({ status: p.status })
  ),
  responseStream: wsEmitter<IResponseMessage>('message.stream'),
  userCreated: wsEmitter<{
    conversation_id: string;
    msg_id: string;
    /** Present when the send request carried a client-generated id, letting
     * callers correlate this row with the outgoing send without matching on
     * text/time. Not the canonical id — `msg_id` (the server-assigned id) is
     * what the message list keys on. */
    client_msg_id?: string;
    content: string;
    position: 'right';
    /** 'pending' for a message delivered mid-turn that the agent hasn't
     * consumed yet (see `message.statusChanged`); 'finish' otherwise. */
    status: 'finish' | 'pending';
    hidden: boolean;
    created_at: number;
  }>('message.userCreated'),
  inputChanged: wsEmitter<IConversationInputChangedEvent>('conversation.inputChanged'),
  capabilitiesChanged: wsEmitter<IConversationCapabilitiesChangedEvent>('conversation.capabilitiesChanged'),
  trajectoryChanged: wsEmitter<ConversationTrajectoryChangedEvent>('conversation.trajectoryChanged'),
  cancellationChanged: wsEmitter<IConversationCancellationChangedEvent>('conversation.cancellationChanged'),
  /** Fired when the agent actually consumes a mid-turn-delivered message
   * (claude command_lifecycle Started; codex synthetic receipt). Flips the
   * message row from 'pending' to 'finish'; correlate by `msg_id`, never by
   * text/time. */
  statusChanged: wsEmitter<{
    user_id: string;
    conversation_id: string;
    msg_id: string;
    status: 'finish' | 'pending' | 'error';
  }>('message.statusChanged'),
  artifactStream: wsEmitter<IConversationArtifact>('conversation.artifact'),
  turnCompleted: wsMappedEmitter<IConversationTurnCompletedEvent>('turn.completed', (raw) => {
    const r = raw as Record<string, unknown>;
    const rawLast = (r.last_message ?? r.lastMessage) as Record<string, unknown> | undefined;
    const last_message: IConversationTurnCompletedEvent['last_message'] = rawLast
      ? {
          id: rawLast.id as string | undefined,
          type: rawLast.type as string | undefined,
          content: rawLast.content ?? null,
          status: rawLast.status as string | null | undefined,
          created_at: (rawLast.created_at ?? rawLast.createdAt ?? Date.now()) as number,
        }
      : {
          content: null,
          created_at: Date.now(),
        };
    const rawRuntime = (r.runtime ?? {}) as Record<string, unknown>;
    const runtime: IConversationTurnCompletedEvent['runtime'] = {
      state: (rawRuntime.state ?? 'idle') as IConversationTurnCompletedEvent['runtime']['state'],
      can_send_message: (rawRuntime.can_send_message ?? rawRuntime.canSendMessage ?? true) as boolean,
      has_task: (rawRuntime.has_task ?? rawRuntime.hasTask ?? false) as boolean,
      task_status: (rawRuntime.task_status ??
        rawRuntime.taskStatus) as IConversationTurnCompletedEvent['runtime']['task_status'],
      is_processing: (rawRuntime.is_processing ?? rawRuntime.isProcessing ?? false) as boolean,
      pending_confirmations: (rawRuntime.pending_confirmations ?? rawRuntime.pendingConfirmations ?? 0) as number,
      turn_id: (rawRuntime.turn_id ?? rawRuntime.turnId ?? null) as string | null,
      supports_midturn_delivery: (rawRuntime.supports_midturn_delivery ??
        rawRuntime.supportsMidturnDelivery ??
        false) as boolean,
    };
    const rawModel = (r.model ?? {}) as Record<string, unknown>;
    const model: IConversationTurnCompletedEvent['model'] = {
      platform: (rawModel.platform ?? '') as string,
      name: (rawModel.name ?? '') as string,
      use_model: (rawModel.use_model ?? rawModel.useModel ?? '') as string,
    };
    return {
      session_id: (r.session_id ?? r.sessionId ?? r.conversation_id ?? '') as string,
      turn_id: (r.turn_id ?? r.turnId ?? runtime.turn_id ?? '') as string,
      status: (r.status ?? 'finished') as IConversationTurnCompletedEvent['status'],
      state: (r.state ??
        (r.status === 'finished' ? 'ai_waiting_input' : 'unknown')) as IConversationTurnCompletedEvent['state'],
      detail: (r.detail ?? '') as string,
      can_send_message: (r.can_send_message ?? r.canSendMessage ?? r.status === 'finished') as boolean,
      runtime,
      workspace: (r.workspace ?? '') as string,
      model,
      last_message,
    };
  }),
  listChanged: wsEmitter<IConversationListChangedEvent>('conversation.listChanged'),
  // Uses httpRequest directly (instead of httpGet + withResponseMap) because the
  // response mapper needs `workspace` from params to build fullPath/relativePath,
  // and withResponseMap's map function does not receive the original params.
  getWorkspace: {
    provider: () => {},
    invoke: (async (p: { conversation_id: string; workspace: string; path: string; search?: string }) => {
      const rel = absoluteToRelativePath(p.path, p.workspace);
      const url = `/api/conversations/${p.conversation_id}/workspace?path=${encodeURIComponent(rel)}${p.search ? `&search=${encodeURIComponent(p.search)}` : ''}`;
      const raw = await httpRequest<Array<{ name: string; type: string }>>('GET', url);
      return fromBackendWorkspaceList(raw, p.workspace, rel);
    }) as (p: { conversation_id: string; workspace: string; path: string; search?: string }) => Promise<IDirOrFile[]>,
  },
  confirmation: {
    confirm: httpPost<
      void,
      { conversation_id: string; msg_id: string; data: unknown; call_id: string; always_allow?: boolean }
    >(
      (p) => `/api/conversations/${p.conversation_id}/confirmations/${encodeURIComponent(p.call_id)}/confirm`,
      (p) => ({ msg_id: p.msg_id, data: p.data, always_allow: p.always_allow ?? false })
    ),
    list: httpGet<IConfirmation<unknown>[], { conversation_id: string }>(
      (p) => `/api/conversations/${p.conversation_id}/confirmations`
    ),
    remove: wsEmitter<{ conversation_id: string; id: string }>('confirmation.remove'),
  },
  approval: {
    check: httpGet<{ approved: boolean }, { conversation_id: string; action: string; command_type?: string }>(
      (p) =>
        `/api/conversations/${p.conversation_id}/approvals/check?action=${encodeURIComponent(p.action)}${p.command_type ? `&command_type=${encodeURIComponent(p.command_type)}` : ''}`
    ),
  },
};

/** M7 E4-5 PR / MR delivery through gh / glab (Core `/api/scm-deliveries*`, user identity only). */
export const scmDelivery = {
  host: httpGet<ScmHostStatus, { repo_path: string; remote?: string }>((p) => {
    const params = new URLSearchParams({ repo_path: p.repo_path });
    if (p.remote) params.set('remote', p.remote);
    return `/api/scm-deliveries/host?${params.toString()}`;
  }),
  list: httpGet<ScmDelivery[], { repo_path?: string; task_session_id?: string; limit?: number }>((p) => {
    const params = new URLSearchParams();
    if (p.repo_path) params.set('repo_path', p.repo_path);
    if (p.task_session_id) params.set('task_session_id', p.task_session_id);
    if (p.limit) params.set('limit', String(p.limit));
    const query = params.toString();
    return query ? `/api/scm-deliveries?${query}` : '/api/scm-deliveries';
  }),
  createPullRequest: httpPost<CreatePullRequestResult, CreatePullRequestInput>('/api/scm-deliveries/pull-request'),
};

/** M7 E4 diff annotations (Core `/api/review-threads*`, user identity only). */
export const review = {
  list: httpGet<ReviewThread[], ListReviewThreadsInput>((p) => {
    const params = new URLSearchParams({ scope_kind: p.scope_kind, scope_id: p.scope_id });
    if (p.file_path) params.set('file_path', p.file_path);
    if (p.status) params.set('status', p.status);
    return `/api/review-threads?${params.toString()}`;
  }),
  create: httpPost<ReviewThread, CreateReviewThreadInput>('/api/review-threads'),
  update: httpPatch<ReviewThread, UpdateReviewThreadInput>(
    (p) => `/api/review-threads/${encodeURIComponent(p.id)}`,
    (p) => {
      const { id: _id, ...body } = p;
      return body;
    }
  ),
  resolve: httpPost<ReviewThread, { id: string }>(
    (p) => `/api/review-threads/${encodeURIComponent(p.id)}/resolve`,
    () => ({})
  ),
  reopen: httpPost<ReviewThread, { id: string }>(
    (p) => `/api/review-threads/${encodeURIComponent(p.id)}/reopen`,
    () => ({})
  ),
  addComment: httpPost<ReviewThread, { id: string; body: string }>(
    (p) => `/api/review-threads/${encodeURIComponent(p.id)}/comments`,
    (p) => ({ body: p.body })
  ),
  remove: httpDelete<null, { id: string }>((p) => `/api/review-threads/${encodeURIComponent(p.id)}`),
  /** Send unresolved threads to a conversation as one `[[AION_REVIEW]]` input. */
  sendBatch: httpPost<SendReviewBatchResult, SendReviewBatchInput>('/api/review-batches'),
  listBatches: httpGet<ReviewBatch[], { target_conversation_id: string }>(
    (p) => `/api/review-batches?target_conversation_id=${encodeURIComponent(p.target_conversation_id)}`
  ),
};

/**
 * M7 E3 managed git worktrees (Core `/api/worktrees*`, user identity only).
 * A Core without the API answers 404; callers treat that as "unavailable".
 */
export const worktree = {
  capabilities: httpGet<WorktreeCapabilities>('/api/worktrees/capabilities', { silentStatuses: [404] }),
  /** Disk estimate for a fan-out; an older Core answers 404 (callers fall back to generic text). */
  estimate: httpGet<WorktreeEstimate, { repo_path: string; base_ref?: string }>(
    (p) => {
      const params = new URLSearchParams({ repo_path: p.repo_path });
      if (p.base_ref) params.set('base_ref', p.base_ref);
      return `/api/worktrees/estimate?${params.toString()}`;
    },
    { silentStatuses: [400, 404, 422] }
  ),
  create: httpPost<WorktreeInfo, CreateWorktreeInput>('/api/worktrees'),
  list: httpGet<WorktreeInfo[], ListWorktreesInput>(
    (p) => {
      const params = new URLSearchParams();
      if (p.repo_path) params.set('repo_path', p.repo_path);
      if (p.task_session_id) params.set('task_session_id', p.task_session_id);
      if (p.status) params.set('status', p.status);
      if (p.include_removed) params.set('include_removed', 'true');
      const query = params.toString();
      return query ? `/api/worktrees?${query}` : '/api/worktrees';
    },
    { silentStatuses: [404] }
  ),
  get: httpGet<WorktreeInfo, { id: string }>((p) => `/api/worktrees/${encodeURIComponent(p.id)}`, {
    silentStatuses: [404],
  }),
  cancel: httpPost<WorktreeInfo, { id: string }>(
    (p) => `/api/worktrees/${encodeURIComponent(p.id)}/cancel`,
    () => ({})
  ),
  retry: httpPost<WorktreeInfo, { id: string }>(
    (p) => `/api/worktrees/${encodeURIComponent(p.id)}/retry`,
    () => ({})
  ),
  remove: httpDelete<WorktreeInfo, RemoveWorktreeInput>((p) => {
    const params = new URLSearchParams({ branch: p.branch ?? 'auto' });
    if (p.force_dir) params.set('force_dir', 'true');
    return `/api/worktrees/${encodeURIComponent(p.id)}?${params.toString()}`;
  }),
  prune: httpPost<{ pruned: string[] }>('/api/worktrees/prune', () => ({})),
  diffStat: httpGet<WorktreeDiffStat, { id: string }>((p) => `/api/worktrees/${encodeURIComponent(p.id)}/diff-stat`),
  diff: httpGet<WorktreeFileDiff, { id: string; path: string }>(
    (p) => `/api/worktrees/${encodeURIComponent(p.id)}/diff?path=${encodeURIComponent(p.path)}`
  ),
  /**
   * Whether `dir` is the root of a git checkout (`.git` directory, or the
   * `.git` file of a linked worktree). Soft-fails to `false`.
   */
  isGitWorkspace: {
    provider: () => {},
    invoke: (async (p: { dir: string }) => {
      const dir = p.dir.replace(/[\\/]+$/, '');
      const sep = dir.includes('\\') && !dir.includes('/') ? '\\' : '/';
      try {
        await httpRequest(
          'POST',
          '/api/fs/metadata',
          { path: `${dir}${sep}.git`, workspace: dir },
          {
            silentStatuses: [400, 403, 404, 500],
          }
        );
        return true;
      } catch {
        return false;
      }
    }) as (p: { dir: string }) => Promise<boolean>,
  },
  progress: wsEmitter<WorktreeProgressEvent>('worktree.progress'),
  changed: wsEmitter<WorktreeChangedEvent>('worktree.changed'),
};

/**
 * M7 E3-4 fan-out groups (Core `/api/fanout-groups*`, user identity only).
 * A Core without the API answers 404; callers degrade to "unavailable".
 */
export const fanout = {
  create: httpPost<FanoutGroup, CreateFanoutGroupInput>('/api/fanout-groups'),
  list: httpGet<FanoutGroup[], { task_session_id?: string } | undefined>(
    (p) =>
      p?.task_session_id
        ? `/api/fanout-groups?task_session_id=${encodeURIComponent(p.task_session_id)}`
        : '/api/fanout-groups',
    { silentStatuses: [404] }
  ),
  get: httpGet<FanoutGroup, { id: string }>((p) => `/api/fanout-groups/${encodeURIComponent(p.id)}`, {
    silentStatuses: [404],
  }),
  compare: httpGet<FanoutCompare, { id: string }>((p) => `/api/fanout-groups/${encodeURIComponent(p.id)}/compare`),
  adopt: httpPost<FanoutGroup, AdoptFanoutInput>(
    (p) => `/api/fanout-groups/${encodeURIComponent(p.id)}/adopt`,
    ({ id: _id, ...body }) => body
  ),
  discard: httpPost<FanoutGroup, { id: string }>(
    (p) => `/api/fanout-groups/${encodeURIComponent(p.id)}/discard`,
    () => ({})
  ),
  cancel: httpPost<FanoutGroup, { id: string }>(
    (p) => `/api/fanout-groups/${encodeURIComponent(p.id)}/cancel`,
    () => ({})
  ),
  changed: wsEmitter<FanoutChangedEvent>('fanout.changed'),
};

/**
 * M8 E8 batch jobs (`/api/batch*`, Core #205). User identity only — agent
 * tokens get 403 AGENT_SCOPE_DENIED. Errors: 400 BAD_REQUEST, 404
 * BATCH_NOT_FOUND, 409 BATCH_INVALID_STATE (e.g. scale before the trial),
 * 424 BATCH_UNAVAILABLE, 507 BATCH_INSUFFICIENT_DISK.
 */
export const batch = {
  list: httpGet<BatchJob[], { limit?: number; before?: number } | undefined>((p) => {
    const qs = new URLSearchParams();
    if (p?.limit !== undefined) qs.set('limit', String(p.limit));
    if (p?.before !== undefined) qs.set('before', String(p.before));
    const query = qs.toString();
    return query ? `/api/batch?${query}` : '/api/batch';
  }),
  create: httpPost<BatchJob, CreateBatchJobRequest>('/api/batch'),
  get: httpGet<BatchJob, { id: string }>((p) => `/api/batch/${encodeURIComponent(p.id)}`, { silentStatuses: [404] }),
  items: httpGet<BatchItem[], { id: string }>((p) => `/api/batch/${encodeURIComponent(p.id)}/items`),
  trial: httpPost<BatchJob, { id: string }>(
    (p) => `/api/batch/${encodeURIComponent(p.id)}/trial`,
    () => ({})
  ),
  scale: httpPost<BatchJob, { id: string }>(
    (p) => `/api/batch/${encodeURIComponent(p.id)}/scale`,
    () => ({})
  ),
  retry: httpPost<BatchJob, { id: string; request: BatchRetryRequest }>(
    (p) => `/api/batch/${encodeURIComponent(p.id)}/retry`,
    (p) => p.request
  ),
  cancel: httpPost<BatchJob, { id: string }>(
    (p) => `/api/batch/${encodeURIComponent(p.id)}/cancel`,
    () => ({})
  ),
  /** RFC 4180 CSV text (`text/csv`), one row per item. */
  exportCsv: httpGet<string, { id: string }>((p) => `/api/batch/${encodeURIComponent(p.id)}/export.csv`, {
    responseType: 'text',
  }),
  jobUpdated: wsEmitter<BatchJobUpdatedEvent>('batch.jobUpdated'),
  itemUpdated: wsEmitter<BatchItemUpdatedEvent>('batch.itemUpdated'),
};

export const taskSession = {
  create: httpPost<TaskSession, CreateTaskSessionInput>('/api/task-sessions'),
  list: httpGet<TaskSession[], { conversation_id?: string }>((params) =>
    params.conversation_id
      ? `/api/task-sessions?conversation_id=${encodeURIComponent(params.conversation_id)}`
      : '/api/task-sessions'
  ),
  get: httpGet<TaskSession, { id: string }>((params) => `/api/task-sessions/${encodeURIComponent(params.id)}`),
  /** Work-item board (aioncore ≥ M8 E6-3); older cores answer 404/405. */
  board: {
    get: httpGet<TaskBoardResponse, TaskBoardQuery>((params) => {
      const query = new URLSearchParams();
      for (const [key, value] of Object.entries(params ?? {})) {
        if (typeof value === 'string' && value) query.set(key, value);
      }
      const qs = query.toString();
      return qs ? `/api/task-sessions/board?${qs}` : '/api/task-sessions/board';
    }),
    /**
     * 3.0 C2 (aioncore ≥ 0.6): start a task — governance check, then a run slot
     * or the queue. Idempotent; older cores answer 404/405.
     */
    start: httpPost<StartTaskResult, { id: string } & StartTaskInput>(
      (params) => `/api/task-sessions/${encodeURIComponent(params.id)}/start`,
      // Undefined fields are dropped by JSON; Core rejects unknown keys.
      (params) => ({ approach: params.approach, assistant_id: params.assistant_id })
    ),
    /** 3.0 C3 "Request changes": the note goes to the same conversation and worktree. */
    followUp: httpPost<StartTaskResult, { id: string; text: string }>(
      (params) => `/api/task-sessions/${encodeURIComponent(params.id)}/follow-up`,
      (params) => ({ text: params.text })
    ),
    /** 3.0 C3: push the task branch and open a PR (or update the open one) over the user's gh. */
    deliver: httpPost<TaskBoardItem, { id: string } & DeliverTaskInput>(
      (params) => `/api/task-sessions/${encodeURIComponent(params.id)}/deliver`,
      ({ id: _id, ...body }) => body
    ),
    issueComment: {
      /** 3.0 C8: Core's draft of the Issue comment for an Issue task. */
      draft: httpGet<IssueCommentDraft, { id: string }>(
        (params) => `/api/task-sessions/${encodeURIComponent(params.id)}/issue-comment/draft`
      ),
      /** Posts exactly `body`; Core requires `confirm: true`. */
      post: httpPost<TaskBoardItem, { id: string; body: string }>(
        (params) => `/api/task-sessions/${encodeURIComponent(params.id)}/issue-comment`,
        (params) => ({ body: params.body, confirm: true })
      ),
    },
    /** M8 E6-7: manual, read-only GitHub Issue import into the backlog. */
    importGithub: httpPost<ImportGithubIssuesResult, ImportGithubIssuesInput>('/api/task-sessions/import/github'),
    update: httpPatch<TaskBoardItem, { id: string; updates: UpdateTaskBoardInput }>(
      (params) => `/api/task-sessions/${encodeURIComponent(params.id)}/board`,
      (params) => params.updates
    ),
    review: httpPost<TaskBoardReviewResult, { id: string } & TaskBoardReviewInput>(
      (params) => `/api/task-sessions/${encodeURIComponent(params.id)}/review`,
      (params) =>
        params.comment === undefined
          ? { decision: params.decision }
          : { decision: params.decision, comment: params.comment }
    ),
    comments: {
      list: httpGet<TaskComment[], { id: string }>(
        (params) => `/api/task-sessions/${encodeURIComponent(params.id)}/comments`
      ),
      create: httpPost<TaskComment, { id: string; body: string }>(
        (params) => `/api/task-sessions/${encodeURIComponent(params.id)}/comments`,
        (params) => ({ body: params.body })
      ),
      edit: httpPatch<TaskComment, { id: string; comment_id: string; body: string }>(
        (params) =>
          `/api/task-sessions/${encodeURIComponent(params.id)}/comments/${encodeURIComponent(params.comment_id)}`,
        (params) => ({ body: params.body })
      ),
      /** WS: a comment or timeline event was appended (aioncore ≥ E6 WS). */
      created: wsEmitter<TaskCommentEvent>('task.comment.created'),
      /** WS: a comment was edited. */
      updated: wsEmitter<TaskCommentEvent>('task.comment.updated'),
    },
    /** WS: an item changed column/fields (PATCH /board or review). */
    updated: wsEmitter<TaskBoardUpdatedEvent>('task.board.updated'),
  },
  planningIsolation: httpGet<PlanningIsolation, { id: string }>(
    (params) => `/api/task-sessions/${encodeURIComponent(params.id)}/planning-isolation`
  ),
  /**
   * Copy-only reply drafts (aioncore #345): `GET /api/task-sessions/{id}/reply-drafts`.
   * Drafts are never sent. Older cores answer 404 (silenced; the UI hides the section).
   */
  listReplyDrafts: httpGet<CopyOnlyReplyDraftListResponse, { id: string }>(
    (params) => `/api/task-sessions/${encodeURIComponent(params.id)}/reply-drafts`,
    { silentStatuses: [404, 405] }
  ),
  /** Saves a copy-only draft (201). 400 empty body / `copy_only: false` / limits; 404 unknown task. */
  createReplyDraft: httpPost<CopyOnlyReplyDraft, { id: string } & CreateCopyOnlyReplyDraftRequest>(
    (params) => `/api/task-sessions/${encodeURIComponent(params.id)}/reply-drafts`,
    // Only contract fields; Core rejects unknown keys.
    ({ id: _id, ...body }) => body
  ),
  /** Discards one draft and returns it. 404 unknown task or draft. */
  deleteReplyDraft: httpDelete<CopyOnlyReplyDraft, { id: string; draft_id: string }>(
    (params) =>
      `/api/task-sessions/${encodeURIComponent(params.id)}/reply-drafts/${encodeURIComponent(params.draft_id)}`
  ),
  automaticPlan: httpPost<SubmitTaskArtifactResponse, { id: string; input: StartAutomaticPlanningInput }>(
    (params) => `/api/task-sessions/${encodeURIComponent(params.id)}/automatic-plan`,
    (params) => params.input
  ),
  update: httpPatch<TaskSession, { id: string; updates: UpdateTaskSessionInput }>(
    (params) => `/api/task-sessions/${encodeURIComponent(params.id)}`,
    (params) => params.updates
  ),
  artifact: {
    submit: httpPost<SubmitTaskArtifactResponse, { id: string; artifact: SubmitTaskArtifactInput }>(
      (params) => `/api/task-sessions/${encodeURIComponent(params.id)}/artifacts`,
      (params) => params.artifact
    ),
    list: httpGet<TaskArtifact[], { id: string }>(
      (params) => `/api/task-sessions/${encodeURIComponent(params.id)}/artifacts`
    ),
  },
  approval: {
    list: httpGet<TaskApproval[], { id: string }>(
      (params) => `/api/task-sessions/${encodeURIComponent(params.id)}/approvals`
    ),
    decide: httpPost<
      TaskApproval,
      {
        id: string;
        approval_id: string;
        decision: 'approve' | 'reject';
        artifact_id: string;
        artifact_hash: string;
        comment?: string;
      }
    >(
      (params) =>
        `/api/task-sessions/${encodeURIComponent(params.id)}/approvals/${encodeURIComponent(params.approval_id)}/decision`,
      (params) => ({
        decision: params.decision,
        artifact_id: params.artifact_id,
        artifact_hash: params.artifact_hash,
        comment: params.comment,
      })
    ),
  },
  /** M8 E9: an approval was raised or answered (desktop or a paired phone). */
  approvalChanged: wsEmitter<ITaskApprovalChangedEvent>('task.approval.changed'),
  execute: httpPost<TaskRun, { id: string; approval_id: string; artifact_id: string; artifact_hash: string }>(
    (params) => `/api/task-sessions/${encodeURIComponent(params.id)}/execute`,
    (params) => ({
      approval_id: params.approval_id,
      artifact_id: params.artifact_id,
      artifact_hash: params.artifact_hash,
    })
  ),
  /** Retry/timeout policy (aioncore ≥ M7 E5-5); older cores answer 404/405. */
  retryPolicy: {
    update: httpPut<TaskSession, { id: string } & TaskRetryPolicyInput>(
      (params) => `/api/task-sessions/${encodeURIComponent(params.id)}/retry-policy`,
      (params) => ({ max_attempts: params.max_attempts, timeout_ms: params.timeout_ms })
    ),
  },
  run: {
    list: httpGet<TaskRun[], { id: string }>((params) => `/api/task-sessions/${encodeURIComponent(params.id)}/runs`),
    review: httpGet<TaskReview, { id: string; run_id: string }>(
      (params) => `/api/task-sessions/${encodeURIComponent(params.id)}/runs/${encodeURIComponent(params.run_id)}/review`
    ),
    recordReviewFile: httpPost<TaskEvidence, { id: string; run_id: string; file: ChatFileRef }>(
      ({ id, run_id }) =>
        `/api/task-sessions/${encodeURIComponent(id)}/runs/${encodeURIComponent(run_id)}/review/files`,
      ({ file }) => ({ file })
    ),
    checkReviewFile: httpGet<TaskReviewFileCheck, { id: string; run_id: string; evidence_id: string }>(
      ({ id, run_id, evidence_id }) =>
        `/api/task-sessions/${encodeURIComponent(id)}/runs/${encodeURIComponent(run_id)}/review/files/${encodeURIComponent(evidence_id)}/check`
    ),
    previewReviewFile: httpGet<TaskReviewFilePreview, { id: string; run_id: string; evidence_id: string }>(
      ({ id, run_id, evidence_id }) =>
        `/api/task-sessions/${encodeURIComponent(id)}/runs/${encodeURIComponent(run_id)}/review/files/${encodeURIComponent(evidence_id)}/preview`
    ),
    /** Paged run replay (aioncore ≥ M7 E5-2); older cores answer 404. */
    replay: httpGet<TaskRunReplayPage, { id: string; run_id: string; after_sequence?: number; limit?: number }>(
      (params) => {
        const query = new URLSearchParams();
        if (params.after_sequence !== undefined) query.set('after_sequence', String(params.after_sequence));
        if (params.limit !== undefined) query.set('limit', String(params.limit));
        const qs = query.toString();
        return `/api/task-sessions/${encodeURIComponent(params.id)}/runs/${encodeURIComponent(params.run_id)}/replay${qs ? `?${qs}` : ''}`;
      }
    ),
  },
  acceptanceCriterion: {
    list: httpGet<AcceptanceCriterion[], { id: string }>(
      (params) => `/api/task-sessions/${encodeURIComponent(params.id)}/acceptance-criteria`
    ),
    verify: httpPatch<
      AcceptanceCriterion,
      {
        id: string;
        criterion_id: string;
        status: AcceptanceCriterionStatus;
        evidence: AcceptanceEvidence[];
      }
    >(
      (params) =>
        `/api/task-sessions/${encodeURIComponent(params.id)}/acceptance-criteria/${encodeURIComponent(params.criterion_id)}`,
      (params) => ({ status: params.status, evidence: params.evidence })
    ),
  },
};

export const runtime = {
  statusChanged: wsEmitter<IRuntimeStatusEvent>('runtime.statusChanged'),
};

// ---------------------------------------------------------------------------
// Project Explorer control plane — routed to /api/projects/* (HTTP; the data
// plane is the WS fs/* monitor). See explorer-stage3 HTTP contract.
// ---------------------------------------------------------------------------

export const project = {
  /** GET /api/projects/{id} → full project detail incl. all pe roots (entries). */
  get: httpGet<ProjectDetailDto, { project_id: string }>((p) => `/api/projects/${encodeURIComponent(p.project_id)}`),
  /**
   * POST /api/projects/{id}/folders → attach a folder, returns the single new (or,
   * for a subdir, the existing focused) entry. 409 `project_explorer_duplicate` /
   * `project_explorer_overlap` surface via BackendHttpError.code.
   */
  /**
   * POST /api/projects/{id}/resolve-ref → the strongest identity for a file.
   *
   * The explorer and a chat link describe the same file differently (`project` vs
   * `local`), so anything keyed on the ref — tab identity, change subscriptions —
   * would otherwise treat one file as two. This resolves a local path that lives
   * under one of the project's roots into its project form.
   *
   * Always answers with a usable ref: `project` and `upload` come back untouched,
   * and a path outside every root — or one that does not exist — is echoed back
   * rather than raising, so a caller mid-way through opening a missing file still
   * has something to render with. `upgraded` says whether it changed.
   *
   * The comparison stays server-side because case folding is a compile-time
   * platform decision; comparing path strings here would miss matches on macOS and
   * merge distinct files on Linux.
   */
  resolveRef: httpPost<{ file: ChatFileRef; upgraded: boolean }, { project_id: string; file: ChatFileRef }>(
    (p) => `/api/projects/${encodeURIComponent(p.project_id)}/resolve-ref`,
    (p) => ({ file: p.file })
  ),
  attachFolder: httpPost<ProjectEntryDto, { project_id: string } & AttachFolderRequest>(
    (p) => `/api/projects/${encodeURIComponent(p.project_id)}/folders`,
    (p) => (p.display_name ? { uri: p.uri, display_name: p.display_name } : { uri: p.uri })
  ),
  /** DELETE /api/projects/{id}/folders/{pe_id} → 204. Workspace entry is immutable (backend rejects). */
  removeFolder: httpDelete<void, { project_id: string; pe_id: string }>(
    (p) => `/api/projects/${encodeURIComponent(p.project_id)}/folders/${encodeURIComponent(p.pe_id)}`
  ),
};

// ---------------------------------------------------------------------------
// CDP status / config types (used by application, stays IPC)
// ---------------------------------------------------------------------------

export interface ICdpStatus {
  enabled: boolean;
  port: number | null;
  startupEnabled: boolean;
  configEnabled: boolean;
  isDevMode: boolean;
}

export interface ICdpConfig {
  enabled?: boolean;
  port?: number;
}

export type RuntimeStatusScopeKind = 'conversation' | 'mcp' | 'custom_agent';
export type RuntimeResourceKind = 'node' | 'acp_tool';
export type RuntimeStatusPhase = 'waiting_for_lock' | 'downloading' | 'extracting' | 'validating' | 'ready' | 'failed';
export type RuntimeFailureKind =
  | 'timeout'
  | 'download_failed'
  | 'http_status'
  | 'checksum_mismatch'
  | 'validation_failed'
  | 'unsupported_platform'
  | 'bundled_resource_missing'
  | 'bundled_resource_invalid'
  | 'activation_io_failed'
  | 'unknown';

export interface IRuntimeStatusScope {
  kind: RuntimeStatusScopeKind;
  id: string;
}

export interface IRuntimeStatusEvent {
  resource: RuntimeResourceKind;
  resource_id?: string;
  scope: IRuntimeStatusScope;
  phase: RuntimeStatusPhase;
  failure_kind?: RuntimeFailureKind;
  message?: string;
  status_code?: number;
}

export interface IStartOnBootStatus {
  supported: boolean;
  enabled: boolean;
  isPackaged: boolean;
  platform: string;
}

/** Hardware acceleration / GPU recovery status — see process/utils/gpuRecovery */
export type IGpuOverride = 'force-on' | 'force-off';

export interface IGpuStatus {
  /** User-set override; null means follow auto-recovery */
  userOverride: IGpuOverride | null;
  /** Whether auto-recovery has disabled hardware acceleration after repeated crashes */
  autoDisabled: boolean;
  crashCount: number;
  lastCrashAt: number | null;
}

export interface IAppRestartResult {
  restarted: boolean;
  manualRestartRequired: boolean;
  reason?: 'dev-mode';
}

export type CrashRecoveryState = {
  detected: boolean;
  occurredAt?: number;
  previousAppVersion?: string;
  reportId?: string;
  safeMode: boolean;
};

export type IRendererLogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface IRendererLogEntry {
  level: IRendererLogLevel;
  tag: string;
  message: string;
  data?: unknown;
}

export type LarkCliStatus = {
  bundledVersion: string | null;
  currentVersion: string | null;
  latestVersion?: string;
  source: 'managed' | 'bundled';
  supported: boolean;
  updateAvailable: boolean;
};

// ---------------------------------------------------------------------------
// Application — stays IPC (Electron-native)
// ---------------------------------------------------------------------------

export const application = {
  restart: bridge.buildProvider<IAppRestartResult, void>('restart-app'),
  getCrashRecoveryState: bridge.buildProvider<CrashRecoveryState, void>('app.crash-recovery.get-state'),
  dismissCrashRecovery: bridge.buildProvider<void, { reportId: string }>('app.crash-recovery.dismiss'),
  openCrashReports: bridge.buildProvider<void, void>('app.crash-recovery.open-reports'),
  restartInSafeMode: bridge.buildProvider<IAppRestartResult, void>('app.crash-recovery.restart-safe-mode'),
  openDevTools: bridge.buildProvider<boolean, void>('open-dev-tools'),
  isDevToolsOpened: bridge.buildProvider<boolean, void>('is-dev-tools-opened'),
  /** M8 E12-6: desktop keychain mirror state of the storage-encryption root (desktop only). */
  getEncryptionRootStatus: bridge.buildProvider<EncryptionRootStatus, void>('app.encryption-root.get-status'),
  systemInfo: withResponseMap(
    httpGet<{ cache_dir: string; work_dir: string; log_dir: string; platform: string; arch: string }, void>(
      '/api/system/info'
    ),
    (raw) => ({
      cacheDir: raw.cache_dir,
      workDir: raw.work_dir,
      logDir: raw.log_dir,
      platform: raw.platform,
      arch: raw.arch,
    })
  ),
  getPath: bridge.buildProvider<string, { name: 'desktop' | 'home' | 'downloads' }>('app.get-path'),
  // Electron-local: copies cache dir + persists to ProcessEnv, paired with restart.
  // The backend reads CSBU_WORKMATE_*_DIR env vars on boot, so it does not own this config.
  updateSystemInfo: bridge.buildProvider<void, { cacheDir: string; workDir: string; logDir?: string }>(
    'update-system-info'
  ),
  getZoomFactor: bridge.buildProvider<number, void>('app.get-zoom-factor'),
  setZoomFactor: bridge.buildProvider<number, { factor: number }>('app.set-zoom-factor'),
  getCdpStatus: bridge.buildProvider<IBridgeResponse<ICdpStatus>, void>('app.get-cdp-status'),
  updateCdpConfig: bridge.buildProvider<IBridgeResponse<ICdpConfig>, Partial<ICdpConfig>>('app.update-cdp-config'),
  /**
   * 清空应用内浏览器的登录态与缓存（cookie / localStorage / 缓存）。
   * 登录态是全局共享的，所以这是唯一的"退出所有网站登录"入口。
   *
   * Clear the in-app browser's sign-in state and cache (cookies / localStorage /
   * caches). Sign-in state is globally shared, so this is the only way to sign out
   * of every site the agent or user logged into.
   */
  clearBrowserData: bridge.buildProvider<IBridgeResponse<void>, void>('app.clear-browser-data'),
  /**
   * 渲染进程把侧边浏览器 webview 的 webContents id 报给主进程，用于把单目标 CDP 通道
   * 附加到它。
   *
   * 为什么必须由渲染进程报：webview 的句柄只存在于渲染进程（webviewRef），主进程无法
   * 凭空知道哪个 webContents 是「侧边浏览器」。主进程会校验 getType() === 'webview'，
   * 所以即使这个通道被误用也无法拿主窗口去附加。
   *
   * The renderer reports the in-app browser webview's webContents id so the single-target
   * CDP bridge can attach to it. It must come from the renderer because the webview handle
   * only exists there (webviewRef); main cannot otherwise tell which WebContents is the
   * in-app browser. Main validates getType() === 'webview', so even a misused call cannot
   * attach to the main window.
   */
  reportBrowserWebContentsId: bridge.buildProvider<IBridgeResponse<void>, { webContentsId: number }>(
    'app.report-browser-webcontents-id'
  ),
  getStartOnBootStatus: bridge.buildProvider<IBridgeResponse<IStartOnBootStatus>, void>('app.get-start-on-boot-status'),
  setStartOnBoot: bridge.buildProvider<IBridgeResponse<IStartOnBootStatus>, { enabled: boolean }>(
    'app.set-start-on-boot'
  ),
  getGpuStatus: bridge.buildProvider<IBridgeResponse<IGpuStatus>, void>('app.get-gpu-status'),
  setGpuOverride: bridge.buildProvider<IBridgeResponse<IGpuStatus>, { override: IGpuOverride | null }>(
    'app.set-gpu-override'
  ),
  writeRendererLog: bridge.buildProvider<void, IRendererLogEntry>('app.write-renderer-log'),
  logStream: bridge.buildEmitter<{ level: 'log' | 'warn' | 'error'; tag: string; message: string; data?: unknown }>(
    'app.log-stream'
  ),
  devToolsStateChanged: bridge.buildEmitter<{ isOpen: boolean }>('app.devtools-state-changed'),
};

export const larkCli = {
  status: bridge.buildProvider<IBridgeResponse<LarkCliStatus>, void>('lark-cli.status'),
  check: bridge.buildProvider<IBridgeResponse<LarkCliStatus>, void>('lark-cli.check'),
  install: bridge.buildProvider<IBridgeResponse<LarkCliStatus>, { version: string }>('lark-cli.install'),
  restoreBundled: bridge.buildProvider<IBridgeResponse<LarkCliStatus>, void>('lark-cli.restore-bundled'),
};

// ---------------------------------------------------------------------------
// Update — stays IPC (Electron-native auto-updater)
// ---------------------------------------------------------------------------

export const update = {
  open: bridge.buildEmitter<{ source?: 'menu' | 'about' | 'tray' }>('update.open'),
  check: bridge.buildProvider<IBridgeResponse<UpdateCheckResult>, UpdateCheckRequest>('update.check'),
  consumeInstallerLastFailure: bridge.buildProvider<IBridgeResponse<InstallerLastFailureMarker | null>, void>(
    'update.installer-last-failure.consume'
  ),
  download: bridge.buildProvider<IBridgeResponse<UpdateDownloadResult>, UpdateDownloadRequest>('update.download'),
  cancelDownload: bridge.buildProvider<IBridgeResponse, UpdateDownloadCancelRequest>('update.download.cancel'),
  downloadProgress: bridge.buildEmitter<UpdateDownloadProgressEvent>('update.download.progress'),
};

export const autoUpdate = {
  check: bridge.buildProvider<
    IBridgeResponse<{ updateInfo?: { version: string; releaseDate?: string; releaseNotes?: string } }>,
    { includePrerelease?: boolean }
  >('auto-update.check'),
  restoreDownloaded: bridge.buildProvider<IBridgeResponse<AutoUpdateReadyResult>, void>(
    'auto-update.restore-downloaded'
  ),
  download: bridge.buildProvider<IBridgeResponse, void>('auto-update.download'),
  cancelDownload: bridge.buildProvider<IBridgeResponse, void>('auto-update.download.cancel'),
  quitAndInstall: bridge.buildProvider<void, void>('auto-update.quit-and-install'),
  status: bridge.buildEmitter<AutoUpdateStatus>('auto-update.status'),
};

// ---------------------------------------------------------------------------
// Dialog — native IPC picker on Electron, server-side picker on WebUI
// ---------------------------------------------------------------------------

export type ShowOpenOptions =
  | { defaultPath?: string; properties?: OpenDialogOptions['properties']; filters?: OpenDialogOptions['filters'] }
  | undefined;

export type ShowOpenHandler = (options: ShowOpenOptions) => Promise<string[] | undefined>;

/**
 * `show-open` is an Electron-only IPC channel: on WebUI the bridge speaks over a
 * WebSocket whose server side has no provider for it, so an invoke would hang
 * forever with no rejection — every directory/file picker silently does nothing.
 *
 * The renderer registers a server-side picker here during startup. Electron is
 * unaffected: `window.electronAPI` is present there, so the native dialog wins.
 */
let webShowOpenHandler: ShowOpenHandler | null = null;

export const registerWebShowOpenHandler = (handler: ShowOpenHandler | null): void => {
  webShowOpenHandler = handler;
};

const nativeShowOpen = bridge.buildProvider<string[] | undefined, ShowOpenOptions>('show-open');

/** Detect Electron at call time because this adapter is shared by Electron and WebUI renderers. */
const isElectronRenderer = (): boolean =>
  typeof window !== 'undefined' && Boolean((window as { electronAPI?: unknown }).electronAPI);

export const dialog = {
  showOpen: {
    provider: nativeShowOpen.provider,
    invoke: ((options?: ShowOpenOptions) => {
      if (!isElectronRenderer() && webShowOpenHandler) {
        return webShowOpenHandler(options);
      }
      return nativeShowOpen.invoke(options);
    }) as typeof nativeShowOpen.invoke,
  },
};

// ---------------------------------------------------------------------------
// File System — routed to /api/fs/* and /api/skills/*
// ---------------------------------------------------------------------------

export type SkillFileNode = {
  name: string;
  relativePath: string;
  type: 'directory' | 'file';
  children?: SkillFileNode[];
};

export type SkillRegistryOrigin = {
  registry_key: string;
  namespace: string;
  slug: string;
  installed_version: string;
};

export type OfficialSkillVersion = {
  id: number;
  version: string;
  status: string;
};

export type OfficialSkillSummary = {
  id: number;
  namespace: string;
  slug: string;
  display_name: string;
  summary: string;
  owner_display_name?: string;
  download_count: number;
  star_count: number;
  updated_at: string;
  published_version: OfficialSkillVersion;
  install_status: 'not_installed' | 'installed' | 'update_available' | 'unavailable';
  installed_version?: string;
  installed_skill_name?: string;
};

export type OfficialSkillDetail = OfficialSkillSummary & {
  labels: string[];
};

export type OfficialSkillFile = {
  id: number;
  file_path: string;
  file_size: number;
  content_type?: string;
  sha256: string;
};

// Keep both transports available: Electron owns dedicated skill-file IPC channels,
// while WebUI must use the backend's workspace-scoped filesystem endpoints.
const webListSkillFiles = httpPost<RawSkillFileNode[], { dir: string; root: string }>('/api/fs/dir');
const webReadSkillFile = httpPost<string | null, { path: string; workspace: string }>('/api/fs/read');
const nativeListSkillFiles = bridge.buildProvider<SkillFileNode[], { skill_location: string }>('skills.files.list');
const nativeReadSkillFile = bridge.buildProvider<string, { skill_location: string; relative_path: string }>(
  'skills.files.read'
);

/** Raw metadata as the backend serializes it (snake_case). */
type RawFileMetadata = {
  name: string;
  path: string;
  size: number;
  type: string;
  last_modified: number;
  is_directory?: boolean;
};

/** Map backend snake_case metadata to the camelCase {@link IFileMetadata}. */
function fromBackendFileMetadata(raw: RawFileMetadata): IFileMetadata {
  return {
    name: raw.name,
    path: raw.path,
    size: raw.size,
    type: raw.type,
    lastModified: raw.last_modified,
    isDirectory: raw.is_directory,
  };
}

export const fs = {
  getFilesByDir: httpPost<Array<IDirOrFile>, { dir: string; root: string }>('/api/fs/dir'),
  // Reveal a project-scoped entry in the OS file manager (Finder/Explorer).
  // The backend resolves the pe-ref to an absolute path (resolve_reference) and
  // calls shell.showItemInFolder — the front end never builds the absolute path
  // (avoids the Windows verbatim `\\?\` pitfall). Electron-only at the call site.
  reveal: httpPost<void, { pe_id: string; relative_path: string }>('/api/fs/reveal'),
  // Copy a project-scoped entry's absolute device path to the OS clipboard, for
  // the Explorer "copy absolute path" action. Mirrors reveal: the backend resolves
  // the path AND writes the clipboard itself, returning void — the front end never
  // receives the absolute path. Electron desktop-only (a remote WebUI must not use
  // it). Errors come back as codes only, never a message containing a path.
  copyAbsolutePath: httpPost<void, { pe_id: string; relative_path: string }>('/api/fs/copy-absolute-path'),
  // Open a file in the OS default application, addressed by ChatFileRef so it
  // works for all three ref kinds (project / local / upload). The backend
  // resolves the ref and shells out; the front end never receives an absolute
  // path — errors come back as codes only (FILE_NOT_FOUND / REVEAL_FAILED /
  // INTERNAL_ERROR), never a message containing a path. This is the escape hatch
  // for tabs that cannot be previewed (oversized, unsupported), including
  // explorer-opened files that deliberately carry no file_path.
  openSystem: httpPost<void, { file: ChatFileRef }>('/api/fs/open-system'),
  listWorkspaceFiles: withResponseMap(
    httpPost<Array<RawWorkspaceFlatFile>, { root: string }>('/api/fs/list'),
    fromBackendWorkspaceFlatFiles
  ),
  getImageBase64: httpPost<string | null, { path: string; workspace?: string }>('/api/fs/image-base64'),
  fetchRemoteImage: httpPost<string, { url: string }>('/api/fs/fetch-remote-image'),
  readFile: httpPost<string | null, { path: string; workspace?: string }>('/api/fs/read'),
  writeFile: httpPost<boolean, { path: string; data: string; workspace?: string }>('/api/fs/write'),
  getFileMetadata: httpPost<IFileMetadata, { path: string; workspace?: string }>('/api/fs/metadata'),
  // ── ChatFileRef content endpoints (PR-2: preview I/O by ref identity) ──────
  // Read a file addressed by ChatFileRef; `encoding` selects text (utf8) vs image
  // data URL (dataurl) vs raw base64. Backend: POST /api/fs/content → String.
  readContent: httpPost<string, { file: ChatFileRef; encoding: ContentEncoding }>('/api/fs/content'),
  // Write a file addressed by ChatFileRef. Optimistic concurrency: when `ifMatch`
  // (last-known mtime ms) is set it travels as the `If-Match` header, and a stale
  // value yields 409 Conflict (surfaced as BackendHttpError.status). PUT /api/fs/content.
  writeContent: httpPut<boolean, { file: ChatFileRef; data: string; ifMatch?: number }>(
    '/api/fs/content',
    ({ file, data }) => ({ file, data }),
    ({ ifMatch }) => (ifMatch != null ? { 'If-Match': String(ifMatch) } : undefined)
  ),
  // Metadata for a ChatFileRef-addressed file; backend snake_case is mapped to the
  // camelCase IFileMetadata the preview layer reads. POST /api/fs/content/metadata.
  getContentMetadata: withResponseMap(
    httpPost<RawFileMetadata, { file: ChatFileRef }>('/api/fs/content/metadata'),
    fromBackendFileMetadata
  ),
  // Import OS files into a project entry's directory (A-paste). `target` is the
  // drop-target pe + relative dir ('' = its root). Name conflicts are reported in
  // `failed_files` (not overwritten); directories are rejected there this round.
  copyFilesToProject: httpPost<
    { copied_files: string[]; failed_files: Array<{ path: string; reason: string }> },
    { file_paths: string[]; target: { pe_id: string; relative_path: string }; source_root?: string }
  >('/api/fs/copy'),
  readBuiltinRule: httpPost<string, { file_name: string }>('/api/skills/builtin-rule'),
  readBuiltinSkill: httpPost<string, { file_name: string }>('/api/skills/builtin-skill'),
  readAssistantRule: httpPost<string, { assistant_id: string; locale?: string }>('/api/skills/assistant-rule/read'),
  writeAssistantRule: httpPost<boolean, { assistant_id: string; content: string; locale?: string }>(
    '/api/skills/assistant-rule/write'
  ),
  deleteAssistantRule: httpDelete<boolean, { assistant_id: string }>(
    (p) => `/api/skills/assistant-rule/${p.assistant_id}`
  ),
  listAvailableSkills: httpGet<
    Array<{
      name: string;
      description: string;
      location: string;
      relative_location?: string;
      is_auto_inject: boolean;
      is_custom: boolean;
      source: 'builtin' | 'custom' | 'cron' | 'extension';
      registry_origin?: SkillRegistryOrigin;
      /** M8 E10: DB id for source/version APIs; absent on older Core and disk-scan fallbacks. */
      skill_id?: string;
      /** M8 E10-5: published to the team by another user (usable, read-only). */
      team_shared?: boolean;
    }>,
    void
  >('/api/skills'),
  materializeSkillsForAgent: httpPost<
    { skills: Array<{ name: string; source_path: string }> },
    { conversation_id: string; skills: string[] }
  >('/api/skills/materialize-for-agent'),
  readSkillInfo: httpPost<{ name: string; description: string }, { skill_path: string }>('/api/skills/info'),
  importSkill: httpPost<
    {
      skill_name: string;
      skill_names?: string[];
      failed?: Array<{
        source_name: string;
        code: string;
        error_path?: string;
        actual_bytes?: number;
        limit_bytes?: number;
        line?: number;
        column?: number;
      }>;
    },
    { skill_path: string }
  >('/api/skills/import'),
  scanForSkills: httpPost<Array<{ name: string; description: string; path: string }>, { folder_path: string }>(
    '/api/skills/scan'
  ),
  detectCommonSkillPaths: httpGet<Array<{ name: string; path: string }>, void>('/api/skills/detect-paths'),
  // M8 E10: skill sources / versions / script review gate (aioncore #187).
  listPendingSkillReviews: httpGet<SkillGovernance[], void>('/api/skills/reviews/pending'),
  importSkillsFromSource: httpPost<{ imported: SkillSourceSyncResult[] }, SkillSourceImportRequest>(
    '/api/skills/sources/import'
  ),
  getSkillSourceDetail: httpGet<SkillSourceDetail, { skill_id: string }>(
    (p) => `/api/skills/id/${encodeURIComponent(p.skill_id)}/source`
  ),
  refreshSkillFromSource: httpPost<SkillSourceSyncResult, { skill_id: string }>(
    (p) => `/api/skills/id/${encodeURIComponent(p.skill_id)}/refresh`,
    () => ({})
  ),
  // M8 E10-3 (aioncore #220): compare two stored versions / restore one as a new version.
  diffSkillVersions: httpGet<SkillVersionDiff, { skill_id: string; from: number; to: number }>(
    (p) => `/api/skills/id/${encodeURIComponent(p.skill_id)}/versions/${p.from}/diff/${p.to}`
  ),
  restoreSkillVersion: httpPost<SkillRestoreResult, { skill_id: string; version_no: number }>(
    (p) => `/api/skills/id/${encodeURIComponent(p.skill_id)}/versions/${p.version_no}/restore`,
    () => ({})
  ),
  // M8 E10-5: installation team skill library (multi-user role modes only).
  getTeamSkillLibrary: httpGet<TeamSkillLibrary, void>('/api/skills/team'),
  setSkillVisibility: httpPut<SkillGovernance, { skill_id: string; visibility: 'private' | 'team' }>(
    (p) => `/api/skills/id/${encodeURIComponent(p.skill_id)}/visibility`,
    (p) => ({ visibility: p.visibility })
  ),
  copyTeamSkillToPrivate: httpPost<SkillSourceSyncResult, { skill_id: string }>(
    (p) => `/api/skills/id/${encodeURIComponent(p.skill_id)}/copy-to-private`,
    () => ({})
  ),
  reviewSkill: httpPost<SkillGovernance, { skill_id: string; decision: SkillReviewDecision }>(
    (p) => `/api/skills/id/${encodeURIComponent(p.skill_id)}/review`,
    (p) => ({ decision: p.decision })
  ),
  detectAndCountExternalSkills: httpGet<
    Array<{
      name: string;
      path: string;
      source: string;
      skills: Array<{ name: string; description: string; path: string }>;
    }>,
    void
  >('/api/skills/detect-external'),
  importSkills: httpPost<
    {
      skill_name: string;
      skill_names?: string[];
      failed?: Array<{
        source_name: string;
        code: string;
        error_path?: string;
        actual_bytes?: number;
        limit_bytes?: number;
        line?: number;
        column?: number;
      }>;
    },
    { skill_path: string }
  >('/api/skills/import'),
  listSkillImportHistory: httpGet<
    Array<{
      id: string;
      operation_id: string;
      source_label: string;
      source_path?: string;
      source_name: string;
      skill_id?: string;
      skill_name?: string;
      status: string;
      error_code?: string;
      error_path?: string;
      actual_bytes?: number;
      limit_bytes?: number;
      line?: number;
      column?: number;
      created_at: number;
    }>,
    void
  >('/api/skills/import-history'),
  getSkillImportLimits: httpGet<{ max_file_bytes: number; max_total_bytes: number }, void>('/api/skills/import-limits'),
  deleteSkill: httpDelete<void, { skill_name: string }>((p) => `/api/skills/${p.skill_name}`),
  searchOfficialSkills: httpGet<
    { items: OfficialSkillSummary[]; total: number; page: number; size: number },
    { q: string; sort: 'newest' | 'downloads' | 'stars' | 'relevance'; page: number; size: number }
  >((p) => `/api/skill-registry/skills?q=${encodeURIComponent(p.q)}&sort=${p.sort}&page=${p.page}&size=${p.size}`),
  getOfficialSkill: httpGet<OfficialSkillDetail, { namespace: string; slug: string }>(
    (p) => `/api/skill-registry/skills/${encodeURIComponent(p.namespace)}/${encodeURIComponent(p.slug)}`
  ),
  listOfficialSkillFiles: httpGet<OfficialSkillFile[], { namespace: string; slug: string; version: string }>(
    (p) =>
      `/api/skill-registry/skills/${encodeURIComponent(p.namespace)}/${encodeURIComponent(p.slug)}/versions/${encodeURIComponent(p.version)}/files`
  ),
  installOfficialSkill: httpPost<
    { skill_name: string; namespace: string; slug: string; installed_version: string },
    { namespace: string; slug: string; version: string }
  >('/api/skill-registry/installations'),
  listOfficialSkillUpdates: httpGet<OfficialSkillSummary[], void>('/api/skill-registry/installations/updates'),
  updateOfficialSkill: httpPut<
    { skill_name: string; namespace: string; slug: string; installed_version: string },
    { namespace: string; slug: string; version: string }
  >(
    (p) => `/api/skill-registry/installations/${encodeURIComponent(p.namespace)}/${encodeURIComponent(p.slug)}`,
    (p) => ({ version: p.version })
  ),
  getSkillPaths: httpGet<{ user_skills_dir: string; builtin_skills_dir: string }, void>('/api/skills/paths'),
  getCustomExternalPaths: httpGet<Array<{ name: string; path: string }>, void>('/api/skills/external-paths'),
  addCustomExternalPath: httpPost<void, { name: string; path: string }>('/api/skills/external-paths'),
  removeCustomExternalPath: httpDelete<void, { path: string }>(
    (p) => `/api/skills/external-paths?path=${encodeURIComponent(p.path)}`
  ),
  enableSkillsMarket: httpPost<void, void>('/api/skills/market/enable'),
  disableSkillsMarket: httpPost<void, void>('/api/skills/market/disable'),
  listSkillFiles: {
    provider: nativeListSkillFiles.provider,
    invoke: async ({ skill_location }: { skill_location: string }) => {
      if (isElectronRenderer()) return nativeListSkillFiles.invoke({ skill_location });

      // The generic WebUI directory endpoint returns backend-shaped nodes, so
      // normalize them to the same contract consumed from native IPC.
      const root = resolveWebSkillRoot(skill_location);
      const nodes = await webListSkillFiles.invoke({ dir: root, root });
      return fromBackendSkillFileNodes(nodes);
    },
  },
  readSkillFile: {
    provider: nativeReadSkillFile.provider,
    invoke: async ({ skill_location, relative_path }: { skill_location: string; relative_path: string }) => {
      if (isElectronRenderer()) return nativeReadSkillFile.invoke({ skill_location, relative_path });
      const content = await webReadSkillFile.invoke(resolveWebSkillFile(skill_location, relative_path));
      if (content === null) throw new Error('Skill file could not be read');
      return content;
    },
  },
};

// ---------------------------------------------------------------------------
// File Watch — routed to /api/fs/watch/*
// ---------------------------------------------------------------------------

// Note for whoever next compares a watch event's path against a local one: the
// workspace Office watch removed here carried the repo's only macOS
// `/private/var` → `/var` (and `/private/tmp` → `/tmp`) normalizer. macOS reports
// watch events under the `/private` symlink while a workspace path usually is not,
// so a naive string comparison silently never matches on that platform. The fold
// survives as `normalizeWatchPath` in `renderer/utils/workspace/workspace.ts` —
// use it on both sides of the comparison.

// File streaming updates (real-time content push when agent writes)
export const fileStream = {
  contentUpdate: wsEmitter<{
    file_path: string;
    content: string;
    workspace: string;
    relative_path: string;
    operation: 'write' | 'delete';
  }>('fileStream.contentUpdate'),
};

// ---------------------------------------------------------------------------
// Google Auth — stubbed (Electron-native OAuth flow)
// ---------------------------------------------------------------------------

export const googleAuth = {
  status: stubProvider<IBridgeResponse<{ account: string }>, { proxy?: string }>('googleAuth.status', {
    success: false,
    msg: 'Google Auth not available in backend mode',
  }),
};

// ---------------------------------------------------------------------------
// Google subscription status (Google OAuth provider path, used by aionrs)
// ---------------------------------------------------------------------------

export const google = {
  subscriptionStatus: httpGet<
    { isSubscriber: boolean; tier?: string; lastChecked: number; message?: string },
    { proxy?: string }
  >('/api/google/subscription-status'),
};

// ---------------------------------------------------------------------------
// Bedrock connection test
// ---------------------------------------------------------------------------

export const bedrock = {
  testConnection: httpPost<
    { msg?: string },
    {
      bedrock_config: {
        auth_method: 'accessKey' | 'profile';
        region: string;
        access_key_id?: string;
        secret_access_key?: string;
        profile?: string;
      };
    }
  >('/api/bedrock/test-connection'),
};

// ---------------------------------------------------------------------------
// Mode (Provider management) — routed to /api/providers/*
// ---------------------------------------------------------------------------

export const mode = {
  listProviders: httpGet<IProvider[], void>('/api/providers'),
  createProvider: httpPost<IProvider, CreateProviderRequest>('/api/providers'),
  updateProvider: httpPut<IProvider, { id: string } & UpdateProviderRequest>(
    (p) => `/api/providers/${p.id}`,
    (p) => {
      const { id: _id, ...body } = p;
      return body;
    }
  ),
  deleteProvider: httpDelete<void, { id: string }>((p) => `/api/providers/${p.id}`),
  fetchProviderModels: httpPost<FetchModelsResponse, { id: string; try_fix?: boolean }>(
    (p) => `/api/providers/${p.id}/models`,
    (p) => ({ try_fix: p.try_fix })
  ),
  /**
   * Pre-create form preview — anonymous fetch-models (T1b).
   * Takes credentials in the body, no provider row required. Used by
   * AddPlatformModal / EditModeModal / ApiKeyEditorModal while the
   * dropdown is still being populated.
   */
  fetchModelList: httpPost<FetchModelsResponse, FetchModelsAnonymousRequest>('/api/providers/fetch-models'),
  detectProtocol: httpPost<ProtocolDetectionResponse, ProtocolDetectionRequest>('/api/providers/detect-protocol'),
};

// ---------------------------------------------------------------------------
// Unified AI Provider Accounts — routed to /api/provider-accounts/*
// ---------------------------------------------------------------------------

export const providerAccounts = {
  // Older Core builds answer 404/405/501; callers hide the feature, so keep the console quiet.
  list: httpGet<ProviderAccountsListResponse, void>('/api/provider-accounts', {
    silentStatuses: [404, 405, 501],
  }),
  create: httpPost<ProviderAccountView, CreateProviderAccountRequest>('/api/provider-accounts'),
  update: httpPatch<ProviderAccountView, { id: string } & UpdateProviderAccountRequest>(
    (p) => `/api/provider-accounts/${encodeURIComponent(p.id)}`,
    (p) => ({ label: p.label })
  ),
  remove: httpDelete<void, DeleteProviderAccountParams>(
    (p) => `/api/provider-accounts/${encodeURIComponent(p.id)}${p.delete_provider ? '?delete_provider=true' : ''}`
  ),
  refresh: httpPost<ProviderAccountView, { id: string }>(
    (p) => `/api/provider-accounts/${encodeURIComponent(p.id)}/refresh`,
    () => undefined
  ),
  activate: httpPost<ActivateProviderAccountResponse, { id: string }>(
    (p) => `/api/provider-accounts/${encodeURIComponent(p.id)}/activate`,
    () => undefined
  ),
  login: httpPost<ProviderAccountLoginResponse, { id: string }>(
    (p) => `/api/provider-accounts/${encodeURIComponent(p.id)}/login`,
    () => undefined
  ),
  cancelLogin: httpPost<ProviderAccountView, { id: string }>(
    (p) => `/api/provider-accounts/${encodeURIComponent(p.id)}/login/cancel`,
    () => undefined
  ),
  logout: httpPost<ProviderAccountView, { id: string }>(
    (p) => `/api/provider-accounts/${encodeURIComponent(p.id)}/logout`,
    () => undefined
  ),
  test: httpPost<TestProviderAccountResponse, { id: string; model?: string }>(
    (p) => `/api/provider-accounts/${encodeURIComponent(p.id)}/test`,
    (p) => (p.model ? { model: p.model } : {})
  ),
  // Core #337 policy endpoint; older Core builds answer 404/405/501.
  updatePolicy: httpPatch<ProviderAccountPolicyView, { provider: string; auto_switch_on_quota_exhausted: boolean }>(
    (p) => `/api/provider-accounts/providers/${encodeURIComponent(p.provider)}/policy`,
    (p) => ({ auto_switch_on_quota_exhausted: p.auto_switch_on_quota_exhausted }),
    { silentStatuses: [404, 405, 501] }
  ),
};

// ---------------------------------------------------------------------------
// ACP Conversation — routed to /api/agents/* + conversation routes
// ---------------------------------------------------------------------------

export const acpConversation = {
  sendMessage: conversation.sendMessage,
  responseStream: conversation.responseStream,
  /** Management view used by Agent settings. */
  getManagedAgents: withResponseMap(
    httpGet<import('@/renderer/utils/model/agentTypes').ManagedAgent[], void>('/api/agents/management'),
    (agents) => agents.map(normalizeAgentBranding)
  ),
  getCodexAccount: httpGet<import('@/renderer/utils/model/agentTypes').CodexAccountView, void>(
    '/api/agents/codex/account'
  ),
  refreshCodexAccount: httpPost<import('@/renderer/utils/model/agentTypes').CodexAccountView, void>(
    '/api/agents/codex/account/refresh'
  ),
  startCodexLogin: httpPost<import('@/renderer/utils/model/agentTypes').CodexLoginStartResponse, void>(
    '/api/agents/codex/account/login'
  ),
  cancelCodexLogin: httpPost<import('@/renderer/utils/model/agentTypes').CodexAccountView, void>(
    '/api/agents/codex/account/login/cancel'
  ),
  logoutCodexAccount: httpPost<import('@/renderer/utils/model/agentTypes').CodexAccountView, void>(
    '/api/agents/codex/account/logout'
  ),
  getAgentOverrides: httpGet<
    { command_override?: string; env_override: { name: string; value: string }[] },
    { id: string }
  >((p) => `/api/agents/${encodeURIComponent(p.id)}/overrides`),
  setAgentOverrides: httpPut<
    import('@/renderer/utils/model/agentTypes').ManagedAgent,
    { id: string; command_override?: string | null; env_override?: { name: string; value: string }[] }
  >(
    (p) => `/api/agents/${encodeURIComponent(p.id)}/overrides`,
    (p) => ({ command_override: p.command_override, env_override: p.env_override })
  ),
  refreshCustomAgents: httpPost<void, void>('/api/agents/refresh'),
  testCustomAgent: httpPost<
    { step: 'success' } | { step: 'fail_cli'; error: string } | { step: 'fail_acp'; error: string },
    { command: string; acp_args?: string[]; env?: Record<string, string>; runtime_scope_id?: string }
  >('/api/agents/custom/try-connect'),
  createCustomAgent: httpPost<
    AgentMetadata,
    {
      name: string;
      command: string;
      icon?: string;
      args?: string[];
      env?: Array<{ name: string; value: string; description?: string }>;
      advanced?: {
        yolo_id?: string;
        native_skills_dirs?: string[];
        behavior_policy?: { supports_side_question?: boolean };
        description?: string;
      };
    }
  >('/api/agents/custom'),
  updateCustomAgent: httpPut<
    AgentMetadata,
    {
      id: string;
      name: string;
      command: string;
      icon?: string;
      args?: string[];
      env?: Array<{ name: string; value: string; description?: string }>;
      advanced?: {
        yolo_id?: string;
        native_skills_dirs?: string[];
        behavior_policy?: { supports_side_question?: boolean };
        description?: string;
      };
    }
  >(
    (p) => `/api/agents/custom/${p.id}`,
    (p) => {
      const { id: _id, ...rest } = p;
      return rest;
    }
  ),
  deleteCustomAgent: httpDelete<{ deleted: boolean }, { id: string }>((p) => `/api/agents/custom/${p.id}`),
  setAgentEnabled: httpPatch<AgentMetadata, { id: string; enabled: boolean }>(
    (p) => `/api/agents/${p.id}/enabled`,
    (p) => ({ enabled: p.enabled })
  ),
  checkManagedAgentHealthById: httpPost<import('@/renderer/utils/model/agentTypes').ManagedAgent, { id: string }>(
    (p) => `/api/agents/${p.id}/health-check`,
    () => undefined
  ),
  checkProviderHealth: httpPost<ProviderHealthCheckResponse, ProviderHealthCheckRequest>(
    '/api/agents/provider-health-check'
  ),
  setConfigOption: httpPut<SetConfigOptionResponse, { conversation_id: string; option_id: string; value: string }>(
    (p) => `/api/conversations/${p.conversation_id}/config-options/${encodeURIComponent(p.option_id)}`,
    (p): SetConfigOptionRequest => ({ value: p.value })
  ),
};

// ---------------------------------------------------------------------------
// MCP Service — routed to /api/mcp/*
// ---------------------------------------------------------------------------

export const mcpService = {
  listServers: httpGet<IMcpServer[], void>('/api/mcp/servers'),
  createServer: httpPost<
    IMcpServer,
    Pick<IMcpServer, 'name' | 'description' | 'transport' | 'original_json' | 'builtin'>
  >('/api/mcp/servers'),
  importServers: httpPost<
    IMcpServer[],
    { servers: Array<Pick<IMcpServer, 'name' | 'description' | 'transport' | 'original_json' | 'builtin'>> }
  >('/api/mcp/servers/import'),
  updateServer: httpPut<
    IMcpServer,
    {
      id: string;
      data: Partial<Pick<IMcpServer, 'name' | 'description' | 'transport' | 'original_json' | 'builtin'>>;
    }
  >(
    (p) => `/api/mcp/servers/${p.id}`,
    (p) => p.data
  ),
  deleteServer: httpDelete<void, { id: string }>((p) => `/api/mcp/servers/${p.id}`),
  toggleServer: httpPost<IMcpServer, { id: string }>(
    (p) => `/api/mcp/servers/${p.id}/toggle`,
    () => undefined
  ),
  batchImportServers: httpPost<
    IMcpServer[],
    { servers: Array<Partial<IMcpServer> & Pick<IMcpServer, 'name' | 'transport'>> }
  >('/api/mcp/servers/import'),
  getAgentMcpConfigs: httpGet<
    Array<{
      source: string;
      servers: Array<
        IMcpServer & {
          importable: boolean;
          import_skip_reason?: string;
        }
      >;
    }>,
    void
  >('/api/mcp/agent-configs'),
  testMcpConnection: httpPost<
    {
      success: boolean;
      tools?: Array<{
        name: string;
        description?: string;
        input_schema?: unknown;
        _meta?: Record<string, unknown>;
      }>;
      error?: string;
      code?: string;
      details?: unknown;
      needsAuth?: boolean;
      needs_auth?: boolean;
      authMethod?: 'oauth' | 'basic';
      auth_method?: 'oauth' | 'basic';
      wwwAuthenticate?: string;
      www_authenticate?: string;
    },
    IMcpServer & { runtime_scope_id?: string }
  >('/api/mcp/test-connection'),
  checkOAuthStatus: httpPost<{ authenticated: boolean }, { server_url: string }>('/api/mcp/oauth/check-status'),
  loginMcpOAuth: httpPost<{ success: boolean; error?: string }, { server_url: string }>('/api/mcp/oauth/login'),
  logoutMcpOAuth: httpPost<void, { server_url: string }>('/api/mcp/oauth/logout'),
  getAuthenticatedServers: httpGet<string[], void>('/api/mcp/oauth/authenticated'),
};

export const openclawConversation = {
  sendMessage: conversation.sendMessage,
  responseStream: conversation.responseStream,
  getRuntime: httpGet<
    {
      conversation_id: string;
      runtime: {
        workspace?: string;
        backend?: string;
        agent_name?: string;
        cli_path?: string;
        model?: string;
        session_key?: string | null;
        is_connected?: boolean;
        has_active_session?: boolean;
        identity_hash?: string | null;
      };
      expected?: {
        expected_workspace?: string;
        expected_backend?: string;
        expected_agent_name?: string;
        expected_cli_path?: string;
        expected_model?: string;
        expected_identity_hash?: string | null;
        switched_at?: number;
      };
    },
    { conversation_id: string }
  >((p) => `/api/conversations/${p.conversation_id}/openclaw/runtime`),
};

// ---------------------------------------------------------------------------
// Remote Agent — routed to /api/remote-agents/*
// ---------------------------------------------------------------------------

export const remoteAgent = {
  list: httpGet<import('@/common/types/agent/remoteAgentTypes').RemoteAgentConfig[], void>('/api/remote-agents'),
  get: httpGet<import('@/common/types/agent/remoteAgentTypes').RemoteAgentConfig | null, { id: string }>(
    (p) => `/api/remote-agents/${p.id}`
  ),
  create: httpPost<
    import('@/common/types/agent/remoteAgentTypes').RemoteAgentConfig,
    import('@/common/types/agent/remoteAgentTypes').RemoteAgentInput
  >('/api/remote-agents'),
  update: httpPut<
    boolean,
    { id: string; updates: Partial<import('@/common/types/agent/remoteAgentTypes').RemoteAgentInput> }
  >(
    (p) => `/api/remote-agents/${p.id}`,
    (p) => p.updates
  ),
  delete: httpDelete<boolean, { id: string }>((p) => `/api/remote-agents/${p.id}`),
  testConnection: httpPost<
    { success: boolean; error?: string },
    { url: string; auth_type: string; auth_token?: string; allow_insecure?: boolean }
  >('/api/remote-agents/test-connection'),
  handshake: httpPost<{ status: 'ok' | 'pending_approval' | 'error'; error?: string }, { id: string }>(
    (p) => `/api/remote-agents/${p.id}/handshake`
  ),
};

// ---------------------------------------------------------------------------
// Database — routed to conversation/message endpoints
// ---------------------------------------------------------------------------

export type PaginatedResult<T> = {
  items: T[];
  total: number;
  has_more: boolean;
};

export type MessageCursorPage<T> = {
  items: T[];
  oldest_cursor: string | null;
  newest_cursor: string | null;
  has_more_before: boolean;
  has_more_after: boolean;
};

export type GetConversationMessagesParams = {
  conversation_id: string;
  limit?: number;
  before?: string;
  after?: string;
  anchor_message_id?: string;
  content_mode?: 'compact' | 'full';
};

export const database = {
  getConversationMessages: httpGet<
    MessageCursorPage<import('@/common/chat/chatLib').TMessage>,
    GetConversationMessagesParams
  >((p) => {
    const params = new URLSearchParams();
    if (p.limit !== undefined) params.set('limit', String(p.limit));
    if (p.before) params.set('before', p.before);
    if (p.after) params.set('after', p.after);
    if (p.anchor_message_id) params.set('anchor_message_id', p.anchor_message_id);
    if (p.content_mode) params.set('content_mode', p.content_mode);
    const qs = params.toString();
    return `/api/conversations/${p.conversation_id}/messages${qs ? `?${qs}` : ''}`;
  }),
  getConversationMessage: httpGet<
    import('@/common/chat/chatLib').TMessage,
    { conversation_id: string; message_id: string }
  >((p) => `/api/conversations/${p.conversation_id}/messages/${encodeURIComponent(p.message_id)}`),
  /**
   * Newest message of one type, or null. Serves the plan bar: `upsert_message`
   * does not refresh `created_at`, so a plan row stays anchored at the start of
   * its turn and a busy turn buries it outside the paginated load.
   */
  getLatestConversationMessageOfType: httpGet<
    import('@/common/chat/chatLib').TMessage | null,
    { conversation_id: string; type: string }
  >((p) => `/api/conversations/${p.conversation_id}/messages/latest?type=${encodeURIComponent(p.type)}`),
  getUserConversations: withResponseMap(
    httpGet<PaginatedResult<import('@/common/config/storage').TChatConversation>, { cursor?: string; limit?: number }>(
      (p) => {
        const params = new URLSearchParams();
        if (p.cursor) params.set('cursor', p.cursor);
        if (p.limit) params.set('limit', String(p.limit));
        const qs = params.toString();
        return `/api/conversations${qs ? `?${qs}` : ''}`;
      }
    ),
    fromApiPaginatedConversations
  ),
  searchConversationMessages: withResponseMap(
    httpGet<PaginatedResult<ApiMessageSearchItem>, { keyword: string; page?: number; page_size?: number }>(
      (p) =>
        `/api/messages/search?keyword=${encodeURIComponent(p.keyword)}&page=${p.page ?? 1}&page_size=${p.page_size ?? 50}`
    ),
    fromApiSearchResult
  ),
};

// Preview panel
export const preview = {
  open: wsEmitter<{
    content: string;
    content_type: import('../types/office/preview').PreviewContentType;
    metadata?: {
      title?: string;
      file_name?: string;
    };
  }>('preview.open'),
};

// ---------------------------------------------------------------------------
// Document conversion
// ---------------------------------------------------------------------------

export const document = {
  convert: httpPost<
    import('../types/office/conversion').DocumentConversionResponse,
    import('../types/office/conversion').DocumentConversionRequest
  >('/api/document/convert'),
};

type PresentationFileRequest = import('../types/office/presentation').PresentationFileRequest;
type PresentationRenderJob = import('../types/office/presentation').PresentationRenderJob;

export const presentation = {
  catalog: httpGet<import('../types/office/presentation').PresentationCatalog, void>('/api/presentations/catalog'),
  validate: httpPost<import('../types/office/presentation').PresentationValidation, PresentationFileRequest>(
    '/api/presentations/validate',
    (request) => ({ ...request, file_path: request.file_path ?? '' })
  ),
  render: httpPost<PresentationRenderJob, PresentationFileRequest & { expected_revision: number }>(
    '/api/presentations/render',
    ({ expected_revision, ...source }) => ({
      ...source,
      file_path: source.file_path ?? '',
      expected_revision,
    })
  ),
  importAsset: httpPost<
    import('../types/office/presentation').PresentationAssetImportResponse,
    import('../types/office/presentation').PresentationAssetImportRequest
  >('/api/presentations/assets/import', ({ deck, ...request }) => ({
    ...request,
    deck: { ...deck, file_path: deck.file_path ?? '' },
  })),
  job: httpGet<PresentationRenderJob, { job_id: string }>(
    ({ job_id }) => `/api/presentations/jobs/${encodeURIComponent(job_id)}`
  ),
  cancel: httpPost<PresentationRenderJob, { job_id: string }>(
    ({ job_id }) => `/api/presentations/jobs/${encodeURIComponent(job_id)}/cancel`,
    () => ({})
  ),
};

// ---------------------------------------------------------------------------
// Office Previews — routed to /api/*-preview/*
// ---------------------------------------------------------------------------

// Office watch bridges. start/stop additively carry a `file` (ChatFileRef) the
// backend prefers over `file_path` (resolves pe→path server-side, keeps the same
// watch session key for stop). `file_path` is still sent (required by the DTO;
// '' when only a ref is available) and used as the legacy fallback.
type OfficeStartParams = { file_path?: string; workspace?: string; file?: ChatFileRef };
type OfficeStopParams = { file_path?: string; file?: ChatFileRef };
const officeStartBody = (p: OfficeStartParams) => ({
  file_path: p.file_path ?? '',
  workspace: p.workspace,
  file: p.file,
});
const officeStopBody = (p: OfficeStopParams) => ({ file_path: p.file_path ?? '', file: p.file });

export const pptPreview = {
  start: httpPost<{ url: string; error?: string }, OfficeStartParams>('/api/ppt-preview/start', officeStartBody),
  stop: httpPost<void, OfficeStopParams>('/api/ppt-preview/stop', officeStopBody),
  status: wsEmitter<{ state: 'starting' | 'installing' | 'ready' | 'error'; message?: string }>('ppt-preview.status'),
};

export const wordPreview = {
  start: httpPost<{ url: string; error?: string }, OfficeStartParams>('/api/word-preview/start', officeStartBody),
  stop: httpPost<void, OfficeStopParams>('/api/word-preview/stop', officeStopBody),
  refresh: httpPost<{ ok: boolean; error?: string }, OfficeStartParams>('/api/word-preview/refresh', officeStartBody),
  status: wsEmitter<{ state: 'starting' | 'installing' | 'ready' | 'error'; message?: string }>('word-preview.status'),
};

export const excelPreview = {
  start: httpPost<{ url: string; error?: string }, OfficeStartParams>('/api/excel-preview/start', officeStartBody),
  stop: httpPost<void, OfficeStopParams>('/api/excel-preview/stop', officeStopBody),
  refresh: httpPost<{ ok: boolean; error?: string }, OfficeStartParams>('/api/excel-preview/refresh', officeStartBody),
  status: wsEmitter<{ state: 'starting' | 'installing' | 'ready' | 'error'; message?: string }>('excel-preview.status'),
};

// ---------------------------------------------------------------------------
// Deep Link — stays IPC (Electron protocol handler)
// ---------------------------------------------------------------------------

export const deepLink = {
  received: bridge.buildEmitter<{
    action: string;
    params: Record<string, string>;
  }>('deep-link.received'),
};

// ---------------------------------------------------------------------------
// Window Controls — stays IPC (Electron-native)
// ---------------------------------------------------------------------------

export const windowControls = {
  minimize: bridge.buildProvider<void, void>('window-controls:minimize'),
  maximize: bridge.buildProvider<void, void>('window-controls:maximize'),
  unmaximize: bridge.buildProvider<void, void>('window-controls:unmaximize'),
  close: bridge.buildProvider<void, void>('window-controls:close'),
  isMaximized: bridge.buildProvider<boolean, void>('window-controls:is-maximized'),
  maximizedChanged: bridge.buildEmitter<{ is_maximized: boolean }>('window-controls:maximized-changed'),
};

// ---------------------------------------------------------------------------
// Theme — stays IPC (main process owns the resolved-theme cache)
// ---------------------------------------------------------------------------

export const theme = {
  // main → all renderers: the resolved active theme changed
  changed: bridge.buildEmitter<Theme>('theme:changed'),
  // renderer → main: publish a newly resolved theme (main caches + re-emits `changed`)
  setActive: bridge.buildProvider<void, Theme>('theme:set-active'),
  // any window → main: pull the currently cached resolved theme on load (null if none yet)
  requestCurrent: bridge.buildProvider<Theme | null, void>('theme:request-current'),
};

// ---------------------------------------------------------------------------
// System Settings — routed to /api/settings/* unless they need Electron-native side effects.
// ---------------------------------------------------------------------------

export const systemSettings = {
  getCloseToTray: bridge.buildProvider<boolean, void>('system-settings:get-close-to-tray'),
  setCloseToTray: bridge.buildProvider<void, { enabled: boolean }>('system-settings:set-close-to-tray'),
  getNotificationEnabled: httpGetClientSetting<boolean>('notificationEnabled'),
  setNotificationEnabled: httpPut<void, { enabled: boolean }>('/api/settings/client', (p) => ({
    notificationEnabled: p.enabled,
  })),
  getCronNotificationEnabled: httpGetClientSetting<boolean>('cronNotificationEnabled'),
  setCronNotificationEnabled: httpPut<void, { enabled: boolean }>('/api/settings/client', (p) => ({
    cronNotificationEnabled: p.enabled,
  })),
  getKeepAwake: httpGetClientSetting<boolean>('keepAwake'),
  setKeepAwake: httpPut<void, { enabled: boolean }>('/api/settings/client', (p) => ({ keepAwake: p.enabled })),
  changeLanguage: httpPatch<void, { language: string }>('/api/settings', (p) => ({ language: p.language })),
  // Cross-session messaging master switch. NOTE the channel differs from the
  // sibling switches above: this one is a TYPED COLUMN on `system_settings`
  // (migration 040), so it goes through `/api/settings`, not the
  // `/api/settings/client` KV. `changeLanguage` right above is the precedent.
  getCrossSessionMessageEnabled: httpGet<{ cross_session_message_enabled: boolean }, void>('/api/settings'),
  setCrossSessionMessageEnabled: httpPatch<void, { enabled: boolean }>('/api/settings', (p) => ({
    cross_session_message_enabled: p.enabled,
  })),
  languageChanged: wsEmitter<{ language: string }>('system-settings:language-changed'),
  getSaveUploadToWorkspace: httpGetClientSetting<boolean>('saveUploadToWorkspace'),
  setSaveUploadToWorkspace: httpPut<void, { enabled: boolean }>('/api/settings/client', (p) => ({
    saveUploadToWorkspace: p.enabled,
  })),
  getPetEnabled: bridge.buildProvider<boolean, void>('system-settings:get-pet-enabled'),
  setPetEnabled: bridge.buildProvider<void, { enabled: boolean }>('system-settings:set-pet-enabled'),
  getPetSize: bridge.buildProvider<number, void>('system-settings:get-pet-size'),
  setPetSize: bridge.buildProvider<void, { size: number }>('system-settings:set-pet-size'),
  getPetDnd: bridge.buildProvider<boolean, void>('system-settings:get-pet-dnd'),
  setPetDnd: bridge.buildProvider<void, { dnd: boolean }>('system-settings:set-pet-dnd'),
  getPetConfirmEnabled: bridge.buildProvider<boolean, void>('system-settings:get-pet-confirm-enabled'),
  setPetConfirmEnabled: bridge.buildProvider<void, { enabled: boolean }>('system-settings:set-pet-confirm-enabled'),
  ensureNodeRuntime: httpPost<{ ready: boolean }, { scope: IRuntimeStatusScope }>('/api/system/ensure-node-runtime'),
  ensureManagedAcpTool: httpPost<{ ready: boolean }, { scope: IRuntimeStatusScope; tool_id: string }>(
    '/api/system/ensure-managed-acp-tool'
  ),
};

// ---------------------------------------------------------------------------
// E11: Claude Code / Codex local session import (read-only → WorkMate transcript)
// ---------------------------------------------------------------------------

export type ISessionImportSource = 'claude-code' | 'codex';

export type IImportedSessionSummary = {
  source: ISessionImportSource;
  path: string;
  sessionId: string;
  label: string;
  cwd?: string;
  mtimeMs: number;
  sizeBytes: number;
  preview?: string;
};

export type IImportedSessionMeta = {
  source: ISessionImportSource;
  source_path: string;
  source_session_id: string;
  cwd?: string;
  imported_at: number;
};

export const sessionImport = {
  list: bridge.buildProvider<IImportedSessionSummary[], void>('sessionImport.list'),
  preview: bridge.buildProvider<
    {
      transcript: import('@/common/types/journalTranscript').JournalTranscript;
      meta: IImportedSessionMeta;
      itemCount: number;
    },
    { source: ISessionImportSource; path: string }
  >('sessionImport.preview'),
  bind: bridge.buildProvider<
    { meta: IImportedSessionMeta; itemCount: number; title: string },
    { conversation_id: string; source: ISessionImportSource; path: string }
  >('sessionImport.bind'),
  getImportedTranscript: bridge.buildProvider<
    import('@/common/types/journalTranscript').JournalTranscript | null,
    { conversation_id: string }
  >('sessionImport.getImportedTranscript'),
};

// ---------------------------------------------------------------------------
// Notification — stays IPC (Electron-native Notification API)
// ---------------------------------------------------------------------------

export type INotificationOptions = {
  title: string;
  body: string;
  icon?: string;
  conversation_id?: string;
};

export const notification = {
  show: bridge.buildProvider<void, INotificationOptions>('notification.show'),
  clicked: bridge.buildEmitter<{ conversation_id?: string }>('notification.clicked'),
};

// ---------------------------------------------------------------------------
// Task management — stubbed (internal process management)
// ---------------------------------------------------------------------------

export const task = {
  stopAll: stubProvider<{ success: boolean; count: number }, void>('task.stopAll', { success: true, count: 0 }),
  getRunningCount: stubProvider<{ success: boolean; count: number }, void>('task.getRunningCount', {
    success: true,
    count: 0,
  }),
};

// ---------------------------------------------------------------------------
// WebUI — mix: start/stop/getStatus/statusChanged stay IPC (Electron-only
// lifecycle owned by the main process, can't run in backend); credential
// operations route to backend /api/webui/* under local-mode.
// ---------------------------------------------------------------------------

export interface IWebUIStatus {
  running: boolean;
  port: number;
  allowRemote: boolean;
  localUrl: string;
  networkUrl?: string;
  lanIP?: string;
  adminUsername: string;
  initialPassword?: string;
}

export interface IWebUIStartResult {
  port: number;
  allowRemote: boolean;
  localUrl: string;
  networkUrl?: string;
  lanIP?: string;
  initialPassword?: string;
}

export const webui = {
  getStatus: bridge.buildProvider<IWebUIStatus, void>('webui.get-status'),
  start: bridge.buildProvider<IWebUIStartResult, { port?: number; allowRemote?: boolean }>('webui.start'),
  stop: bridge.buildProvider<void, void>('webui.stop'),
  statusChanged: bridge.buildEmitter<{
    running: boolean;
    port?: number;
    localUrl?: string;
    networkUrl?: string;
    lanIP?: string;
    initialPassword?: string;
  }>('webui.status-changed'),
  changePassword: httpPost<void, { newPassword: string }>('/api/webui/change-password', (p) => ({
    new_password: p.newPassword,
  })),
  changeUsername: httpPost<{ username: string }, { newUsername: string }>('/api/webui/change-username', (p) => ({
    new_username: p.newUsername,
  })),
  resetPassword: httpPost<{ new_password: string }, void>('/api/webui/reset-password'),
  generateQRToken: httpPost<{ token: string; expires_at_ms: number }, void>('/api/webui/generate-qr-token'),
};

// ---------------------------------------------------------------------------
// E11 worktree PTY — desktop node-pty + xterm; agent reads gated by attach.
// ---------------------------------------------------------------------------

export type IWorktreePtySession = {
  id: string;
  cwd: string;
  pid?: number;
  agentAttached: boolean;
  available: boolean;
  error?: string;
};

export const worktreePty = {
  list: bridge.buildProvider<IWorktreePtySession[], void>('worktreePty.list'),
  get: bridge.buildProvider<IWorktreePtySession | null, { id: string }>('worktreePty.get'),
  create: bridge.buildProvider<IWorktreePtySession, { cwd: string; cols?: number; rows?: number }>(
    'worktreePty.create'
  ),
  write: bridge.buildProvider<void, { id: string; data: string }>('worktreePty.write'),
  resize: bridge.buildProvider<void, { id: string; cols: number; rows: number }>('worktreePty.resize'),
  kill: bridge.buildProvider<void, { id: string }>('worktreePty.kill'),
  setAgentAttached: bridge.buildProvider<IWorktreePtySession, { id: string; attached: boolean }>(
    'worktreePty.set-agent-attached'
  ),
  readForAgent: bridge.buildProvider<{ data: string }, { id: string }>('worktreePty.read-for-agent'),
  onData: bridge.buildEmitter<{ id: string; data: string }>('worktreePty.data'),
  onExit: bridge.buildEmitter<{ id: string; exitCode: number; signal?: number }>('worktreePty.exit'),
};

// ---------------------------------------------------------------------------
// E14 SSH tunnel — desktop-only; spawns system OpenSSH (no AGPL).
// ---------------------------------------------------------------------------

export type ISshTunnelStatus = {
  running: boolean;
  remote?: string;
  localPort?: number;
  remotePort?: number;
  localUrl?: string;
  display?: string;
  pid?: number;
  lastError?: string;
};

export type ISshTunnelStartParams = {
  remote: string;
  localPort: number;
  remotePort: number;
  identityFile?: string;
  extraOptions?: string[];
};

export const sshTunnel = {
  getStatus: bridge.buildProvider<ISshTunnelStatus, void>('sshTunnel.get-status'),
  start: bridge.buildProvider<ISshTunnelStatus, ISshTunnelStartParams>('sshTunnel.start'),
  stop: bridge.buildProvider<ISshTunnelStatus, void>('sshTunnel.stop'),
};

// ---------------------------------------------------------------------------
// E14 remote Host — point the renderer at a loopback-forwarded headless Host.
// The locally spawned aioncore stays running; main-process callers keep using it.
// ---------------------------------------------------------------------------

export type IRemoteBackendStatus = {
  mode: 'local' | 'remote';
  port: number;
  baseUrl?: string;
};

export type IRemoteBackendConnectParams = {
  port: number;
};

export const remoteBackend = {
  getStatus: bridge.buildProvider<IRemoteBackendStatus, void>('remoteBackend.get-status'),
  connect: bridge.buildProvider<IRemoteBackendStatus, IRemoteBackendConnectParams>('remoteBackend.connect'),
  disconnect: bridge.buildProvider<IRemoteBackendStatus, void>('remoteBackend.disconnect'),
};

// ---------------------------------------------------------------------------
// Cron — routed to /api/cron/*
// ---------------------------------------------------------------------------

export const cron = {
  listJobs: httpGet<ICronJob[], void>('/api/cron/jobs'),
  listJobsByConversation: httpGet<ICronJob[], { conversation_id: string }>(
    (p) => `/api/cron/jobs?conversation_id=${encodeURIComponent(p.conversation_id)}`
  ),
  getJob: httpGet<ICronJob | null, { job_id: string }>((p) => `/api/cron/jobs/${p.job_id}`),
  addJob: httpPost<ICronJob, ICreateCronJobParams>('/api/cron/jobs'),
  updateJob: httpPut<ICronJob, { job_id: string; updates: ICronJobUpdateParams }>(
    (p) => `/api/cron/jobs/${p.job_id}`,
    (p) => ({
      name: p.updates.name,
      description: p.updates.description,
      enabled: p.updates.enabled,
      schedule: p.updates.schedule,
      message: p.updates.target?.payload.text,
      execution_mode: p.updates.target?.execution_mode,
      agent_config: p.updates.metadata?.agent_config,
      conversation_title: p.updates.metadata?.conversation_title,
      max_retries: p.updates.state?.max_retries,
      queue_enabled: p.updates.state?.queue_enabled,
      autopilot: p.updates.state?.autopilot,
      autopilot_yolo: p.updates.state?.autopilot_yolo,
      notify_channel_id: p.updates.state?.notify_channel_id,
      run_as: p.updates.run_as,
      task: p.updates.task,
    })
  ),
  removeJob: httpDelete<void, { job_id: string }>((p) => `/api/cron/jobs/${p.job_id}`),
  runNow: httpPost<{ conversation_id: string; task_session_id?: string }, { job_id: string }>(
    (p) => `/api/cron/jobs/${p.job_id}/run`
  ),
  saveSkill: httpPost<void, { job_id: string; content: string }>(
    (p) => `/api/cron/jobs/${p.job_id}/skill`,
    (p) => ({ content: p.content })
  ),
  hasSkill: withResponseMap(
    httpGet<{ has_skill: boolean }, { job_id: string }>((p) => `/api/cron/jobs/${p.job_id}/skill`),
    (data) => Boolean(data?.has_skill)
  ),
  deleteSkill: httpDelete<void, { job_id: string }>((p) => `/api/cron/jobs/${p.job_id}/skill`),
  onJobCreated: wsEmitter<ICronJob>('cron.job-created'),
  onJobUpdated: wsEmitter<ICronJob>('cron.job-updated'),
  onJobRemoved: wsEmitter<{ job_id: string }>('cron.job-removed'),
  onJobExecuted: wsEmitter<{ job_id: string; status: 'ok' | 'error' | 'skipped' | 'missed'; error?: string }>(
    'cron.job-executed'
  ),
};

// ---------------------------------------------------------------------------
// Agent action approvals — configuration writes an agent asked to make that
// the user must approve (aioncore parks them; see /api/agent-approvals).
// ---------------------------------------------------------------------------

export type AgentActionKind =
  | 'mcp'
  | 'provider'
  | 'settings'
  | 'agent'
  | 'assistant'
  | 'skill'
  | 'cron'
  | 'squad'
  | 'work_item';
export type AgentApprovalStatus = 'pending' | 'approved' | 'denied' | 'consumed' | 'expired';

export interface IAgentApprovalRecord {
  id: string;
  user_id: string;
  conversation_id: string;
  kind: AgentActionKind;
  method: string;
  path: string;
  /** Secret-redacted, truncated request body. */
  summary: string;
  status: AgentApprovalStatus;
  created_at: number;
  expires_at: number;
}

export const agentApproval = {
  listPending: httpGet<IAgentApprovalRecord[]>('/api/agent-approvals'),
  approve: httpPost<IAgentApprovalRecord, { id: string }>(
    (p) => `/api/agent-approvals/${encodeURIComponent(p.id)}/approve`,
    () => ({})
  ),
  deny: httpPost<IAgentApprovalRecord, { id: string }>(
    (p) => `/api/agent-approvals/${encodeURIComponent(p.id)}/deny`,
    () => ({})
  ),
  onChanged: wsEmitter<IAgentApprovalRecord>('agent.actionApproval'),
};

// ---------------------------------------------------------------------------
// Cron types (re-exported for consumers)
// ---------------------------------------------------------------------------

export type ICronSchedule =
  | { kind: 'at'; atMs: number; description: string }
  | { kind: 'every'; everyMs: number; description: string }
  | { kind: 'cron'; expr: string; tz?: string; description: string };

export interface ICronJob {
  id: string;
  name: string;
  description?: string;
  enabled: boolean;
  schedule: ICronSchedule;
  target: {
    payload: { kind: 'message'; text: string };
    execution_mode?: 'existing' | 'new_conversation';
    /** 3.0 C6: each run opens a conversation (default) or queues a task. */
    run_as?: CronRunAs;
    task?: ICronTaskOptions;
  };
  metadata: {
    conversation_id: string;
    conversation_title?: string;
    agent_type: string;
    created_by: 'user' | 'agent';
    created_at: number;
    updated_at: number;
    agent_config?: ICronAgentConfigRead;
  };
  state: {
    next_run_at_ms?: number;
    last_run_at_ms?: number;
    last_status?: 'ok' | 'error' | 'skipped' | 'missed';
    last_error?: string;
    run_count: number;
    retry_count: number;
    max_retries: number;
    queue_enabled: boolean;
    /** E8-6 Autopilot guardrails. Absent on cores before #206 (treated as off). */
    autopilot?: boolean;
    /** The user confirmed full-auto for this Autopilot job; `false` = Ask mode. */
    autopilot_yolo?: boolean;
    /** Channel session (`/api/channel/sessions` id) receiving run summaries. */
    notify_channel_id?: string;
  };
}

/** 3.0 C6: what each occurrence of a scheduled job does. */
export type CronRunAs = 'conversation' | 'task';

/** 3.0 C6: options of a `run_as = task` job (title = job name, objective = message). */
export interface ICronTaskOptions {
  /** Start the task right away; otherwise it waits in the backlog. */
  start: boolean;
  /** Absolute path of a git repository: the task works in its own worktree. */
  repo_path?: string;
  base_ref?: string;
}

export interface ICronAgentConfigRead {
  name: string;
  cli_path?: string;
  is_preset?: boolean;
  assistant_id?: string;
  /** @deprecated Legacy assistant identity kept for read compatibility only. */
  custom_agent_id?: string;
  mode?: string;
  model_id?: string;
  model?: ICronProviderModel;
  config_options?: Record<string, string>;
  workspace?: string;
}

export interface ICronProviderModel {
  provider_id: string;
  model: string;
  use_model?: string;
}

export interface ICronAgentConfigWrite {
  name: string;
  assistant_id?: string;
  mode?: string;
  model_id?: string;
  model?: ICronProviderModel;
  config_options?: Record<string, string>;
  workspace?: string;
}

export interface ICreateCronJobParams {
  name: string;
  description?: string;
  schedule: ICronSchedule;
  prompt?: string;
  message?: string;
  conversation_id: string;
  conversation_title?: string;
  created_by: 'user' | 'agent';
  execution_mode?: 'existing' | 'new_conversation';
  queue_enabled?: boolean;
  agent_config?: ICronAgentConfigWrite;
  autopilot?: boolean;
  autopilot_yolo?: boolean;
  notify_channel_id?: string;
  run_as?: CronRunAs;
  task?: ICronTaskOptions;
}

export interface ICronJobUpdateParams {
  name?: string;
  description?: string;
  enabled?: boolean;
  schedule?: ICronSchedule;
  target?: {
    payload?: { kind: 'message'; text: string };
    execution_mode?: 'existing' | 'new_conversation';
  };
  metadata?: {
    conversation_title?: string;
    agent_config?: ICronAgentConfigWrite;
  };
  state?: {
    max_retries?: number;
    queue_enabled?: boolean;
    autopilot?: boolean;
    autopilot_yolo?: boolean;
    /** Empty string clears the channel. */
    notify_channel_id?: string;
  };
  /** 3.0 C6: switch what each occurrence does. */
  run_as?: CronRunAs;
  /** Replace the task options (`run_as = task` only). */
  task?: ICronTaskOptions;
}

// ---------------------------------------------------------------------------
// Shared types (re-exported for consumers)
// ---------------------------------------------------------------------------

interface ISendMessageParams {
  input: string;
  conversation_id: string;
  /** Source-tagged file refs; the backend resolves each to an absolute path and
   *  injects it into the message. See {@link ChatFileRef}. */
  files?: ChatFileRef[];
  loading_id?: string;
  inject_skills?: string[];
  /** Conversations the user referenced with `@@`. Ids only — the backend
   *  resolves the (mutable) name from the id. */
  sessions?: SessionRef[];
}

export type ConversationInputMode = 'followup' | 'steer' | 'inject';
export type ConversationInputStatus = 'held' | 'dispatching' | 'accepted' | 'applied' | 'canceled' | 'failed';
export type ToolEnforcementLevel = 'native' | 'approval-gate' | 'observe-only';
export type CancellationState = 'requested' | 'cancelling' | 'converged_idle' | 'force_terminated' | 'failed';

/** Where a reported tool surface came from (Core E2 `ToolSurfaceSource`). */
export type ToolSurfaceSource = 'claude_init' | 'aionrs_registry' | 'codex_mcp_status' | 'launch_config';
export type ToolSurfaceKind = 'builtin' | 'mcp' | 'skill';
export type McpIsolation = 'strict' | 'ambient';
/**
 * Whether the backend reported what it actually loaded (`reported`, the
 * default when omitted) or only its launch configuration is known
 * (`unavailable`: generic ACP, Antigravity).
 */
export type McpDiscovery = 'reported' | 'unavailable';

/** One MCP server as the running agent reported it. */
export interface IToolSurfaceMcpServer {
  name: string;
  /** Backend wording, e.g. `connected`, `failed`, `missing: …`. */
  status?: string;
  /** Loaded from machine-ambient config, not managed by the conversation. */
  external?: boolean;
}

/** One normalized tool / skill (`canonical` is backend-independent). */
export interface IToolSurfaceEntry {
  name: string;
  canonical: string;
  kind: ToolSurfaceKind;
  server?: string;
  deferred?: boolean;
}

/**
 * The tool surface the running agent actually exposes. Optional on the wire:
 * older Core builds, and sessions that have not reported yet, omit it.
 */
export interface IConversationToolSurface {
  source: ToolSurfaceSource;
  tools: string[];
  mcp_servers?: IToolSurfaceMcpServer[];
  mcp_isolation: McpIsolation;
  tool_policy?: string;
  entries?: IToolSurfaceEntry[];
  tool_search_inert?: boolean;
  external_mcp_servers?: string[];
  mcp_discovery?: McpDiscovery;
}

export interface IConversationCapabilities {
  followup: boolean;
  steer: boolean;
  inject: boolean;
  tool_enforcement: ToolEnforcementLevel;
  tool_surface?: IConversationToolSurface;
  revision?: number;
  negotiated_at?: number;
}

export interface IConversationInput {
  input_id: string;
  conversation_id: string;
  mode: ConversationInputMode;
  status: ConversationInputStatus;
  content: string;
  files: ChatFileRef[];
  inject_skills: string[];
  hidden: boolean;
  client_key: string;
  turn_id?: string;
  msg_id?: string;
  error_code?: string;
  created_at: number;
  updated_at: number;
}

export interface IConversationInputReceipt {
  input: IConversationInput;
  runtime: TConversationRuntimeSummary;
  capabilities: IConversationCapabilities;
}

export interface IConversationInputChangedEvent {
  user_id: string;
  input: IConversationInput;
}

export interface IConversationCapabilitiesChangedEvent {
  user_id: string;
  conversation_id: string;
  capabilities: IConversationCapabilities;
}

export interface IConversationCancellationChangedEvent {
  user_id: string;
  conversation_id: string;
  turn_id: string;
  state: CancellationState;
}

interface ISubmitConversationInputParams {
  conversation_id: string;
  mode: ConversationInputMode;
  input: string;
  files?: ChatFileRef[];
  inject_skills?: string[];
  hidden?: boolean;
  client_key: string;
}

// Server-assigned identifier for the newly created user message. Clients must
// use this as the canonical msg_id when rendering an optimistic bubble so the
// local state aligns with DB rows and WebSocket stream events.
export interface ISendMessageResult {
  msg_id: string;
  turn_id: string;
  runtime: TConversationRuntimeSummary;
  input_id?: string;
  input_status?: ConversationInputStatus;
}

export interface IAnswerAskParams {
  conversation_id: string;
  request_id: string;
  answers?: Array<{ question: string; labels: string[] }>;
  decline?: boolean;
}

export interface IConfirmMessageParams {
  confirm_key: string;
  msg_id: string;
  conversation_id: string;
  call_id: string;
}

export interface ICreateConversationParams {
  type?: 'acp' | 'aionrs';
  id?: string;
  /** M7 E3: bind a managed worktree (status ready/unbound); Core then owns `extra.workspace`. */
  worktree_id?: string;
  name?: string;
  model?: TProviderWithModel;
  assistant?: {
    id: string;
    locale?: string;
    conversation_overrides?: {
      model?: string;
      permission?: string;
      skill_ids?: string[];
      disabled_builtin_skill_ids?: string[];
      mcp_ids?: string[];
    };
  };
  extra: {
    workspace?: string;
    custom_workspace?: boolean;
    default_files?: string[];
    cli_path?: string;
    gateway?: {
      host?: string;
      port?: number;
      token?: string;
      password?: string;
      use_external_gateway?: boolean;
      cli_path?: string;
    };
    web_search_engine?: 'google' | 'default';
    context?: string;
    context_file_name?: string;
    /** Transient: preset opt-in skills. Consumed by backend create handler
     *  and stripped before persistence. */
    preset_enabled_skills?: string[];
    /** Transient: auto-inject skills the user opted out of on the Guid page.
     *  Consumed by backend create handler and stripped before persistence. */
    exclude_auto_inject_skills?: string[];
    selected_mcp_server_ids?: string[];
    selected_session_mcp_servers?: ISessionMcpServer[];
    codex_model?: string;
    thought_level?: string;
    cached_config_options?: import('../types/platform/acpTypes').AcpSessionConfigOption[];
    pending_config_options?: Record<string, string>;
    runtime_validation?: {
      expected_workspace?: string;
      expected_backend?: string;
      expected_agent_name?: string;
      expected_cli_path?: string;
      expected_model?: string;
      expected_identity_hash?: string | null;
      switched_at?: number;
    };
    /** Legacy marker for pre-provider-probe health-check conversations. */
    is_health_check?: boolean;
    remote_agent_id?: string;
    extra_skill_paths?: string[];
    team_id?: string;
  };
}

interface IResetConversationParams {
  id?: string;
}

export interface IDirOrFile {
  name: string;
  fullPath: string;
  relativePath: string;
  isDir: boolean;
  isFile: boolean;
  children?: Array<IDirOrFile>;
}

export interface IFileMetadata {
  name: string;
  path: string;
  size: number;
  type: string;
  lastModified: number;
  isDirectory?: boolean;
}

export type IWorkspaceFlatFile = {
  name: string;
  fullPath: string;
  relativePath: string;
};

export interface IResponseMessage {
  type: string;
  data: unknown;
  msg_id: string;
  turn_id?: string;
  conversation_id: string;
  created_at?: number;
  /** Backend turn anchor (codex Turn.id) for fork gating; mirrors the
   *  persisted messages.backend_turn_id so live frames gate like history. */
  backend_turn_id?: string;
  hidden?: boolean;
  position?: 'left' | 'right' | 'center' | 'pop';
  status?: 'finish' | 'pending' | 'error' | 'work';
  /** Replace accumulated text for the same msg_id instead of appending. */
  replace?: boolean;
}

export type IConversationArtifactKind = 'cron_trigger' | 'skill_suggest';
export type IConversationArtifactStatus = 'active' | 'pending' | 'dismissed' | 'saved';

export interface IConversationArtifactBase<
  Kind extends IConversationArtifactKind,
  Payload extends Record<string, unknown>,
> {
  id: string;
  conversation_id: string;
  cron_job_id?: string;
  kind: Kind;
  status: IConversationArtifactStatus;
  payload: Payload;
  created_at: number;
  updated_at: number;
}

export type ICronTriggerArtifact = IConversationArtifactBase<
  'cron_trigger',
  {
    cron_job_id: string;
    cron_job_name: string;
    triggered_at: number;
  }
>;

export type ISkillSuggestArtifact = IConversationArtifactBase<
  'skill_suggest',
  {
    cron_job_id: string;
    name: string;
    description: string;
    skillContent?: string;
    skill_content?: string;
  }
>;

export type IConversationArtifact = ICronTriggerArtifact | ISkillSuggestArtifact;

export interface IConversationTurnCompletedEvent {
  session_id: string;
  turn_id: string;
  status: 'pending' | 'running' | 'finished';
  state:
    | 'ai_generating'
    | 'ai_waiting_input'
    | 'ai_waiting_confirmation'
    | 'initializing'
    | 'stopped'
    | 'error'
    | 'unknown';
  detail: string;
  can_send_message: boolean;
  runtime: {
    state: 'idle' | 'starting' | 'running' | 'cancelling' | 'waiting_confirmation';
    can_send_message: boolean;
    has_task: boolean;
    task_status?: 'pending' | 'running' | 'finished';
    is_processing: boolean;
    pending_confirmations: number;
    turn_id: string | null;
    /** Whether a message sent right now reaches the agent without waiting for
     * the current turn to end. The ONLY capability bit the frontend may gate
     * mid-turn UI on. */
    supports_midturn_delivery: boolean;
  };
  workspace: string;
  model: {
    platform: string;
    name: string;
    use_model: string;
  };
  last_message: {
    id?: string;
    type?: string;
    content: unknown;
    status?: string | null;
    created_at: number;
  };
}

export interface IConversationListChangedEvent {
  conversation_id: string;
  action: 'created' | 'updated' | 'deleted';
  source?: string;
}

export type ConversationSideQuestionResult =
  | { status: 'ok'; answer: string }
  | { status: 'noAnswer' }
  | { status: 'unsupported' }
  | { status: 'invalid'; reason: 'emptyQuestion' }
  | { status: 'toolsRequired' };

interface IBridgeResponse<D = {}> {
  success: boolean;
  data?: D;
  msg?: string;
}

// ---------------------------------------------------------------------------
// Extensions API
// ---------------------------------------------------------------------------

export interface IExtensionInfo {
  name: string;
  display_name: string;
  version: string;
  description?: string;
  source: string;
  enabled: boolean;
}

export interface IExtensionPermissionSummary {
  name: string;
  description: string;
  level: 'safe' | 'moderate' | 'dangerous';
  granted: boolean;
}

export interface IExtensionSettingsTab {
  id: string;
  label: string;
  icon?: string;
  url: string;
  position?: { relativeTo: string; placement: 'before' | 'after' };
  order: number;
  extensionName: string;
}

/** Resolved standalone panel from GET /api/extensions/panels (B3-filtered). */
export interface IExtensionPanel {
  extensionName: string;
  id: string;
  title: string;
  entryPoint: string;
  icon?: string;
}

/** Resolved command from GET /api/extensions/commands (B3-filtered). */
export interface IExtensionCommand {
  extensionName: string;
  id: string;
  title: string;
  keybinding?: string;
  when?: string;
}

/** POST /api/extensions/commands/invoke — Host ack; may hint a panel to open. */
export interface IExtensionCommandInvokeResult {
  status: string;
  command: IExtensionCommand;
  openPanel?: IExtensionPanel;
}

/** Resolved work-panel / sidebar view from GET /api/extensions/work-panel-views (B3-filtered). */
export interface IExtensionWorkPanelView {
  extensionName: string;
  id: string;
  title: string;
  entryPoint: string;
  placement?: string;
  icon?: string;
}

export interface IExtensionWebuiContribution {
  extensionName: string;
  apiRoutes: Array<{ path: string; auth: boolean }>;
  staticAssets: Array<{ urlPrefix: string; directory: string }>;
}

export type AgentActivityState = 'idle' | 'writing' | 'researching' | 'executing' | 'syncing' | 'error';

export interface IExtensionAgentActivityEvent {
  conversationId: string;
  at: number;
  kind: 'status' | 'tool' | 'message';
  text: string;
}

export interface IExtensionAgentActivityItem {
  id: string;
  backend: string;
  agentName: string;
  state: AgentActivityState;
  runtimeStatus: 'pending' | 'running' | 'finished' | 'unknown';
  conversations: number;
  activeConversations: number;
  lastActiveAt: number;
  lastStatus?: string;
  currentTask?: string;
  recentEvents: IExtensionAgentActivityEvent[];
}

export interface IExtensionAgentActivitySnapshot {
  generatedAt: number;
  totalConversations: number;
  runningConversations: number;
  agents: IExtensionAgentActivityItem[];
}

export const extensions = {
  getThemes: httpGet<ICssTheme[], void>('/api/extensions/themes'),
  getLoadedExtensions: httpGet<IExtensionInfo[], void>('/api/extensions'),
  getAssistants: httpGet<Record<string, unknown>[], void>('/api/extensions/assistants'),
  getAgents: httpGet<Record<string, unknown>[], void>('/api/extensions/agents'),
  getAcpAdapters: httpGet<Record<string, unknown>[], void>('/api/extensions/acp-adapters'),
  getMcpServers: httpGet<Record<string, unknown>[], void>('/api/extensions/mcp-servers'),
  getSkills: httpGet<Array<{ name: string; description: string; location: string }>, void>('/api/extensions/skills'),
  getSettingsTabs: httpGet<IExtensionSettingsTab[], void>('/api/extensions/settings-tabs'),
  /** Plugin Contract v1 command contributions. Core already applies listing authorization; no new routes. */
  getCommands: httpGet<IExtensionCommand[], void>('/api/extensions/commands'),
  /** Host ack for a curated command; may return an `openPanel` hint. */
  invokeCommand: httpPost<IExtensionCommandInvokeResult, { id: string; extensionName?: string }>(
    '/api/extensions/commands/invoke'
  ),
  /** Standalone panels. Core already applies B3 listing authorization; no new routes. */
  getPanels: httpGet<IExtensionPanel[], void>('/api/extensions/panels'),
  /** Work-panel / sidebar views. Core already applies B3 listing authorization; no new routes. */
  getWorkPanelViews: httpGet<IExtensionWorkPanelView[], void>('/api/extensions/work-panel-views'),
  /** Short-lived, extension-scoped token for settings-tab iframe assets (aioncore ≥ E1 tail ④). */
  issueAssetToken: httpPost<{ token: string; expires_at: number; base_path: string }, { name: string }>(
    ({ name }) => `/api/extensions/${encodeURIComponent(name)}/asset-token`,
    () => ({})
  ),
  getWebuiContributions: httpGet<IExtensionWebuiContribution[], void>('/api/extensions/webui'),
  getAgentActivitySnapshot: httpGet<IExtensionAgentActivitySnapshot, void>('/api/extensions/agent-activity'),
  getExtI18nForLocale: httpPost<Record<string, unknown>, { locale: string }>('/api/extensions/i18n'),
  enableExtension: httpPost<void, { name: string }>('/api/extensions/enable'),
  disableExtension: httpPost<void, { name: string; reason?: string }>('/api/extensions/disable'),
  getPermissions: httpPost<IExtensionPermissionSummary[], { name: string }>('/api/extensions/permissions'),
  getRiskLevel: httpPost<string, { name: string }>('/api/extensions/risk-level'),
  stateChanged: wsEmitter<{ name: string; enabled: boolean; reason?: string }>('extensions.state-changed'),
};

// ---------------------------------------------------------------------------
// Channel API — routed to /api/channel/*
// ---------------------------------------------------------------------------

import type {
  IChannelAssistantBindingWrite,
  IChannelDefaultModelSetting,
  IChannelPairingRequest,
  IChannelPlatformSettings,
  IChannelPluginStatus,
  IChannelSession,
  IChannelUser,
} from '@/common/types/channel/channel';

type RawPluginStatus = Record<string, unknown>;
type RawPairing = Record<string, unknown>;
type RawUser = Record<string, unknown>;
type RawSession = Record<string, unknown>;

function toPluginStatus(raw: RawPluginStatus): IChannelPluginStatus {
  return {
    id: (raw.plugin_id ?? raw.id) as string,
    type: (raw.type ?? raw.plugin_type) as string,
    name: raw.name as string,
    enabled: raw.enabled as boolean,
    connected: (raw.connected ?? false) as boolean,
    status: raw.status as string | undefined,
    last_connected: raw.last_connected as number | undefined,
    activeUsers: (raw.active_users ?? 0) as number,
    botUsername: raw.bot_username as string | undefined,
    hasToken: (raw.has_token ?? false) as boolean,
    isExtension: raw.is_extension as boolean | undefined,
    extensionMeta: raw.extension_meta as IChannelPluginStatus['extensionMeta'],
  };
}

function toPairing(raw: RawPairing): IChannelPairingRequest {
  return {
    code: raw.code as string,
    platformUserId: raw.platform_user_id as string,
    platformType: raw.platform_type as string,
    display_name: raw.display_name as string | undefined,
    requestedAt: raw.requested_at as number,
    expiresAt: raw.expires_at as number,
  };
}

function toChannelUser(raw: RawUser): IChannelUser {
  return {
    id: raw.id as string,
    platformUserId: raw.platform_user_id as string,
    platformType: raw.platform_type as string,
    display_name: raw.display_name as string | undefined,
    authorizedAt: raw.authorized_at as number,
    lastActive: raw.last_active as number | undefined,
    session_id: raw.session_id as string | undefined,
  };
}

function toChannelSession(raw: RawSession): IChannelSession {
  return {
    id: raw.id as string,
    user_id: raw.user_id as string,
    agent_type: raw.agent_type as string,
    conversation_id: raw.conversation_id as string | undefined,
    workspace: raw.workspace as string | undefined,
    chatId: raw.chat_id as string | undefined,
    created_at: raw.created_at as number,
    lastActivity: raw.last_activity as number,
  };
}

export type UsageEventDto = {
  id: string;
  fingerprint?: string;
  recorded_at: number;
  conversation_id: string;
  conversation_name?: string | null;
  conversation_source: string;
  backend: string;
  assistant_id?: string | null;
  assistant_name?: string | null;
  model_id?: string | null;
  turn_id?: string | null;
  total_tokens?: number;
  input_tokens: number;
  output_tokens: number;
  thought_tokens: number;
  cached_read_tokens: number;
  cached_write_tokens: number;
  cost_delta: number;
  cost_currency?: string | null;
  event_source: string;
};

export type UsageGroupBy = 'day' | 'week' | 'conversation' | 'assistant' | 'task' | 'run' | 'model';

export type UsageSummaryQuery = {
  group_by: UsageGroupBy;
  since?: number;
  until?: number;
  tz_offset_minutes?: number;
  task_session_id?: string;
  limit?: number;
};

/** Provider-reported spend in one currency; never estimated. */
export type UsageCostAmount = { currency: string; amount: number };

export type UsageSummaryGroup = {
  /** `YYYY-MM-DD` for day/week buckets, else the dimension id; `''` = not linked. */
  key: string;
  label?: string | null;
  turns: number;
  unavailable_turns: number;
  total_tokens: number;
  input_tokens: number;
  output_tokens: number;
  thought_tokens: number;
  cached_read_tokens: number;
  cached_write_tokens: number;
  /** Per-currency totals; `null` when no turn in the group reported a cost. */
  cost: UsageCostAmount[] | null;
  cost_status: 'reported' | 'partial' | 'unavailable' | string;
  first_recorded_at?: number | null;
  last_recorded_at?: number | null;
};

export type UsageSummaryResponse = {
  group_by: UsageGroupBy;
  since?: number | null;
  until?: number | null;
  tz_offset_minutes: number;
  totals: UsageSummaryGroup;
  groups: UsageSummaryGroup[];
  truncated: boolean;
};

export const usage = {
  list: httpGet<{ events: UsageEventDto[] }, { since?: number; limit?: number }>((p) => {
    const params = new URLSearchParams();
    if (p.since) params.set('since', String(p.since));
    if (p.limit) params.set('limit', String(p.limit));
    const qs = params.toString();
    return `/api/usage${qs ? `?${qs}` : ''}`;
  }),
  clear: httpDelete<number>('/api/usage'),
  /** Server-side ledger summary (aioncore ≥ M7 E5-1); older cores answer 404. */
  summary: httpGet<UsageSummaryResponse, UsageSummaryQuery>((p) => {
    const params = new URLSearchParams();
    params.set('group_by', p.group_by);
    if (p.since) params.set('since', String(p.since));
    if (p.until) params.set('until', String(p.until));
    if (p.tz_offset_minutes !== undefined) params.set('tz_offset_minutes', String(p.tz_offset_minutes));
    if (p.task_session_id) params.set('task_session_id', p.task_session_id);
    if (p.limit) params.set('limit', String(p.limit));
    return `/api/usage/summary?${params.toString()}`;
  }),
};

/** `task.trace.appended` (aioncore ≥ M7 E5): metadata only, refetch the trace for payloads. */
export type ITaskTraceAppendedEvent = {
  user_id?: string;
  task_session_id: string;
  run_id: string;
  conversation_id?: string;
  event_id: string;
  event_type: string;
  timestamp: number;
};

export const taskTrace = {
  appended: wsEmitter<ITaskTraceAppendedEvent>('task.trace.appended'),
};

/** M7 E5-4 inbox item ("needs you" queue). */
export type InboxItemKind = 'approval' | 'blocked' | 'completed' | 'failed';

export type IInboxItem = {
  id: string;
  kind: InboxItemKind | string;
  source_kind: string;
  source_id: string;
  conversation_id?: string | null;
  task_session_id?: string | null;
  run_id?: string | null;
  title: string;
  summary?: string | null;
  created_at: number;
  read_at?: number | null;
  resolved_at?: number | null;
  /** Derived by Core: `batch` (end-of-job batch summary, `source_id` = job id)
   *  or `autopilot` (Autopilot run failure). Absent for other items. */
  origin?: InboxItemOrigin | string | null;
  /** Derived by Core (≥ M8 E9-3) for Plan/Goal approval items: the task approval id. */
  approval_id?: string | null;
};

export type InboxItemOrigin = 'batch' | 'autopilot';

export type IInboxListResponse = { items: IInboxItem[]; unread_count: number };
export type IInboxMarkReadResponse = { updated: number; unread_count: number };
export type IInboxChangedEvent = {
  user_id?: string;
  unread_count: number;
  kind?: InboxItemKind | string | null;
  conversation_id?: string | null;
};

export const inbox = {
  /** aioncore ≥ M7 E5-4; older cores answer 404 and the UI hides the inbox. */
  list: httpGet<IInboxListResponse, { unread_only?: boolean; before?: number; limit?: number }>((p) => {
    const params = new URLSearchParams();
    if (p?.unread_only) params.set('unread_only', 'true');
    if (p?.before) params.set('before', String(p.before));
    if (p?.limit) params.set('limit', String(p.limit));
    const qs = params.toString();
    return `/api/inbox${qs ? `?${qs}` : ''}`;
  }),
  markRead: httpPost<IInboxMarkReadResponse, { id: string }>(
    (p) => `/api/inbox/${encodeURIComponent(p.id)}/read`,
    () => ({})
  ),
  markAllRead: httpPost<IInboxMarkReadResponse, void>('/api/inbox/read-all', () => ({})),
  changed: wsEmitter<IInboxChangedEvent>('inbox.changed'),
};

/**
 * M8 E9 paired mobile devices. User-session only: Core answers 403
 * `DEVICE_MANAGEMENT_REQUIRES_USER` to device/agent tokens.
 */

/**
 * M9 E15 local-kb. Default OFF. Not KnowHub / experience library.
 * Not auto-injected into daily chat.
 */
export const localKb = {
  getSettings: httpGet<LocalKbSettings, void>('/api/local-kb/settings'),
  updateSettings: httpPut<LocalKbSettings, UpdateLocalKbSettingsRequest>('/api/local-kb/settings'),
  listSources: httpGet<LocalKbSource[], void>('/api/local-kb/sources'),
  createSource: httpPost<LocalKbSource, CreateLocalKbSourceRequest>('/api/local-kb/sources'),
  deleteSource: httpDelete<void, { id: string }>((p) => `/api/local-kb/sources/${encodeURIComponent(p.id)}`),
  search: httpPost<LocalKbSearchHit[], LocalKbSearchRequest>('/api/local-kb/search'),
};

export const device = {
  list: httpGet<IDevice[], void>('/api/auth/devices'),
  rename: httpPatch<IDevice, { id: string; name: string }>(
    (p) => `/api/auth/devices/${encodeURIComponent(p.id)}`,
    (p) => ({ name: p.name })
  ),
  /** 204 on success. */
  revoke: httpDelete<void, { id: string }>((p) => `/api/auth/devices/${encodeURIComponent(p.id)}`),
  setPush: httpPut<IDevice, ISetDevicePushInput>(
    (p) => `/api/auth/devices/${encodeURIComponent(p.id)}/push`,
    (p) => (p.push_kind === 'im' ? { push_kind: 'im', push_target: p.push_target } : { push_kind: 'none' })
  ),
  pairing: {
    create: httpPost<IDevicePairingOffer, void>('/api/auth/devices/pair/offers', () => ({})),
    get: httpGet<IDevicePairingView, { offer_id: string }>(
      (p) => `/api/auth/devices/pair/offers/${encodeURIComponent(p.offer_id)}`
    ),
    reject: httpPost<IDevicePairingView, { offer_id: string }>(
      (p) => `/api/auth/devices/pair/offers/${encodeURIComponent(p.offer_id)}/reject`,
      () => ({})
    ),
    changed: wsEmitter<IDevicePairingView>('device.pairing'),
  },
};

/** Build `?a=1&b=x` from the defined, non-empty audit filters. */
export function buildAuditQueryString(query: IAuditQuery | undefined): string {
  if (!query) return '';
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : '';
}

/**
 * M8 E12 governance: roles, agent run permissions and launch policies.
 * User-session only (Core answers 403 `GOVERNANCE_REQUIRES_USER` to device and
 * agent tokens). Every change is written to the audit ledger by Core.
 */
export const governance = {
  me: httpGet<IGovernanceMe, void>('/api/governance/me'),
  policies: httpGet<IGovernancePolicies, void>('/api/governance/policies'),
  setPolicy: httpPut<IGovernancePolicies, { key: string; value: unknown }>(
    (p) => `/api/governance/policies/${encodeURIComponent(p.key)}`,
    (p) => ({ value: p.value })
  ),
  roles: httpGet<IGovernanceRoles, void>('/api/governance/roles'),
  setRole: httpPut<IGovernanceRoles, { user_id: string; role: string }>(
    (p) => `/api/governance/roles/${encodeURIComponent(p.user_id)}`,
    (p) => ({ role: p.role })
  ),
  agentPermissions: httpGet<IAgentPermissions, void>('/api/governance/agent-permissions'),
  setAgentPermission: httpPut<IAgentPermissions, ISetAgentPermissionInput>(
    '/api/governance/agent-permissions',
    (p) => ({ subject_kind: p.subject_kind, subject_id: p.subject_id, allowed_roles: p.allowed_roles })
  ),
};

/** M8 E12 append-only audit ledger (read / verify / CSV export). */
export const audit = {
  /** Newest first; page backwards with `before_seq = next_before_seq`. */
  events: httpGet<IAuditEventPage, IAuditQuery | undefined>((q) => `/api/audit/events${buildAuditQueryString(q)}`),
  /** Re-hash the whole chain. */
  verify: httpGet<IAuditChainVerification, void>('/api/audit/verify'),
  /** RFC 4180 CSV in chain order. */
  exportCsv: httpGet<string, IAuditQuery | undefined>((q) => `/api/audit/export.csv${buildAuditQueryString(q)}`, {
    responseType: 'text',
  }),
};

export const channel = {
  getPluginStatus: withResponseMap(httpGet<RawPluginStatus[], void>('/api/channel/plugins'), (raw) =>
    raw.map(toPluginStatus)
  ),
  enablePlugin: httpPost<void, { plugin_id: string; config: Record<string, unknown> }>('/api/channel/plugins/enable'),
  disablePlugin: httpPost<void, { plugin_id: string }>('/api/channel/plugins/disable'),
  testPlugin: httpPost<
    { success: boolean; bot_username?: string; error?: string },
    { plugin_id: string; token: string; extra_config?: { app_id?: string; app_secret?: string } }
  >('/api/channel/plugins/test'),
  getPendingPairings: withResponseMap(httpGet<RawPairing[], void>('/api/channel/pairings'), (raw) =>
    raw.map(toPairing)
  ),
  approvePairing: httpPost<void, { code: string }>('/api/channel/pairings/approve'),
  rejectPairing: httpPost<void, { code: string }>('/api/channel/pairings/reject'),
  getAuthorizedUsers: withResponseMap(httpGet<RawUser[], void>('/api/channel/users'), (raw) => raw.map(toChannelUser)),
  revokeUser: httpPost<void, { user_id: string }>('/api/channel/users/revoke'),
  getActiveSessions: withResponseMap(httpGet<RawSession[], void>('/api/channel/sessions'), (raw) =>
    raw.map(toChannelSession)
  ),
  getPlatformSettings: httpGet<IChannelPlatformSettings, { platform: string }>(
    (p) => `/api/channel/settings/${encodeURIComponent(p.platform)}`
  ),
  setAssistantSetting: httpPut<void, { platform: string; assistant: IChannelAssistantBindingWrite }>(
    (p) => `/api/channel/settings/${encodeURIComponent(p.platform)}/assistant`,
    (p) => p.assistant
  ),
  setDefaultModelSetting: httpPut<void, { platform: string; default_model: IChannelDefaultModelSetting }>(
    (p) => `/api/channel/settings/${encodeURIComponent(p.platform)}/default-model`,
    (p) => p.default_model
  ),
  syncChannelSettings: httpPost<void, { platform: string }>('/api/channel/settings/sync'),
  pairingRequested: wsMappedEmitter<IChannelPairingRequest>('channel.pairing-requested', (raw) =>
    toPairing(raw as RawPairing)
  ),
  pluginStatusChanged: wsMappedEmitter<{ plugin_id: string; status: IChannelPluginStatus }>(
    'channel.plugin-status-changed',
    (raw) => {
      const r = raw as Record<string, unknown>;
      return {
        plugin_id: r.plugin_id as string,
        status: toPluginStatus(r.status as RawPluginStatus),
      };
    }
  ),
  userAuthorized: wsMappedEmitter<IChannelUser>('channel.user-authorized', (raw) => toChannelUser(raw as RawUser)),
};

// ---------------------------------------------------------------------------
// Agent Hub API — routed to /api/hub/*
// ---------------------------------------------------------------------------

import type { HubExtensionStatus, IHubAgentItem } from '@/common/types/agent/hub';
/** Result of install / update / uninstall; `msg` may contain a catalogue reason code. */
export type HubOperationResponse = {
  success: boolean;
  msg?: string | null;
};

export const hub = {
  getExtensionList: httpGet<IHubAgentItem[], void>('/api/hub/extensions'),
  install: httpPost<HubOperationResponse, { name: string }>('/api/hub/install'),
  uninstall: httpPost<HubOperationResponse, { name: string }>('/api/hub/uninstall'),
  retryInstall: httpPost<HubOperationResponse, { name: string }>('/api/hub/retry-install'),
  checkUpdates: httpPost<{ name: string }[], void>('/api/hub/check-updates'),
  update: httpPost<HubOperationResponse, { name: string }>('/api/hub/update'),
  onStateChanged: wsEmitter<{ name: string; status: HubExtensionStatus | 'failed'; error?: string }>(
    'hub.state-changed'
  ),
};

// ---------------------------------------------------------------------------
// M8 E7 Squad templates — routed to /api/squads/* (aioncore #189).
export const squads = {
  list: httpGet<SquadTemplate[], { include_deleted?: boolean }>(
    (p) => `/api/squads${p?.include_deleted ? '?include_deleted=1' : ''}`
  ),
  get: httpGet<SquadTemplate, { id: string }>((p) => `/api/squads/${encodeURIComponent(p.id)}`),
  create: httpPost<SquadTemplate, SquadTemplateInput>('/api/squads'),
  update: httpPatch<SquadTemplate, { id: string; updates: SquadTemplatePatch }>(
    (p) => `/api/squads/${encodeURIComponent(p.id)}`,
    (p) => p.updates
  ),
  remove: httpDelete<{ id: string; deleted_at: number }, { id: string }>(
    (p) => `/api/squads/${encodeURIComponent(p.id)}`
  ),
  preview: httpGet<SquadPreview, { id: string }>((p) => `/api/squads/${encodeURIComponent(p.id)}/preview`),
  instantiate: withResponseMap(
    httpPost<
      {
        squad_template_id: string;
        team: unknown;
        work_item_id?: string;
        worktree?: SquadWorkItemWorktree;
      },
      { id: string; input: SquadInstantiateInput }
    >(
      (p) => `/api/squads/${encodeURIComponent(p.id)}/instantiate`,
      (p) => p.input
    ),
    (res) => ({
      squad_template_id: res.squad_template_id,
      team: fromBackendTeam(res.team),
      work_item_id: res.work_item_id ?? null,
      // M8 Q12 (aioncore ≥ #201): the work item's shared worktree, when one is used.
      worktree: res.worktree ?? null,
    })
  ),
  // Enterprise Squad workflow blueprints (aioncore #332)
  listBlueprints: httpGet<SquadBlueprint[], void>('/api/squads/blueprints'),
  getBlueprint: httpGet<SquadBlueprint, { id: string }>((p) => `/api/squads/blueprints/${encodeURIComponent(p.id)}`),
  createFromBlueprint: httpPost<SquadTemplate, { id: string; input?: SquadBlueprintCreateInput }>(
    (p) => `/api/squads/blueprints/${encodeURIComponent(p.id)}/create`,
    (p) => p.input ?? {}
  ),
  launchBlueprint: withResponseMap(
    httpPost<
      {
        blueprint_id: string;
        squad_template: SquadTemplate;
        work_item_id?: string;
        team: unknown;
        worktree?: SquadWorkItemWorktree;
        seeded_tasks?: ITeamTaskItem[];
      },
      { id: string; input: SquadBlueprintLaunchInput }
    >(
      (p) => `/api/squads/blueprints/${encodeURIComponent(p.id)}/launch`,
      (p) => p.input
    ),
    (res) => ({
      blueprint_id: res.blueprint_id,
      squad_template: res.squad_template,
      work_item_id: res.work_item_id ?? null,
      team: fromBackendTeam(res.team),
      worktree: res.worktree ?? null,
      seeded_tasks: Array.isArray(res.seeded_tasks) ? res.seeded_tasks : [],
    })
  ),
};

// Team Mode API — routed to /api/teams/*
// ---------------------------------------------------------------------------

export type { IAddTeamAssistantParams, ICreateTeamParams } from './teamMapper';

export type IRealtimeReconnectedEvent = {
  timestamp: number;
};

export const realtime = {
  reconnected: wsEmitter<IRealtimeReconnectedEvent>('realtime.reconnected'),
  resumeComplete: wsEmitter<unknown>('resume.complete'),
};

export const team = {
  create: withResponseMap(
    httpPost<TTeam, ICreateTeamParams>('/api/teams', (p) => ({
      name: p.name,
      agents: p.agents.map(toBackendAssistant),
      ...(p.workspace ? { workspace: p.workspace } : {}),
    })),
    fromBackendTeam
  ),
  list: withResponseMap(
    httpGet<TTeam[], { user_id: string }>((p) => `/api/teams?user_id=${encodeURIComponent(p.user_id)}`),
    fromBackendTeamList
  ),
  get: withResponseMap(
    httpGet<TTeam | null, { id: string }>((p) => `/api/teams/${p.id}`),
    fromBackendTeamOptional
  ),
  remove: httpDelete<void, { id: string }>((p) => `/api/teams/${p.id}`),
  addAgent: withResponseMap(
    httpPost<TeamAssistant, IAddTeamAssistantParams>(
      (p) => `/api/teams/${p.team_id}/agents`,
      (p) => ({ assistant: toBackendAssistant(p.assistant) })
    ),
    fromBackendAssistant
  ),
  removeAgent: httpDelete<void, { team_id: string; slot_id: string }>(
    (p) => `/api/teams/${p.team_id}/agents/${p.slot_id}`
  ),
  stop: httpDelete<void, { team_id: string }>((p) => `/api/teams/${p.team_id}/session`),
  ensureSession: httpPost<void, { team_id: string }>((p) => `/api/teams/${p.team_id}/session`),
  getConfigOptions: httpGet<GetConfigOptionsResponse, { team_id: string; conversation_id: string }>(
    (p) => `/api/teams/${p.team_id}/conversations/${encodeURIComponent(p.conversation_id)}/config-options`
  ),
  setConfigOption: httpPut<
    SetConfigOptionResponse,
    { team_id: string; conversation_id: string; option_id: string; value: string }
  >(
    (p) =>
      `/api/teams/${p.team_id}/conversations/${encodeURIComponent(p.conversation_id)}/config-options/${encodeURIComponent(p.option_id)}`,
    (p): SetConfigOptionRequest => ({ value: p.value })
  ),
  activeLease: httpPost<void, { team_id: string }>(
    (p) => `/api/teams/${p.team_id}/active-lease`,
    () => undefined
  ),
  renameAgent: httpPatch<void, { team_id: string; slot_id: string; new_name: string }>(
    (p) => `/api/teams/${p.team_id}/agents/${p.slot_id}/name`,
    (p) => ({ name: p.new_name })
  ),
  updateAgentModel: httpPatch<void, { team_id: string; slot_id: string; model_id: string }>(
    (p) => `/api/teams/${p.team_id}/agents/${p.slot_id}/model`,
    (p) => ({ model_id: p.model_id })
  ),
  renameTeam: httpPatch<void, { id: string; name: string }>(
    (p) => `/api/teams/${p.id}/name`,
    (p) => ({ name: p.name })
  ),
  setSessionMode: httpPost<void, { team_id: string; session_mode: string }>(
    (p) => `/api/teams/${p.team_id}/session-mode`,
    (p) => ({ mode: p.session_mode })
  ),
  getRunState: httpGet<ITeamRunStateResponse, { team_id: string }>((p) => `/api/teams/${p.team_id}/run-state`),
  /** M8 E7-5 (aioncore #193): derived Squad run state; null = no tasks and no run yet; 404 team_not_squad. */
  getSquadRun: withResponseMap(
    httpGet<unknown, { team_id: string }>((p) => `/api/teams/${encodeURIComponent(p.team_id)}/squad-run`, {
      silentStatuses: [404],
    }),
    toSquadRunPayload
  ),
  listMailbox: httpGet<ITeamMailboxMessage[], { team_id: string; limit?: number }>(
    (p) => `/api/teams/${p.team_id}/mailbox?limit=${p.limit ?? 500}`
  ),
  listTasks: httpGet<ITeamTaskItem[], { team_id: string; limit?: number; ids?: string[] }>((p) =>
    buildListTasksPath(p)
  ),
  listActivity: httpGet<
    ITeamActivityPage,
    {
      team_id: string;
      limit?: number;
      cursor_ts?: number;
      cursor_id?: string;
      direction?: 'desc' | 'asc';
      kind?: 'all' | 'message' | 'task';
    }
  >((p) => {
    const q = new URLSearchParams();
    if (p.limit != null) q.set('limit', String(p.limit));
    if (p.cursor_ts != null) q.set('cursor_ts', String(p.cursor_ts));
    if (p.cursor_id != null) q.set('cursor_id', p.cursor_id);
    if (p.direction) q.set('direction', p.direction);
    if (p.kind) q.set('kind', p.kind);
    return `/api/teams/${p.team_id}/activity?${q.toString()}`;
  }),
  sendMessage: httpPost<ITeamRunAck, ISendTeamMessageParams>(
    (p) => `/api/teams/${p.team_id}/messages`,
    (p) => ({
      content: p.input,
      files: p.files,
    })
  ),
  sendMessageToAgent: httpPost<ITeamRunAck, ISendTeamAgentMessageParams>(
    (p) => `/api/teams/${p.team_id}/agents/${p.slot_id}/messages`,
    (p) => ({
      content: p.input,
      files: p.files,
    })
  ),
  interruptAgent: httpPost<ITeamInterruptAgentResponse, IInterruptTeamAgentParams>(
    (p) => `/api/teams/${p.team_id}/agents/${p.slot_id}/interrupt`,
    (p) => ({
      message: p.input,
      files: p.files,
      reason: p.reason,
      queued_policy: p.queued_policy ?? 'retain',
    })
  ),
  attachAgent: httpPost<void, { team_id: string; slot_id: string }>(
    (p) => `/api/teams/${p.team_id}/agents/${p.slot_id}/attach`
  ),
  /**
   * Force-restart a team member's agent runtime (kill the cached CLI process
   * and rebuild it via the team attach chain, preserving the resume anchor).
   * Synchronous: resolves once the member is Ready again. Returns HTTP 409
   * with code TEAM_MEMBER_BUSY while the member is mid-reply.
   */
  restartAgentRuntime: httpPost<void, { team_id: string; slot_id: string }>(
    (p) => `/api/teams/${p.team_id}/agents/${p.slot_id}/runtime/restart`
  ),
  resetAgentContext: httpPost<TeamContextResetResponse, { team_id: string; slot_id: string }>(
    (p) => `/api/teams/${p.team_id}/agents/${p.slot_id}/context/reset`
  ),
  cancelRun: httpPost<void, ICancelTeamRunParams>(
    (p) => `/api/teams/${p.team_id}/runs/${p.team_run_id}/cancel`,
    (p) => ({
      target_slot_id: p.target_slot_id,
      reason: p.reason,
    })
  ),
  cancelChildTurn: httpPost<void, ICancelTeamChildTurnParams>(
    (p) => `/api/teams/${p.team_id}/runs/${p.team_run_id}/agents/${p.slot_id}/cancel`,
    (p) => ({
      reason: p.reason,
    })
  ),
  pauseSlotWork: httpPost<void, IPauseTeamSlotParams>(
    (p) => `/api/teams/${p.team_id}/runs/${p.team_run_id}/agents/${p.slot_id}/pause`,
    (p) => ({
      reason: p.reason,
    })
  ),
  agentStatusChanged: wsEmitter<ITeamAgentStatusEvent>('team.agentStatusChanged'),
  agentSpawned: wsEmitter<ITeamAgentSpawnedEvent>('team.agentSpawned'),
  agentRemoved: wsEmitter<ITeamAgentRemovedEvent>('team.agentRemoved'),
  agentRenamed: wsEmitter<ITeamAgentRenamedEvent>('team.agentRenamed'),
  agentRuntimeStatusChanged: wsEmitter<ITeamAgentRuntimeStatusEvent>('team.agentRuntimeStatusChanged'),
  listChanged: wsEmitter<ITeamListChangedEvent>('team.listChanged'),
  created: wsEmitter<ITeamCreatedEvent>('team.created'),
  removed: wsEmitter<ITeamRemovedEvent>('team.removed'),
  renamed: wsEmitter<ITeamRenamedEvent>('team.renamed'),
  teammateMessage: wsEmitter<ITeamTeammateMessageEvent>('team.teammateMessage'),
  sessionStatusChanged: wsEmitter<ITeamSessionStatusChangedEvent>('team.sessionStatusChanged'),
  taskChanged: wsEmitter<ITeamTaskChangedEvent>('team.taskChanged'),
  mailboxChanged: wsEmitter<ITeamMailboxChangedEvent>('team.mailboxChanged'),
  sessionChanged: wsEmitter<ITeamSessionChangedEvent>('team.sessionChanged'),
  runAccepted: wsEmitter<ITeamRunEvent>('team.runAccepted'),
  runStarted: wsEmitter<ITeamRunEvent>('team.runStarted'),
  runUpdated: wsEmitter<ITeamRunEvent>('team.runUpdated'),
  runCompleted: wsEmitter<ITeamRunEvent>('team.runCompleted'),
  runCancelled: wsEmitter<ITeamRunEvent>('team.runCancelled'),
  runFailed: wsEmitter<ITeamRunEvent>('team.runFailed'),
  childTurnStarted: wsEmitter<ITeamChildTurnEvent>('team.childTurnStarted'),
  childTurnCompleted: wsEmitter<ITeamChildTurnEvent>('team.childTurnCompleted'),
  childTurnCancelled: wsEmitter<ITeamChildTurnEvent>('team.childTurnCancelled'),
  slotWorkChanged: wsEmitter<ITeamSlotWorkChangedEvent>('team.slotWorkChanged'),
};

export const sidebar = {
  // First screen: pinned → project area (real projects + dir pseudo-groups) → chats.
  // `win` is a repeated query param (one per group to widen); `limit` caps items per group.
  get: withResponseMap(
    httpGet<import('@/common/types/sidebar').SidebarResponse, { limit?: number; win?: string[]; archived?: boolean }>(
      (p) => {
        const params = new URLSearchParams();
        if (p.limit) params.set('limit', String(p.limit));
        for (const w of p.win ?? []) params.append('win', w);
        // Flip the read to the archive slice. The archived page reuses this same
        // grouped read model — only the backend `archived_at` predicate changes.
        if (p.archived) params.set('archived', 'true');
        const qs = params.toString();
        return `/api/sidebar${qs ? `?${qs}` : ''}`;
      }
    ),
    fromApiSidebar
  ),
  // One more window of a single group (the "+10" paging). `scope` is the group token,
  // `cursor` the keyset cursor from the previous page. `archived` pages the archive
  // slice (mirrors `get`) — the archived management page pages its groups this way.
  items: withResponseMap(
    httpGet<
      import('@/common/types/sidebar').SidebarItemsResponse,
      { scope: string; cursor?: string; limit?: number; archived?: boolean }
    >((p) => {
      const params = new URLSearchParams();
      params.set('scope', p.scope);
      if (p.cursor) params.set('cursor', p.cursor);
      if (p.limit) params.set('limit', String(p.limit));
      if (p.archived) params.set('archived', 'true');
      return `/api/sidebar/items?${params.toString()}`;
    }),
    fromApiSidebarItems
  ),
  // Remove a project and everything classified into its group (teams + standalone
  // conversations), BR-19 "所见即所删". With `dry_run` nothing is deleted and the
  // response reports the counts that *would* be removed (used for the confirm
  // dialog). A missing / non-standard project maps to 404.
  removeProject: httpDelete<
    import('@/common/types/sidebar').RemoveProjectResult,
    { project_id: string; dry_run?: boolean }
  >((p) => `/api/sidebar/project/${encodeURIComponent(p.project_id)}${p.dry_run ? '?dry_run=true' : ''}`),
  // Archive a conversation/team (moves its slice out of the active sidebar and
  // unpins it). Team members cascade with the team. Both take no body; a missing
  // or foreign id maps to 404.
  archive: httpPost<void, { item_type: import('@/common/types/sidebar').OrderItemType; item_id: string }>(
    (p) => `/api/sidebar/${p.item_type}/${encodeURIComponent(p.item_id)}/archive`,
    () => undefined
  ),
  // Restore an archived conversation/team to the active sidebar.
  unarchive: httpPost<void, { item_type: import('@/common/types/sidebar').OrderItemType; item_id: string }>(
    (p) => `/api/sidebar/${p.item_type}/${encodeURIComponent(p.item_id)}/unarchive`,
    () => undefined
  ),
  // Empty the archive: hard-delete every archived team (members cascade) and every
  // independent archived conversation. Returns the removed counts.
  deleteArchived: httpDelete<import('@/common/types/sidebar').ArchiveDeleteResult>('/api/sidebar/archived'),
  // Permanently delete a single archived unit (a conversation row or a team, whose
  // members cascade). The id is validated against the archived slice — an active,
  // foreign, or team-member id maps to 404.
  deleteArchivedItem: httpDelete<void, { item_type: import('@/common/types/sidebar').OrderItemType; item_id: string }>(
    (p) => `/api/sidebar/archived/${p.item_type}/${encodeURIComponent(p.item_id)}`
  ),
  // Archive an entire standard project in one request: every unit classified into
  // its group (teams cascade to members, path-merged unbound conversations
  // included) moves to the archive slice and is unpinned. Dir pseudo-groups have
  // no project_id and instead loop `archive` over their items. Missing /
  // non-standard project maps to 404.
  archiveProject: httpPost<void, { project_id: string }>(
    (p) => `/api/sidebar/project/${encodeURIComponent(p.project_id)}/archive`,
    () => undefined
  ),
  // Restore an entire archived standard project in one request.
  unarchiveProject: httpPost<void, { project_id: string }>(
    (p) => `/api/sidebar/project/${encodeURIComponent(p.project_id)}/unarchive`,
    () => undefined
  ),
  // Hard-delete every archived unit of a standard project (teams cascade). The
  // project record is kept. Returns the removed counts. Missing / non-standard
  // project maps to 404.
  deleteArchivedProject: httpDelete<import('@/common/types/sidebar').ArchiveDeleteResult, { project_id: string }>(
    (p) => `/api/sidebar/archived/project/${encodeURIComponent(p.project_id)}`
  ),
};

export type ContextSegmentSource = 'reported' | 'estimated' | 'unavailable';

export interface IContextBreakdownSegment {
  key: string;
  label: string;
  tokens: number;
  source: ContextSegmentSource;
}

/** `GET /api/conversations/{id}/context-breakdown`; segments sum to `used`. */
export interface IContextBreakdown {
  conversation_id: string;
  used?: number | null;
  size?: number | null;
  source: ContextSegmentSource;
  segments: IContextBreakdownSegment[];
}

/**
 * 3.0 C7 `@assistant` delegation (`/api/conversations/{id}/delegation*`,
 * aioncore ≥ 0.6). Picking an assistant in the `@` menu is the only grant;
 * older cores answer 404 and the UI hides delegation.
 */
/** 3.0 U4: runtime agent readiness (Core C5). */
export const agentPreflight = {
  list: httpGet<AgentPreflight[], void>('/api/agents/preflight', { silentStatuses: [404] }),
};

/** 3.0 U9: remote approve-to-execute (Core C9). */
export const remoteApproval = {
  listForTask: httpGet<ApprovalRequest[], { task_session_id: string }>(
    (p) => `/api/task-sessions/${encodeURIComponent(p.task_session_id)}/approval-requests`,
    { silentStatuses: [404] }
  ),
  issue: httpPost<
    ApprovalRequest,
    { task_session_id: string; kind: ApprovalRequestKind; strategy?: string; target_branch?: string }
  >(
    (p) => `/api/task-sessions/${encodeURIComponent(p.task_session_id)}/approval-requests`,
    (p) => ({ kind: p.kind, strategy: p.strategy, target_branch: p.target_branch })
  ),
  settings: {
    get: httpGet<RemoteApprovalSettings, void>('/api/remote-approval/settings', { silentStatuses: [404] }),
    set: httpPut<RemoteApprovalSettings, RemoteApprovalSettings>('/api/remote-approval/settings'),
  },
  approvers: {
    list: httpGet<RemoteApprover[], void>('/api/remote-approval/approvers', { silentStatuses: [404] }),
    add: httpPost<RemoteApprover, { platform_type: string; platform_user_id: string }>(
      '/api/remote-approval/approvers'
    ),
    remove: httpDelete<void, { platform_type: string; platform_user_id: string }>(
      (p) =>
        `/api/remote-approval/approvers/${encodeURIComponent(p.platform_type)}/${encodeURIComponent(p.platform_user_id)}`
    ),
  },
  changed: wsEmitter<ApprovalRequestChangedEvent>('approval.request.changed'),
};

export const delegation = {
  grant: httpPost<void, { conversation_id: string; assistant_ids: string[] }>(
    (p) => `/api/conversations/${encodeURIComponent(p.conversation_id)}/delegation-grants`,
    (p) => ({ assistant_ids: p.assistant_ids })
  ),
  list: httpGet<Delegation[], { conversation_id: string }>(
    (p) => `/api/conversations/${encodeURIComponent(p.conversation_id)}/delegations`,
    { silentStatuses: [404] }
  ),
};
