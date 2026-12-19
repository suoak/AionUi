/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/** M8 E7 Squad templates — wire types for /api/squads (aioncore #189, E7-1). */

export type SquadLeaderMode = 'route_only' | 'route_and_work';
export type SquadVisibility = 'private' | 'team';

export type SquadMember = {
  assistant_id: string;
  /** 1..60 chars. */
  role_title: string;
  /** ≤2000 chars; backend default "". */
  role_description: string;
  /** 1..4; backend default 1. */
  max_parallel: number;
};

/** `missing=true` means the reference is gone and `name` falls back to the id. */
export type AssistantBrief = {
  id: string;
  name: string;
  enabled: boolean;
  missing: boolean;
};

export type SquadTemplate = {
  id: string;
  name: string;
  description: string;
  leader_assistant_id: string;
  leader_mode: SquadLeaderMode;
  members: SquadMember[];
  visibility: SquadVisibility;
  team_id: string | null;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
  leader: AssistantBrief | null;
  member_assistants: AssistantBrief[];
};

export type SquadTemplateInput = {
  name: string;
  description?: string;
  leader_assistant_id: string;
  leader_mode?: SquadLeaderMode;
  members: Array<Pick<SquadMember, 'assistant_id' | 'role_title'> & Partial<SquadMember>>;
  visibility?: SquadVisibility;
};

export type SquadTemplatePatch = Partial<SquadTemplateInput> & {
  /** Optimistic lock; required by the backend. */
  expected_updated_at: number;
};

/** Leader included (D7-5). */
export const SQUAD_MAX_TOTAL = 6;
export const SQUAD_MAX_MEMBERS = SQUAD_MAX_TOTAL - 1;
export const SQUAD_NAME_MAX = 100;
export const SQUAD_DESCRIPTION_MAX = 2000;
export const SQUAD_ROLE_TITLE_MAX = 60;
export const SQUAD_ROLE_DESCRIPTION_MAX = 2000;
export const SQUAD_MAX_PARALLEL = 4;

// ---------------------------------------------------------------------------
// M8 E7-2: member-config preview + instantiation
// ---------------------------------------------------------------------------

/** Hard rule: no participant of a Squad team may spawn/add agents. */
export const SQUAD_SUBAGENT_SPAWN_FORBIDDEN = 'forbidden';

export type SquadPreviewParticipant = {
  assistant_id: string;
  /** Agent slot name the Team will use (role_title for members, de-duplicated). */
  agent_name: string;
  role: 'lead' | 'teammate';
  role_title: string;
  role_description: string;
  max_parallel: number;
  assistant: AssistantBrief;
  backend: string | null;
  /** false when the assistant is no longer team-selectable. */
  eligible: boolean;
  subagent_spawn: string;
  /** Leader only, route_only: Team MCP tools it keeps. Absent = unrestricted. */
  team_tools?: string[];
  /** M8 E7-4: native tool profile applied to this agent's session. */
  tool_profile?: SquadToolProfile;
  /** M8 E7-4: whether the backend can actually enforce that profile. */
  native_tool_enforcement?: NativeToolEnforcement;
};

/** M8 E7-4: route_only Leader vs member native tool profile. */
export type SquadToolProfile = 'route_only_leader' | 'member';
/** M8 E7-4: claude enforces both profiles; aionrs only the Leader; other ACP backends neither. */
export type NativeToolEnforcement = 'enforced' | 'unenforceable';
/** Blocker / 400 code: a route_only Leader on a backend that cannot enforce it. */
export const SQUAD_LEADER_BACKEND_UNENFORCEABLE = 'squad_leader_backend_unenforceable';

export type SquadPreviewBlocker = {
  code: string;
  assistant_id?: string;
};

/** GET /api/squads/{id}/preview */
export type SquadPreview = {
  squad_template_id: string;
  name: string;
  leader_mode: SquadLeaderMode;
  /** Leader first, then members in template order. */
  participants: SquadPreviewParticipant[];
  can_instantiate: boolean;
  blocking: SquadPreviewBlocker[];
};

