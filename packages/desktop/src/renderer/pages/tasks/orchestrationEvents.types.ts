/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Wire types for the orchestration event stream, aligned 1:1 with AionCore
 * `crates/aionui-conversation/src/orchestration/events.rs` and `runtime.rs`.
 *
 * Every field name is the exact snake_case serde name emitted by Core. This
 * module is intentionally self-contained (no imports) so it can be wired into
 * the task UI later without depending on other in-flight PRs.
 */

/** Lifecycle status of an orchestration run (`OrchestrationRunStatus`). */
export type OrchestrationStreamRunStatus =
  | 'awaiting_plan_approval'
  | 'running'
  | 'waiting_decision_gate'
  | 'completed'
  | 'failed'
  | 'canceled';

/** Lifecycle status of a single step (`OrchestrationStepStatus`). */
export type OrchestrationStreamStepStatus =
  | 'pending'
  | 'waiting_decision_gate'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'skipped'
  | 'canceled';

export type OrchestrationStreamStepRisk = 'low' | 'medium' | 'high';

export type OrchestrationStreamStepKind =
  | 'work'
  | 'research'
  | 'implement'
  | 'review'
  | 'verify'
  | 'gate'
  | 'synthesize'
  | 'deliver';

export type OrchestrationStreamWorkspace = 'read_only' | 'worktree' | 'shared';

/** One step of an `OrchestrationPlan`. */
export interface OrchestrationStreamPlanStep {
  id: string;
  title: string;
  description: string;
  depends_on: string[];
  role?: string | null;
  risk_level: OrchestrationStreamStepRisk;
  requires_decision_gate: boolean;
  decision_gate_reason?: string | null;
  estimated_kind: OrchestrationStreamStepKind;
  workspace: OrchestrationStreamWorkspace;
  acceptance: string[];
}

export interface OrchestrationStreamWave {
  wave_index: number;
  step_ids: string[];
}

export interface OrchestrationStreamGate {
  after_step: string;
  question: string;
  options: string[];
}

/** Validated `OrchestrationPlan` as serialized by Core. */
export interface OrchestrationStreamPlan {
  goal: string;
  summary: string;
  steps: OrchestrationStreamPlanStep[];
  waves: OrchestrationStreamWave[];
  gates: OrchestrationStreamGate[];
  max_parallel: number;
  risks: string[];
  requires_plan_review: boolean;
  high_risk_step_ids: string[];
}

/** Per-step runtime record (`OrchestrationStepRuntime`). */
export interface OrchestrationStreamStepRuntime {
  step_id: string;
  status: OrchestrationStreamStepStatus;
  output_summary?: string | null;
  error?: string | null;
  gate_approved: boolean;
  gate_decision_note?: string | null;
  attempt: number;
}

/**
 * Runtime state of an orchestration run (`OrchestrationRunState`).
 * `steps` is a `BTreeMap<String, OrchestrationStepRuntime>`, serialized as a
 * JSON object keyed by step id.
 */
export interface OrchestrationStreamRunState {
  plan: OrchestrationStreamPlan;
  status: OrchestrationStreamRunStatus;
  plan_approved: boolean;
  steps: Record<string, OrchestrationStreamStepRuntime>;
  replan_count: number;
  max_replans: number;
  last_replan_reason?: string | null;
}

/** The user approved the plan (initial approval or approval after a replan). */
export interface OrchestrationPlanApprovedEvent {
  type: 'plan_approved';
  replan_count: number;
}

/** The run moved from one lifecycle status to another. */
export interface OrchestrationRunStatusChangedEvent {
  type: 'run_status_changed';
  from: OrchestrationStreamRunStatus;
  to: OrchestrationStreamRunStatus;
}

/**
 * A step changed status, or its recorded output / error changed.
 * `from` is `null` when the step was added by a replan.
 */
export interface OrchestrationStepStatusChangedEvent {
  type: 'step_status_changed';
  step_id: string;
  from: OrchestrationStreamStepStatus | null;
  to: OrchestrationStreamStepStatus;
  attempt: number;
  output_summary?: string | null;
  error?: string | null;
}

/** A step started waiting for the user's decision-gate approval. */
export interface OrchestrationDecisionGateOpenedEvent {
  type: 'decision_gate_opened';
  step_id: string;
  title: string;
  reason?: string | null;
}

/** A waiting decision gate was approved or rejected by the user. */
export interface OrchestrationDecisionGateResolvedEvent {
  type: 'decision_gate_resolved';
  step_id: string;
  approved: boolean;
  note?: string | null;
}

/** A bounded replan replaced the plan. */
export interface OrchestrationReplanAppliedEvent {
  type: 'replan_applied';
  replan_count: number;
  remaining_replans: number;
  reason?: string | null;
  preserved_step_ids: string[];
  reset_or_added_step_ids: string[];
  removed_step_ids: string[];
  requires_plan_approval: boolean;
}

/** The run reached a terminal status (`completed`, `failed` or `canceled`). */
export interface OrchestrationRunFinishedEvent {
  type: 'run_finished';
  status: OrchestrationStreamRunStatus;
  succeeded_step_ids: string[];
  failed_step_ids: string[];
}

