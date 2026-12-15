/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { agentLibraryPath } from '@renderer/pages/agent-center/agentLibraryRoutes';
import { ipcBridge } from '@/common';
import { buildGuidSlashCommands } from '@/common/chat/slash/guidSlashCommands';
import type { SlashCommandItem } from '@/common/chat/slash/types';
import type { IMcpServer, TProviderWithModel } from '@/common/config/storage';
import { resolveLocaleKey } from '@/common/utils';
import type { AssistantDetail } from '@/common/types/agent/assistantTypes';

import { useInputFocusRing } from '@/renderer/hooks/chat/useInputFocusRing';
import { appendPromptToDraft } from '@/renderer/hooks/chat/useSendBoxDraft';
import { getFuzzyMatchIndices, useSlashCommandController } from '@/renderer/hooks/chat/useSlashCommandController';
import SlashCommandMenu, { type SlashCommandMenuItem } from '@/renderer/components/chat/SlashCommandMenu';
import GuidAgentPicker from './components/GuidAgentPicker';
import GuidActionRow from './components/GuidActionRow';
import GuidInputCard from './components/GuidInputCard';
import GuidModelSelector from './components/GuidModelSelector';
import GuidStarters from './components/GuidStarters';
import GuidQuickAccess, { selectRecentConversations } from './components/GuidQuickAccess';
import { withStarterSkill } from './starters';
import { useAgentPreflight } from '@/renderer/pages/agent-center/useAgentPreflight';
import FirstRunGuide from './firstRun/FirstRunGuide';
import { useFirstRun } from './firstRun/useFirstRun';
import WhatsNewDialog from './firstRun/WhatsNewDialog';
import { addRecentWorkspace } from '@/renderer/components/workspace';
import { useConversationHistoryContextSafe } from '@/renderer/hooks/context/ConversationHistoryContext';
import { useNeedsYou } from '@/renderer/hooks/system/needsYou/needsYouStore';
import { useGuidAssistantSelection } from './hooks/useGuidAssistantSelection';
import { useGuidInput } from './hooks/useGuidInput';
import { useGuidModelSelection } from './hooks/useGuidModelSelection';
import { useGuidSend, type GuidWorkspaceMode } from './hooks/useGuidSend';
import GuidWorktreeToggle from './components/GuidWorktreeToggle';
import ComposerRuntimeButton from '@/renderer/components/composer/ComposerRuntimeButton';
import ComposerSendControl, { type ComposerSendAction } from '@/renderer/components/composer/ComposerSendControl';
import { ComposerHostChip } from '@/renderer/components/composer/ComposerContextChips';
import { useUnifiedComposerEnabled } from '@/renderer/components/composer/composerSetting';
import { useHostSignal } from '@/renderer/components/layout/StatusBar/useStatusBarSignals';
import NewTaskDialog, { titleFromPrompt } from '@/renderer/pages/tasks/NewTaskDialog';
import { buildGuidRuntimeSections } from './utils/guidRuntimeSections';
import { useLayoutContext } from '@/renderer/hooks/context/LayoutContext';
import { useWorktreeAvailability } from '@/renderer/pages/conversation/fanout/useWorktreeCapability';
import { useWorktreePreparation } from '@/renderer/pages/conversation/fanout/useWorktreePreparation';
import { useFanoutSupported } from '@/renderer/pages/conversation/fanout/useFanoutSupported';
import { defaultSlotAssistants } from '@/renderer/pages/conversation/fanout/fanoutModel';
import WorktreePreparingCard from '@/renderer/pages/conversation/fanout/WorktreePreparingCard';
import { useTypewriterPlaceholder } from './hooks/useTypewriterPlaceholder';
import { ensureBackendMcpCatalog, type McpCatalogStatus } from '@/renderer/hooks/mcp/catalog';
import { resolveGuidAssistantDefaults } from './utils/assistantDefaults';
import SpeechInputButton from '@/renderer/components/chat/SpeechInputButton';
import { chatFileRefPath, uploadFileRef } from '@/common/types/chatFile';
import { useOpenFileSelector } from '@/renderer/hooks/file/useOpenFileSelector';
import { appendSpeechTranscript } from '@/renderer/hooks/system/useSpeechInput';
import { useLiveTranscriptInsertion } from '@/renderer/hooks/system/useLiveTranscriptInsertion';
import { ConfigProvider } from '@arco-design/web-react';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import useSWR from 'swr';
import type { WorktreeEstimate } from '@/common/types/worktree';
import type { AgentCenterRunPlan } from '@/common/types/agent/agentCenterTypes';
import styles from './index.module.css';

type GuidNavigationState = {
  resetAssistant?: boolean;
  selectedAssistantId?: string;
  prefillPrompt?: string;
  prefillFiles?: string[];
  preservePrefillDraft?: boolean;
  focusPrefill?: boolean;
  workspace?: string;
  agentCenterPreviewMode?: 'draft' | 'published';
  agentCenterRunPlan?: AgentCenterRunPlan['create_conversation'];
  agentWorkflowStartAssistantId?: string;
  agentWorkflowRetryRunId?: string;
  agentWorkflowResumeRunId?: string;
  agentWorkflowResumeExecutionId?: string;
  agentWorkflowResumeMessage?: string;
  agentWorkflowInputPlaceholder?: string;
  agentCenterReturnTo?: string;
  /** Agent Center "fan-out trial" (E3-5 beta): open in Fan-out mode with this assistant in slot 1. */
  agentCenterFanoutTrial?: boolean;
  [key: string]: unknown;
};

const GuidPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const guidContainerRef = useRef<HTMLDivElement>(null);
  const { activeBorderColor, inactiveBorderColor, activeShadow } = useInputFocusRing();

  const localeKey = resolveLocaleKey(i18n.language);
  const isGuidMobile = Boolean(useLayoutContext()?.isMobile);

  // --- Skills state ---
  // Skill metadata comes from the database-backed catalog. Built-in auto-inject
  // skills default checked; the rest are opt-in per conversation or pre-checked
  // by assistant defaults.
  const [allSkills, setAllSkills] = useState<Array<{ name: string; description: string; isAuto: boolean }>>([]);
  const [guidDisabledBuiltinSkills, setGuidDisabledBuiltinSkills] = useState<string[] | undefined>(undefined);
  const [guidEnabledSkills, setGuidEnabledSkills] = useState<string[] | undefined>(undefined);
  const [availableMcpServers, setAvailableMcpServers] = useState<IMcpServer[]>([]);
  const [guidSelectedMcpServerIds, setGuidSelectedMcpServerIds] = useState<string[] | undefined>(undefined);

  useEffect(() => {
    ipcBridge.fs.listAvailableSkills
      .invoke()
      .then((availableSkills) => {
        setAllSkills(
          availableSkills.map((s) => ({
            name: s.name,
            description: s.description,
            isAuto: s.source === 'builtin' && s.is_auto_inject,
          }))
        );
      })
      .catch(() => setAllSkills([]));
  }, []);

  // C-06: until the catalog is `ready`, the send path leaves `selected_*`
  // out of the create request instead of sending an empty allowlist.
  const [mcpCatalogStatus, setMcpCatalogStatus] = useState<McpCatalogStatus>('loading');
  const loadMcpCatalog = useCallback(() => {
    setMcpCatalogStatus('loading');
    void ensureBackendMcpCatalog()
      .then(({ allServers }) => {
        setAvailableMcpServers(allServers);
        setMcpCatalogStatus('ready');
      })
      .catch((error) => {
        console.error('[GuidPage] Failed to load MCP catalog:', error);
        setAvailableMcpServers([]);
        setMcpCatalogStatus('failed');
      });
  }, []);

  useEffect(() => {
    loadMcpCatalog();
  }, [loadMcpCatalog]);

  const handleToggleSkill = useCallback((skillName: string, isAuto: boolean) => {
    if (isAuto) {
      setGuidDisabledBuiltinSkills((prev) => {
        const list = prev ?? [];
        return list.includes(skillName) ? list.filter((s) => s !== skillName) : [...list, skillName];
      });
    } else {
      setGuidEnabledSkills((prev) => {
        const list = prev ?? [];
        return list.includes(skillName) ? list.filter((s) => s !== skillName) : [...list, skillName];
      });
    }
  }, []);

  const handleToggleMcpServer = useCallback((serverId: string) => {
    setGuidSelectedMcpServerIds((prev) => {
      const current = prev ?? [];
      return current.includes(serverId) ? current.filter((id) => id !== serverId) : [...current, serverId];
    });
  }, []);

  // --- Hooks ---
  const navState = location.state as GuidNavigationState | null;
  const resetAssistantRequested = navState?.resetAssistant === true;
  const preselectAssistantId = navState?.selectedAssistantId;
  const agentSelection = useGuidAssistantSelection({
    resetAssistant: resetAssistantRequested,
    preselectAssistantId,
    locationKey: location.key,
  });
  const modelSelection = useGuidModelSelection();

  const guidInput = useGuidInput({
    locationState: location.state as { workspace?: string } | null,
  });
  // The `/open` builtin + attach picker browse the backend machine's filesystem
  // (native dialog / server-fs) → `local` refs, not uploads.
  const { onSlashBuiltinCommand } = useOpenFileSelector({
    onFilesSelected: guidInput.handleFilesPicked,
  });
  // Display/remove lanes stay path-based; the ref kind is carried only by the
  // send path (useGuidSend).
  const displayFilePaths = useMemo(() => guidInput.files.map(chatFileRefPath), [guidInput.files]);

  const resetMentionOpen = useCallback<React.Dispatch<React.SetStateAction<boolean>>>(() => {}, []);
  const resetMentionQuery = useCallback<React.Dispatch<React.SetStateAction<string | null>>>(() => {}, []);
  const resetMentionActiveIndex = useCallback<React.Dispatch<React.SetStateAction<number>>>(() => {}, []);

  const selectedAssistantId = agentSelection.selectedAssistantId;
  const hasSelectedAssistant = selectedAssistantId !== null;
  const { data: selectedAssistantDetail } = useSWR(
    selectedAssistantId ? `guid.assistant.detail.${selectedAssistantId}.${localeKey}` : null,
    async (): Promise<AssistantDetail | null> =>
      ipcBridge.assistants.get
        .invoke({ id: selectedAssistantId!, locale: localeKey })
        .catch((_error: unknown): AssistantDetail | null => null)
  );
  const resolvedAssistantDefaults = useMemo(
    () => resolveGuidAssistantDefaults(selectedAssistantDetail),
    [selectedAssistantDetail]
  );
  const selectedSkillNames = useMemo(() => {
    const disabledBuiltinSkillSet = new Set(
      guidDisabledBuiltinSkills ?? resolvedAssistantDefaults.disabledBuiltinSkillIds
    );
    const enabledSkillSet = new Set(guidEnabledSkills ?? resolvedAssistantDefaults.skillIds);

    return allSkills
      .filter((skill) => (skill.isAuto ? !disabledBuiltinSkillSet.has(skill.name) : enabledSkillSet.has(skill.name)))
      .map((skill) => skill.name);
  }, [
    allSkills,
    guidDisabledBuiltinSkills,
    guidEnabledSkills,
    resolvedAssistantDefaults.disabledBuiltinSkillIds,
    resolvedAssistantDefaults.skillIds,
  ]);
  const skillDescriptionByName = useMemo(
    () => new Map(allSkills.map((skill) => [skill.name, skill.description])),
    [allSkills]
  );
  const guidBuiltinSlashCommands = useMemo<SlashCommandItem[]>(
    () => [
      {
        name: 'open',
        description: t('conversation.workspace.addFile', { defaultValue: 'Add File' }),
        kind: 'builtin',
        source: 'builtin',
      },
    ],
    [t]
  );
  const guidSlashCommands = useMemo(
    () =>
      buildGuidSlashCommands({
        builtinCommands: guidBuiltinSlashCommands,
        agentCommands: agentSelection.currentAgentAvailableCommands,
        selectedSkills: selectedSkillNames,
        descriptionByName: skillDescriptionByName,
        skillFallbackDescription: t('conversation.skills.slashHint', { defaultValue: 'Skill' }),
      }),
    [
      agentSelection.currentAgentAvailableCommands,
      guidBuiltinSlashCommands,
      selectedSkillNames,
      skillDescriptionByName,
      t,
    ]
  );
  const slashController = useSlashCommandController({
    input: guidInput.input,
    commands: guidSlashCommands,
    onExecuteBuiltin: (name) => {
      onSlashBuiltinCommand(name);
      guidInput.setInput('');
    },
    onSelectTemplate: (name) => {
      guidInput.setInput(`/${name} `);
    },
  });
  const slashMenuItems = useMemo<SlashCommandMenuItem[]>(
    () =>
      slashController.filteredCommands.map((command) => ({
        key: command.name,
        label: `/${command.name}`,
        description: command.description,
        badge: command.hint,
        highlightIndices: slashController.query
          ? getFuzzyMatchIndices(command.name, slashController.query)?.map((index) => index + 1)
          : undefined,
      })),
    [slashController.filteredCommands, slashController.query]
  );

  // Worktree mode (M7 E3-3): offered only for a git repo on a capable Core.
  const worktreeAvailability = useWorktreeAvailability(guidInput.dir);
  const worktreePreparation = useWorktreePreparation();
  const [workspaceModeChoice, setWorkspaceModeChoice] = useState<GuidWorkspaceMode>('local');
  const [worktreeBaseRef, setWorktreeBaseRef] = useState('');
  const [worktreeBranch, setWorktreeBranch] = useState('');
  // Fan-out (M7 E3-5): several worktrees at once, offered only when Core ships the API.
  const fanoutSupported = useFanoutSupported(worktreeAvailability.canUseWorktree);
  const [fanoutAssistantIds, setFanoutAssistantIds] = useState<string[]>([]);
  // 3.0 V5 composer preview (desktop widths): one runtime button, send ▾, Host chip.
  const [unifiedComposerSetting] = useUnifiedComposerEnabled();
  const unifiedComposer = unifiedComposerSetting && !isGuidMobile;
  const host = useHostSignal(unifiedComposer);
  // A remote Host runs in the project folder: no separate working copy (D7).
  const isolationBlocked = unifiedComposer && host?.mode === 'remote';
  const effectiveModeChoice: GuidWorkspaceMode =
    isolationBlocked || (workspaceModeChoice === 'fanout' && !fanoutSupported) ? 'local' : workspaceModeChoice;
  const workspaceMode: GuidWorkspaceMode = worktreeAvailability.canUseWorktree ? effectiveModeChoice : 'local';
  const fanoutRepo = workspaceMode === 'fanout' ? guidInput.dir : '';
  const { data: fanoutEstimate } = useSWR(
    fanoutRepo ? ['worktree.estimate', fanoutRepo, worktreeBaseRef.trim()] : null,
    ([, repo_path, base_ref]: [string, string, string]): Promise<WorktreeEstimate | null> =>
      ipcBridge.worktree.estimate.invoke({ repo_path, base_ref: base_ref || undefined }).catch((): null => null),
    { revalidateOnFocus: false }
  );
  const fanoutCandidates = useMemo(
    () =>
      agentSelection.assistants
        .filter((item) => item.enabled !== false)
        .map((item) => ({ id: item.id, name: item.name_i18n?.[localeKey] || item.name })),
    [agentSelection.assistants, localeKey]
  );
  // Agent Center fan-out trial (E3-5 beta). location.state is cleared right
  // after the assistant preselect, so the request is latched here and applied
  // once Fan-out becomes available, i.e. once a git repo is picked.
  const [pendingFanoutTrialId, setPendingFanoutTrialId] = useState<string | null>(null);
  const fanoutTrialRequestId =
    (location.state as GuidNavigationState | null)?.agentCenterFanoutTrial === true
      ? ((location.state as GuidNavigationState).selectedAssistantId ?? null)
      : null;
  useEffect(() => {
    if (fanoutTrialRequestId) setPendingFanoutTrialId(fanoutTrialRequestId);
  }, [fanoutTrialRequestId, location.key]);
  useEffect(() => {
    if (!pendingFanoutTrialId || !fanoutSupported || fanoutCandidates.length === 0) return;
    setFanoutAssistantIds(defaultSlotAssistants(pendingFanoutTrialId, fanoutCandidates));
    setWorkspaceModeChoice('fanout');
    setPendingFanoutTrialId(null);
  }, [pendingFanoutTrialId, fanoutSupported, fanoutCandidates]);

  const handleWorkspaceModeChange = useCallback(
    (mode: GuidWorkspaceMode) => {
      // A manual choice wins over a not-yet-applied fan-out trial request.
      setPendingFanoutTrialId(null);
      if (mode === 'fanout' && fanoutAssistantIds.length === 0) {
        setFanoutAssistantIds(defaultSlotAssistants(agentSelection.selectedAssistantId, fanoutCandidates));
      }
      setWorkspaceModeChoice(mode);
    },
    [agentSelection.selectedAssistantId, fanoutAssistantIds.length, fanoutCandidates]
  );
  const worktreeBusy = worktreePreparation.state.kind === 'creating';

  const send = useGuidSend({
    // Input state
    input: guidInput.input,
    setInput: guidInput.setInput,
    files: guidInput.files,
    setFiles: guidInput.setFiles,
    dir: guidInput.dir,
    setDir: guidInput.setDir,
    setLoading: guidInput.setLoading,
    loading: guidInput.loading,

    // Agent state
    selectedAssistantId: agentSelection.selectedAssistantId,
    selectedAssistantBackend: agentSelection.selectedAssistantBackend,
    selectedMode: agentSelection.selectedMode,
    selectedAcpModel: agentSelection.selectedAcpModel,
    selectedThoughtLevelValue: agentSelection.selectedThoughtLevelValue,
    current_model: modelSelection.current_model,

    guidDisabledBuiltinSkills,
    guidEnabledSkills,
    assistantDefaultSkillIds: resolvedAssistantDefaults.skillIds,
    assistantDefaultDisabledBuiltinSkillIds: resolvedAssistantDefaults.disabledBuiltinSkillIds,
    availableMcpServers,
    mcpCatalogReady: mcpCatalogStatus === 'ready',
    selectedMcpServerIds: guidSelectedMcpServerIds,
    assistantDefaultMcpIds: resolvedAssistantDefaults.mcpIds,
    isGoogleAuth: modelSelection.isGoogleAuth,

    // Mention state reset
    setMentionOpen: resetMentionOpen,
    setMentionQuery: resetMentionQuery,
    setMentionSelectorOpen: resetMentionOpen,
    setMentionActiveIndex: resetMentionActiveIndex,

    // Navigation
    navigate,
    t,
    localeKey,
    agentCenterRunPlan: navState?.agentCenterRunPlan,
    agentWorkflowStartAssistantId: navState?.agentWorkflowStartAssistantId,
    agentWorkflowRetryRunId: navState?.agentWorkflowRetryRunId,
    agentWorkflowResumeRunId: navState?.agentWorkflowResumeRunId,
    agentWorkflowResumeExecutionId: navState?.agentWorkflowResumeExecutionId,
    agentWorkflowResumeMessage: navState?.agentWorkflowResumeMessage,

    workspaceMode,
    worktreeBaseRef,
    worktreeBranch,
    prepareWorktree: worktreePreparation.prepare,
    fanoutAssistantIds,
  });

  // --- Coordinated handlers (depend on multiple hooks) ---
  const handleInputChange = useCallback(
    (value: string) => {
      guidInput.setInput(value);
    },
    [guidInput.setInput]
  );

  const handleInputKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      if (slashController.onKeyDown(event)) {
        return;
      }

      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        // Empty input is allowed — it creates an empty conversation ("start
        // chat"). Mirror the send button's gate so Enter and click behave
        // identically (blocked only while loading or with no assistant).
        if (send.isButtonDisabled) return;
        send.sendMessageHandler();
      }
    },
    [send.isButtonDisabled, send.sendMessageHandler, slashController]
  );

  const handleSelectAssistant = useCallback(
    (assistantId: string) => {
      agentSelection.setSelectedAssistantId(assistantId);
    },
    [agentSelection.setSelectedAssistantId]
  );

  // --- 3.0 V6 home: agent pill + starters ---
  const firstRun = useFirstRun();
  const { byAgentId: preflightByAgent } = useAgentPreflight();
  const historyContext = useConversationHistoryContextSafe();
  const recentConversations = useMemo(
    () => selectRecentConversations(historyContext?.conversations ?? []),
    [historyContext?.conversations]
  );
  const { entries: needsYou } = useNeedsYou();
  const availableSkillNames = useMemo(() => new Set(allSkills.map((skill) => skill.name)), [allSkills]);
  const [starterFocusKey, setStarterFocusKey] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (!starterFocusKey) return;
    // One focus request per pick; later typing must not jump the caret.
    const timer = setTimeout(() => setStarterFocusKey(undefined), 0);
    return () => clearTimeout(timer);
  }, [starterFocusKey]);
  const handleUseStarterPrompt = useCallback(
    (prompt: string, skill?: string) => {
      guidInput.setInput(prompt);
      if (skill) {
        const meta = allSkills.find((item) => item.name === skill);
        if (meta?.isAuto) {
          setGuidDisabledBuiltinSkills((prev) =>
            (prev ?? resolvedAssistantDefaults.disabledBuiltinSkillIds).filter((name) => name !== skill)
          );
        } else {
          setGuidEnabledSkills((prev) => withStarterSkill(prev ?? resolvedAssistantDefaults.skillIds, skill));
        }
      }
      setStarterFocusKey(`starter-${Date.now()}`);
    },
    [
      allSkills,
      guidInput.setInput,
      resolvedAssistantDefaults.disabledBuiltinSkillIds,
      resolvedAssistantDefaults.skillIds,
    ]
  );
  const handlePickStarterFolder = useCallback(() => {
    ipcBridge.dialog.showOpen
      .invoke({ properties: ['openDirectory', 'createDirectory'] })
      .then((dirs) => {
        if (dirs && dirs[0]) {
          addRecentWorkspace(dirs[0]);
          guidInput.setDir(dirs[0]);
        }
      })
      .catch((error) => console.error('[GuidPage] Failed to open directory dialog:', error));
  }, [guidInput.setDir]);
  // Typewriter placeholder
  const typewriterPlaceholder = useTypewriterPlaceholder(t('conversation.welcome.placeholder'));
  const selectedAssistantRecord = useMemo(() => {
    if (!selectedAssistantId) return undefined;
    const selectedId = agentSelection.selectedAssistantId;
    const strippedId = selectedId.replace(/^builtin-/, '');
    const candidates = new Set([selectedId, `builtin-${strippedId}`, strippedId]);
    return agentSelection.assistants.find((item) => candidates.has(item.id));
  }, [agentSelection.assistants, selectedAssistantId, agentSelection.selectedAssistantId]);
  // The agent's own example prompts (none for agents without any); the
  // generic examples live in the home starters instead.
  const selectedAssistantPrompts = useMemo(() => {
    if (!selectedAssistantId) return [];
    return (
      selectedAssistantDetail?.prompts.recommended_i18n?.[localeKey] ||
      selectedAssistantDetail?.prompts.recommended_i18n?.['en-US'] ||
      selectedAssistantDetail?.prompts.recommended ||
      selectedAssistantRecord?.prompts_i18n?.[localeKey] ||
      selectedAssistantRecord?.prompts_i18n?.['en-US'] ||
      selectedAssistantRecord?.prompts ||
      []
    );
  }, [localeKey, selectedAssistantDetail, selectedAssistantRecord, selectedAssistantId]);

  // Sync disabledBuiltinSkills + enabledSkills from assistant detail defaults.
  useEffect(() => {
    if (!selectedAssistantId || !selectedAssistantDetail) {
      setGuidDisabledBuiltinSkills(undefined);
      setGuidEnabledSkills(undefined);
      return;
    }

    const resolvedDefaults = resolveGuidAssistantDefaults(selectedAssistantDetail);
    setGuidDisabledBuiltinSkills(resolvedDefaults.disabledBuiltinSkillIds);
    setGuidEnabledSkills(resolvedDefaults.skillIds);
  }, [selectedAssistantDetail, selectedAssistantId]);

  const appliedAssistantDefaultsKeyRef = useRef<string | null>(null);
  const manualModelSelectionAssistantRef = useRef<string | null>(null);
  const manualThoughtLevelSelectionAssistantRef = useRef<string | null>(null);
  useEffect(() => {
    if (!selectedAssistantId || !selectedAssistantDetail) {
      appliedAssistantDefaultsKeyRef.current = null;
      manualModelSelectionAssistantRef.current = null;
      manualThoughtLevelSelectionAssistantRef.current = null;
      return;
    }

    const signature = JSON.stringify({
      assistantId: selectedAssistantId,
      backend: agentSelection.selectedAssistantBackend,
      defaults: selectedAssistantDetail.defaults,
      preferences: {
        last_model_id: selectedAssistantDetail.preferences.last_model_id,
        last_permission_value: selectedAssistantDetail.preferences.last_permission_value,
        last_thought_level_value: selectedAssistantDetail.preferences.last_thought_level_value,
        last_mcp_ids: selectedAssistantDetail.preferences.last_mcp_ids,
      },
      availableModels: {
        acp: agentSelection.currentAcpCachedModelInfo?.available_models.map((model) => model.id) ?? [],
        aionrs: modelSelection.modelList.map((provider) => ({
          id: provider.id,
          models: provider.models,
        })),
      },
      availableModes: agentSelection.currentAgentModeOptions.map((mode) => mode.value),
      availableThoughtLevels: agentSelection.currentThoughtLevelOption?.options.map((option) => option.value) ?? [],
    });
    if (appliedAssistantDefaultsKeyRef.current === signature) {
      return;
    }
    appliedAssistantDefaultsKeyRef.current = signature;

    const applyAssistantDefaults = async () => {
      const resolvedDefaults = resolveGuidAssistantDefaults(selectedAssistantDetail);
      const effectiveBackend = agentSelection.selectedAssistantBackend;
      const shouldApplyDefaultModel = manualModelSelectionAssistantRef.current !== selectedAssistantId;
      const shouldApplyDefaultThoughtLevel = manualThoughtLevelSelectionAssistantRef.current !== selectedAssistantId;

      if (shouldApplyDefaultModel && effectiveBackend === 'aionrs') {
        if (resolvedDefaults.modelId) {
          const matchedProvider = modelSelection.modelList.find((provider) =>
            provider.models.includes(resolvedDefaults.modelId!)
          );
          if (matchedProvider) {
            await modelSelection.setCurrentModel(
              {
                ...matchedProvider,
                use_model: resolvedDefaults.modelId,
              },
              { persistPreference: false }
            );
          }
        } else {
          await modelSelection.resetCurrentModel({ persistPreference: false });
        }
      } else if (shouldApplyDefaultModel && resolvedDefaults.modelId) {
        const availableModelIds = new Set(agentSelection.currentAcpCachedModelInfo?.available_models.map((m) => m.id));
        agentSelection.setSelectedAcpModel(
          availableModelIds.size === 0 || availableModelIds.has(resolvedDefaults.modelId)
            ? resolvedDefaults.modelId
            : null,
          { persistPreference: false }
        );
      } else if (shouldApplyDefaultModel) {
        agentSelection.setSelectedAcpModel(null, { persistPreference: false });
      }

      if (resolvedDefaults.permissionMode) {
        const availableModeIds = new Set(agentSelection.currentAgentModeOptions.map((mode) => mode.value));
        if (availableModeIds.size === 0 || availableModeIds.has(resolvedDefaults.permissionMode)) {
          agentSelection.setSelectedMode(resolvedDefaults.permissionMode, { persistPreference: false });
        } else {
          const fallbackMode = agentSelection.currentAgentModeOptions[0]?.value;
          if (fallbackMode) {
            agentSelection.setSelectedMode(fallbackMode, { persistPreference: false });
          }
        }
      }
      if (shouldApplyDefaultThoughtLevel && agentSelection.currentThoughtLevelOption) {
        const availableThoughtLevelValues = new Set(
          agentSelection.currentThoughtLevelOption.options.map((option) => option.value)
        );
        if (resolvedDefaults.thoughtLevel && availableThoughtLevelValues.has(resolvedDefaults.thoughtLevel)) {
          agentSelection.setSelectedThoughtLevelValue(resolvedDefaults.thoughtLevel, { persistPreference: false });
        } else {
          const fallbackThoughtLevel =
            agentSelection.currentThoughtLevelOption.currentValue ||
            agentSelection.currentThoughtLevelOption.options[0]?.value ||
            '';
          agentSelection.setSelectedThoughtLevelValue(fallbackThoughtLevel, { persistPreference: false });
        }
      }
      setGuidSelectedMcpServerIds(resolvedDefaults.mcpIds);
    };

    void applyAssistantDefaults().catch((error) => {
      console.error('[GuidPage] Failed to apply assistant defaults:', error);
    });
  }, [
    agentSelection.currentAcpCachedModelInfo?.available_models,
    agentSelection.currentAgentModeOptions,
    agentSelection.currentThoughtLevelOption,
    agentSelection.selectedAssistantBackend,
    agentSelection.setSelectedAcpModel,
    agentSelection.setSelectedMode,
    agentSelection.setSelectedThoughtLevelValue,
    modelSelection.modelList,
    modelSelection.resetCurrentModel,
    modelSelection.setCurrentModel,
    selectedAssistantId,
    selectedAssistantDetail,
  ]);

  const setGuidSelectedMode = useCallback(
    (mode: React.SetStateAction<string>) => {
      agentSelection.setSelectedMode(mode, { persistPreference: !hasSelectedAssistant });
    },
    [agentSelection, hasSelectedAssistant]
  );
  const setGuidSelectedAcpModel = useCallback(
    (model: React.SetStateAction<string | null>) => {
      manualModelSelectionAssistantRef.current = selectedAssistantId;
      agentSelection.setSelectedAcpModel(model, { persistPreference: !hasSelectedAssistant });
    },
    [agentSelection, hasSelectedAssistant, selectedAssistantId]
  );
  const setGuidSelectedThoughtLevel = useCallback(
    (value: string) => {
      manualThoughtLevelSelectionAssistantRef.current = selectedAssistantId;
      agentSelection.setSelectedThoughtLevelValue(value, { persistPreference: !hasSelectedAssistant });
    },
    [agentSelection, hasSelectedAssistant, selectedAssistantId]
  );
  const setGuidCurrentModel = useCallback(
    (model: TProviderWithModel) => {
      manualModelSelectionAssistantRef.current = selectedAssistantId;
      return modelSelection.setCurrentModel(model, { persistPreference: !hasSelectedAssistant });
    },
    [hasSelectedAssistant, modelSelection, selectedAssistantId]
  );

  // Reset guid-local UI state before paint so same-route navigations do not
  // briefly show the previous draft or preset assistant layout. When a caller
  // navigates here with a `prefillPrompt` (e.g. "Create via chat" from the
  // scheduled tasks page), seed the input with it instead of clearing.
  //
  // The prefill is consumed once per navigation: a ref keyed on location.key
  // guards against re-seeding if the user later clears the input and returns to
  // this history entry (e.g. via back navigation), which would otherwise revive
  // the prompt from the still-present location.state.
  const consumedPrefillKeyRef = useRef<string | null>(null);
  // When a "via chat" navigation also pins an assistant (selectedAssistantId),
  // the assistant-selection cleanup effect below fires a state-clearing
  // replace() that churns location.key. That second pass has no prefillPrompt
  // and would otherwise wipe the freshly seeded input. This flag lets exactly
  // one such follow-up pass skip the clear, preserving the seeded prompt.
  const skipNextClearRef = useRef(false);
  useLayoutEffect(() => {
    const prefillState = location.state as GuidNavigationState | null;
    const prefillPrompt = prefillState?.prefillPrompt;
    const prefillFiles = prefillState?.prefillFiles;
    const preserveCurrentDraft = Boolean(prefillState?.preservePrefillDraft || skipNextClearRef.current);
    if (prefillPrompt && consumedPrefillKeyRef.current !== location.key) {
      // Consume prompt + optional attachments (e.g. bug-report screenshots) once.
      consumedPrefillKeyRef.current = location.key;
      skipNextClearRef.current = true;
      if (prefillState.preservePrefillDraft) {
        guidInput.setInput((draft) => appendPromptToDraft(draft, prefillPrompt));
      } else {
        guidInput.setInput(prefillPrompt);
        // Prefill attachments (e.g. "via chat" screenshots) arrive as bare paths
        // with no source tag; treat them as uploads to preserve prior behavior.
        guidInput.setFiles(prefillFiles && prefillFiles.length > 0 ? prefillFiles.map(uploadFileRef) : []);
      }
    } else if (skipNextClearRef.current) {
      // This pass is the state-clearing replace() right after a prefill — keep
      // the seeded input instead of clearing it.
      skipNextClearRef.current = false;
    } else {
      guidInput.setInput('');
      guidInput.setFiles([]);
    }
    guidInput.setLoading(false);
    if (!preserveCurrentDraft && !(location.state as { workspace?: string } | null)?.workspace) {
      guidInput.setDir('');
    }
  }, [guidInput.setDir, guidInput.setFiles, guidInput.setInput, guidInput.setLoading, location.key, location.state]);

  // A draft-preserving prefill is an action, not durable navigation state.
  // Strip it after consumption so browser history or a remount cannot replay it.
  useEffect(() => {
    const prefillState = location.state as GuidNavigationState | null;
    if (!prefillState?.preservePrefillDraft || !prefillState.prefillPrompt) return;

    const {
      prefillPrompt: _prefillPrompt,
      prefillFiles: _prefillFiles,
      preservePrefillDraft: _preservePrefillDraft,
      focusPrefill: _focusPrefill,
      ...remainingState
    } = prefillState;
    navigate(`${location.pathname}${location.search}${location.hash}`, {
      replace: true,
      state: Object.keys(remainingState).length > 0 ? remainingState : null,
    });
  }, [location.hash, location.pathname, location.search, location.state, navigate]);

  // Clear resetAssistant from location.state after the hook has consumed it,
  // so that re-renders don't re-trigger the reset logic.
  //
  // Must go through React Router's navigate — raw window.history.replaceState
  // with `location.pathname` would write the HashRouter virtual path (e.g.
  // '/guid') into the browser's real URL and strip the leading '#'. On the
  // next hard reload, the browser would then request '/guid' directly from
  // the dev server (which has no SPA fallback) and 404.
  useEffect(() => {
    if (!resetAssistantRequested && !preselectAssistantId) return;
    // Drop only the consumed one-shot fields. Agent Center passes the workflow
    // start / retry / resume context alongside selectedAssistantId; clearing the
    // whole state here silently turned a playbook run into a plain conversation.
    const {
      resetAssistant: _resetAssistant,
      selectedAssistantId: _selectedAssistantId,
      ...keptState
    } = (navState ?? {}) as GuidNavigationState;
    navigate(`${location.pathname}${location.search}${location.hash}`, {
      replace: true,
      state: Object.keys(keptState).length > 0 ? keptState : null,
    });
  }, [resetAssistantRequested, preselectAssistantId, location.pathname, location.search, location.hash, navigate]);

  // Agents that use configured model providers instead of ACP probe-based models.
  // Only aionrs now — Gemini runs as a regular ACP backend with ACP-cached models.
  const PROVIDER_BASED_AGENTS = new Set(['aionrs']);
  const isGeminiMode = PROVIDER_BASED_AGENTS.has(agentSelection.selectedAssistantBackend);

  // Build the mention dropdown node
  // Build the model selector node
  const modelSelectorNode = (
    <GuidModelSelector
      isGeminiMode={isGeminiMode}
      modelList={modelSelection.modelList}
      current_model={modelSelection.current_model}
      setCurrentModel={setGuidCurrentModel}
      currentAcpCachedModelInfo={agentSelection.currentAcpCachedModelInfo}
      selectedAcpModel={agentSelection.selectedAcpModel}
      setSelectedAcpModel={setGuidSelectedAcpModel}
      thoughtLevelOption={isGeminiMode ? null : agentSelection.currentThoughtLevelOption}
      onThoughtLevelSelect={setGuidSelectedThoughtLevel}
    />
  );

  const handleSpeechTranscript = useCallback(
    (transcript: string) => {
      guidInput.setInput((prev) => appendSpeechTranscript(prev, transcript));
    },
    [guidInput.setInput]
  );
  const { handleLiveTranscript } = useLiveTranscriptInsertion(guidInput.setInput);

  // 3.0 V5: 「模型 · 档位 · 权限」 in one panel, and send ▾ with the other ways to start.
  const guidRuntime = unifiedComposer
    ? buildGuidRuntimeSections({
        providerBased: isGeminiMode,
        modelList: modelSelection.modelList,
        currentModel: modelSelection.current_model,
        onSelectProviderModel: setGuidCurrentModel,
        acpModelInfo: agentSelection.currentAcpCachedModelInfo,
        selectedAcpModel: agentSelection.selectedAcpModel,
        onSelectAcpModel: (id) => setGuidSelectedAcpModel(id),
        thoughtLevel: agentSelection.currentThoughtLevelOption,
        onSelectThoughtLevel: setGuidSelectedThoughtLevel,
        modes: agentSelection.currentAgentModeOptions ?? [],
        selectedMode: agentSelection.selectedMode,
        onSelectMode: setGuidSelectedMode,
        onAddModel: () => navigate('/settings/model'),
        labels: {
          model: t('conversation.composer.runtime.model'),
          tier: t('conversation.composer.runtime.tier'),
          permission: t('conversation.composer.runtime.permission'),
          addModel: t('settings.addModel'),
          modeLabel: (mode) => t(`agentMode.${mode.value}`, { defaultValue: mode.label }),
        },
      })
    : null;
  const [taskPrompt, setTaskPrompt] = useState<string | null>(null);
  const draftText = guidInput.input.trim();
  const canCompare =
    fanoutSupported && worktreeAvailability.canUseWorktree && !isolationBlocked && workspaceMode !== 'fanout';
  const guidSendActions: ComposerSendAction[] = unifiedComposer
    ? [
        {
          key: 'task',
          label: t('conversation.composer.startAsTask'),
          disabled: !draftText,
          onSelect: () => setTaskPrompt(guidInput.input),
        },
        ...(canCompare
          ? [
              {
                key: 'compare',
                label: t('conversation.composer.compare'),
                onSelect: () => handleWorkspaceModeChange('fanout'),
              },
            ]
          : []),
      ]
    : [];

  // Build the action row
  const actionRowNode = (
    <GuidActionRow
      files={displayFilePaths}
      onFilesUploaded={guidInput.handleFilesUploaded}
      onFilesPicked={guidInput.handleFilesPicked}
      modelSelectorNode={modelSelectorNode}
      isGeminiMode={isGeminiMode}
      modelList={modelSelection.modelList}
      current_model={modelSelection.current_model}
      setCurrentModel={setGuidCurrentModel}
      currentAcpCachedModelInfo={agentSelection.currentAcpCachedModelInfo}
      selectedAcpModel={agentSelection.selectedAcpModel}
      setSelectedAcpModel={setGuidSelectedAcpModel}
      thoughtLevelOption={isGeminiMode ? null : agentSelection.currentThoughtLevelOption}
      onThoughtLevelSelect={setGuidSelectedThoughtLevel}
      modeBackend={agentSelection.selectedAssistantBackend}
      selectedMode={agentSelection.selectedMode}
      dynamicModes={agentSelection.currentAgentModeOptions}
      onModeSelect={setGuidSelectedMode}
      allSkills={allSkills}
      disabledBuiltinSkills={guidDisabledBuiltinSkills ?? []}
      enabledSkills={guidEnabledSkills ?? []}
      onToggleSkill={handleToggleSkill}
      mcpServers={availableMcpServers}
      mcpCatalogStatus={mcpCatalogStatus}
      onRetryMcpCatalog={loadMcpCatalog}
      selectedMcpServerIds={guidSelectedMcpServerIds ?? []}
      onToggleMcpServer={handleToggleMcpServer}
      speechInputNode={
        <SpeechInputButton onLiveTranscript={handleLiveTranscript} onTranscript={handleSpeechTranscript} />
      }
      loading={guidInput.loading}
      isButtonDisabled={send.isButtonDisabled}
      onSend={send.sendMessageHandler}
      runtimeNode={
        guidRuntime ? (
          <ComposerRuntimeButton sections={guidRuntime.sections} summary={guidRuntime.summary} />
        ) : undefined
      }
      sendNode={
        unifiedComposer ? (
          <ComposerSendControl
            state={{ kind: 'send' }}
            actions={guidSendActions}
            api={{
              send: send.sendMessageHandler,
              stop: async () => {},
              queue: () => {},
              hasDraft: Boolean(draftText),
              sending: guidInput.loading,
              uploading: false,
              sendDisabled: send.isButtonDisabled,
              queueDisabled: true,
            }}
          />
        ) : undefined
      }
      agentPickerNode={
        <GuidAgentPicker
          assistants={agentSelection.assistants}
          selectedAssistantId={agentSelection.selectedAssistantId}
          localeKey={localeKey}
          onSelectAssistant={handleSelectAssistant}
          preflightByAgent={preflightByAgent}
        />
      }
    />
  );
  const worktreeToggleNode = worktreeAvailability.canUseWorktree ? (
    <GuidWorktreeToggle
      isolationDisabledReason={isolationBlocked ? t('conversation.composer.remoteRunsInFolder') : undefined}
      mode={workspaceMode}
      onModeChange={handleWorkspaceModeChange}
      baseRef={worktreeBaseRef}
      onBaseRefChange={setWorktreeBaseRef}
      branch={worktreeBranch}
      onBranchChange={setWorktreeBranch}
      branchPlaceholder={t('conversation.worktree.branchPlaceholder')}
      disabled={worktreeBusy}
      fanoutSupported={fanoutSupported}
      fanoutCandidates={fanoutCandidates}
      fanoutAssistantIds={fanoutAssistantIds}
      onFanoutAssistantIdsChange={setFanoutAssistantIds}
      fanoutEstimate={fanoutEstimate ?? null}
    />
  ) : null;
  const slashCommandMenuNode = slashController.isOpen ? (
    <SlashCommandMenu
      title={t('messages.slash.title', { defaultValue: 'Commands' })}
      hint={t('messages.slash.hint', { defaultValue: 'Type / to open command menu' })}
      items={slashMenuItems}
      activeIndex={slashController.activeIndex}
      loading={false}
      onHoverItem={slashController.setActiveIndex}
      onSelectItem={(item) => {
        const targetIndex = slashController.filteredCommands.findIndex((command) => command.name === item.key);
        if (targetIndex >= 0) {
          slashController.onSelectByIndex(targetIndex);
        }
      }}
      emptyText={t('messages.slash.empty', { defaultValue: 'No commands found' })}
    />
  ) : null;

  return (
    <ConfigProvider getPopupContainer={() => guidContainerRef.current || document.body}>
      <div ref={guidContainerRef} className={styles.guidContainer}>
        <div className={styles.guidLayout}>
          <div className={styles.heroHeader}>
            <p className='text-2xl font-semibold mb-0 text-t-primary text-center'>{t('conversation.welcome.title')}</p>
          </div>

          {(navState?.agentCenterPreviewMode === 'draft' || navState?.agentCenterPreviewMode === 'published') && (
            <div
              className='mb-12px mx-auto max-w-720px rounded-8px border border-[var(--color-border-2)] bg-[var(--color-fill-1)] px-14px py-10px flex items-center justify-between gap-8px flex-wrap'
              data-testid='agent-center-try-banner'
            >
              <div className='min-w-0'>
                <div className='text-13px font-medium text-t-primary'>{t('guid.agentPreview.title')}</div>
                <div className='text-12px text-t-secondary'>
                  {navState.agentCenterPreviewMode === 'published'
                    ? t('guid.agentPreview.published')
                    : t('guid.agentPreview.draft')}
                </div>
              </div>
              <div className='flex gap-8px shrink-0'>
                {typeof navState.agentCenterReturnTo === 'string' ? (
                  <button
                    type='button'
                    className='text-12px text-primary-6 bg-transparent border-0 cursor-pointer p-0'
                    onClick={() => navigate(navState.agentCenterReturnTo as string)}
                  >
                    {t('guid.agentPreview.backToImprove')}
                  </button>
                ) : navState.selectedAssistantId ? (
                  <button
                    type='button'
                    className='text-12px text-primary-6 bg-transparent border-0 cursor-pointer p-0'
                    onClick={() => navigate(agentLibraryPath.detail(navState.selectedAssistantId))}
                  >
                    {t('guid.agentPreview.openAgent')}
                  </button>
                ) : null}
              </div>
            </div>
          )}
          <GuidInputCard
            focusRequestKey={
              navState?.focusPrefill && (navState.prefillPrompt || navState.agentWorkflowStartAssistantId)
                ? location.key
                : starterFocusKey
            }
            input={guidInput.input}
            onInputChange={handleInputChange}
            onKeyDown={handleInputKeyDown}
            onPaste={guidInput.onPaste}
            onFocus={guidInput.handleTextareaFocus}
            onBlur={guidInput.handleTextareaBlur}
            placeholder={
              navState?.agentWorkflowInputPlaceholder || typewriterPlaceholder || t('conversation.welcome.placeholder')
            }
            isInputActive={guidInput.isInputFocused}
            isFileDragging={guidInput.isFileDragging}
            activeBorderColor={activeBorderColor}
            inactiveBorderColor={inactiveBorderColor}
            activeShadow={activeShadow}
            dragHandlers={guidInput.dragHandlers}
            files={displayFilePaths}
            onRemoveFile={guidInput.handleRemoveFile}
            actionRow={actionRowNode}
            slashCommandMenu={slashCommandMenuNode}
            workspaceDir={guidInput.dir}
            onSelectWorkspace={(dir) => guidInput.setDir(dir)}
            onClearWorkspace={() => guidInput.setDir('')}
            workspaceAccessory={
              unifiedComposer ? (
                <>
                  {worktreeToggleNode}
                  <ComposerHostChip />
                </>
              ) : (
                (worktreeToggleNode ?? undefined)
              )
            }
            footer={
              <WorktreePreparingCard
                state={worktreePreparation.state}
                onCancel={() => void worktreePreparation.cancel()}
                onRetry={() => send.sendMessageHandler()}
                onDiscard={() => void worktreePreparation.discard()}
              />
            }
          />

          <GuidQuickAccess recent={recentConversations} needsYou={needsYou} onOpen={(target) => navigate(target)} />

          <GuidStarters
            codeFirst={worktreeAvailability.canUseWorktree}
            hasFolder={Boolean(guidInput.dir)}
            availableSkills={availableSkillNames}
            agentPrompts={
              selectedAssistantPrompts.length > 0 && selectedAssistantRecord
                ? {
                    name: selectedAssistantRecord.name_i18n?.[localeKey] || selectedAssistantRecord.name,
                    prompts: selectedAssistantPrompts,
                  }
                : null
            }
            onUsePrompt={handleUseStarterPrompt}
            onPickFolder={handlePickStarterFolder}
            onOpenSkills={() => navigate('/settings/skills')}
          />
        </div>
      </div>
      <FirstRunGuide
        visible={firstRun.mode === 'onboarding'}
        folder={guidInput.dir || undefined}
        onPickFolder={handlePickStarterFolder}
        onClearFolder={() => guidInput.setDir('')}
        onFinish={firstRun.finish}
      />
      <WhatsNewDialog visible={firstRun.mode === 'whatsNew'} onFinish={firstRun.finish} />
      {taskPrompt !== null ? (
        <NewTaskDialog
          visible
          prefill={{
            prompt: taskPrompt,
            title: titleFromPrompt(taskPrompt),
            assistantId: agentSelection.selectedAssistantId ?? undefined,
            repoPath: guidInput.dir || undefined,
          }}
          onClose={() => setTaskPrompt(null)}
          onCreated={() => {
            if (guidInput.input === taskPrompt) guidInput.setInput('');
            setTaskPrompt(null);
          }}
        />
      ) : null}
    </ConfigProvider>
  );
};

export default GuidPage;