/** POST /api/squads/{id}/instantiate body (all optional). */
export type SquadInstantiateInput = {
  name?: string;
  workspace?: string;
  /**
   * M8 E7-6b: start the Squad for this board work item (must be assigned to
   * the template and out of backlog). The instance then drives the card.
   */
  work_item_id?: string;
  /**
   * M8 Q12: git repository for the work item's shared worktree, used only when
   * the item has none yet. Without it Core tries `workspace`, then the work
   * item's project folder.
   */
  repo_path?: string;
  /** Optional ordered starter workflow tasks to seed into the spawned team's task board. */
  initial_tasks?: SquadSeedTaskInput[];
};

/** M8 Q12: the managed worktree every Squad instance of one work item shares. */
export type SquadWorkItemWorktree = {
  id: string;
  path: string;
  branch: string;
  source_repo_path: string;
  /** `true` when an earlier instance of the work item created it. */
  reused: boolean;
};

// ---------------------------------------------------------------------------
// Enterprise Squad workflow blueprints (/api/squads/blueprints*, aioncore #332)
// ---------------------------------------------------------------------------

export const SQUAD_BLUEPRINT_OBJECTIVE_MAX = 4000;

/** One starter workflow task seeded into a spawned Squad team's task board. */
export type SquadSeedTaskInput = {
  subject: string;
  description?: string;
  owner_role?: string;
  depends_on?: number[];
};

export type SquadBlueprintCategory = 'engineering' | 'quality' | 'operations' | 'release';

export type SquadBlueprintRole = {
  role_title: string;
  role_description: string;
  max_parallel: number;
  /** Suggested eligible assistant from the current user's live catalog, if any. */
  suggested_assistant_id?: string | null;
};

export type SquadBlueprintStarterTask = {
  subject: string;
  description: string;
  owner_role: string;
  depends_on: number[];
};

/** Built-in runnable enterprise Squad workflow blueprint enriched with live readiness. */
export type SquadBlueprint = {
  id: string;
  name: string;
  description: string;
  category: SquadBlueprintCategory;
  recommended_leader_mode: SquadLeaderMode;
  /** Effective leader mode suggested for the current catalog (may fall back to route_and_work). */
  suggested_leader_mode: SquadLeaderMode;
  suggested_leader_assistant_id?: string | null;
  roles: SquadBlueprintRole[];
  starter_tasks: SquadBlueprintStarterTask[];
  /** true when the user's catalog has enough distinct eligible assistants to launch immediately. */
  ready: boolean;
  /** Additional distinct team-selectable assistants needed when ready is false. */
  missing_assistants: number;
};

export type SquadBlueprintRoleAssignment = {
  role_title: string;
  assistant_id: string;
};

/** POST /api/squads/blueprints/{id}/create body (all optional). */
export type SquadBlueprintCreateInput = {
  name?: string;
  description?: string;
  leader_assistant_id?: string;
  leader_mode?: SquadLeaderMode;
  member_assignments?: SquadBlueprintRoleAssignment[];
  visibility?: SquadVisibility;
};

/** POST /api/squads/blueprints/{id}/launch body. */
export type SquadBlueprintLaunchInput = {
  /** Concrete goal/brief for this workflow run (1..=4000 chars). */
  objective: string;
  /** Work item and team title; defaults to "{blueprint.name}: {objective}". */
  title?: string;
  squad_template_id?: string;
  squad_name?: string;
  project_id?: string;
  workspace?: string;
  repo_path?: string;
  leader_assistant_id?: string;
  leader_mode?: SquadLeaderMode;
  member_assignments?: SquadBlueprintRoleAssignment[];
  /** Defaults to true: create an E6 task-board work item assigned to the Squad. */
  create_work_item?: boolean;
  /** Defaults to true: seed the blueprint's starter task DAG into team_tasks. */
  seed_starter_tasks?: boolean;
};