/** Discriminated union of every `OrchestrationEvent` variant, tagged by `type`. */
export type OrchestrationEvent =
  | OrchestrationPlanApprovedEvent
  | OrchestrationRunStatusChangedEvent
  | OrchestrationStepStatusChangedEvent
  | OrchestrationDecisionGateOpenedEvent
  | OrchestrationDecisionGateResolvedEvent
  | OrchestrationReplanAppliedEvent
  | OrchestrationRunFinishedEvent;

export type OrchestrationEventType = OrchestrationEvent['type'];

export const ORCHESTRATION_EVENT_TYPES: readonly OrchestrationEventType[] = [
  'plan_approved',
  'run_status_changed',
  'step_status_changed',
  'decision_gate_opened',
  'decision_gate_resolved',
  'replan_applied',
  'run_finished',
];

export const ORCHESTRATION_RUN_STATUSES: readonly OrchestrationStreamRunStatus[] = [
  'awaiting_plan_approval',
  'running',
  'waiting_decision_gate',
  'completed',
  'failed',
  'canceled',
];

export const ORCHESTRATION_STEP_STATUSES: readonly OrchestrationStreamStepStatus[] = [
  'pending',
  'waiting_decision_gate',
  'running',
  'succeeded',
  'failed',
  'skipped',
  'canceled',
];

export const ORCHESTRATION_TERMINAL_RUN_STATUSES: readonly OrchestrationStreamRunStatus[] = [
  'completed',
  'failed',
  'canceled',
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isRunStatus(value: unknown): value is OrchestrationStreamRunStatus {
  return typeof value === 'string' && (ORCHESTRATION_RUN_STATUSES as readonly string[]).includes(value);
}

function isStepStatus(value: unknown): value is OrchestrationStreamStepStatus {
  return typeof value === 'string' && (ORCHESTRATION_STEP_STATUSES as readonly string[]).includes(value);
}

/** Optional string field: absent, `null` or a string. */
function isOptionalString(value: unknown): boolean {
  return value === undefined || value === null || typeof value === 'string';
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

/**
 * Safely validates an untrusted payload (for example parsed WS/SSE JSON) and
 * narrows it to {@link OrchestrationEvent}. Unknown `type` values, missing
 * required fields and wrong field types are rejected. Extra fields are ignored
 * so forward-compatible additions on the Core side do not break the UI.
 */
export function isOrchestrationEvent(value: unknown): value is OrchestrationEvent {
  if (!isRecord(value) || typeof value.type !== 'string') {
    return false;
  }
  switch (value.type) {
    case 'plan_approved':
      return isNonNegativeInteger(value.replan_count);
    case 'run_status_changed':
      return isRunStatus(value.from) && isRunStatus(value.to);
    case 'step_status_changed':
      return (
        typeof value.step_id === 'string' &&
        (value.from === null || value.from === undefined || isStepStatus(value.from)) &&
        isStepStatus(value.to) &&
        isNonNegativeInteger(value.attempt) &&
        isOptionalString(value.output_summary) &&
        isOptionalString(value.error)
      );
    case 'decision_gate_opened':
      return typeof value.step_id === 'string' && typeof value.title === 'string' && isOptionalString(value.reason);
    case 'decision_gate_resolved':
      return typeof value.step_id === 'string' && typeof value.approved === 'boolean' && isOptionalString(value.note);
    case 'replan_applied':
      return (
        isNonNegativeInteger(value.replan_count) &&
        isNonNegativeInteger(value.remaining_replans) &&
        isOptionalString(value.reason) &&
        isStringArray(value.preserved_step_ids) &&
        isStringArray(value.reset_or_added_step_ids) &&
        isStringArray(value.removed_step_ids) &&
        typeof value.requires_plan_approval === 'boolean'
      );
    case 'run_finished':
      return (
        isRunStatus(value.status) && isStringArray(value.succeeded_step_ids) && isStringArray(value.failed_step_ids)
      );
    default:
      return false;
  }
}

function isPlanStep(value: unknown): boolean {
  return isRecord(value) && typeof value.id === 'string' && typeof value.title === 'string';
}

/**
 * Light structural check for an authoritative run snapshot (`OrchestrationRunState`)
 * received on connect / reconnect.
 */
export function isOrchestrationStreamRunState(value: unknown): value is OrchestrationStreamRunState {
  if (!isRecord(value)) {
    return false;
  }
  if (!isRecord(value.plan) || !Array.isArray(value.plan.steps) || !value.plan.steps.every(isPlanStep)) {
    return false;
  }
  if (!isRunStatus(value.status) || typeof value.plan_approved !== 'boolean') {
    return false;
  }
  if (!isRecord(value.steps)) {
    return false;
  }
  for (const step of Object.values(value.steps)) {
    if (!isRecord(step) || typeof step.step_id !== 'string' || !isStepStatus(step.status)) {
      return false;
    }
  }
  return isNonNegativeInteger(value.replan_count) && isNonNegativeInteger(value.max_replans);
}
