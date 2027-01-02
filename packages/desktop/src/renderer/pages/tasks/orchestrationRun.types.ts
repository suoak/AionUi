/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Orchestration run runtime types, aligned 1:1 with AionCore's
 * `crates/aionui-conversation/src/orchestration/{runtime,replan}.rs` (AionCore #347).
 * Field names are the snake_case JSON wire format; optional fields are the ones
 * Core skips when serializing (`output_summary`, `error`, `gate_decision_note`,
 * `last_replan_reason`) or defaults (`gate_approved`, `attempt`, `replan_count`,
 * `max_replans`).
 *
 * The plan embedded in a run is described by minimal inline view types
 * (`OrchestrationRunPlanView`) so this module has no dependency on the plan
 * review card's own type module.
 */

/** Lifecycle status of an orchestration run. */
export type OrchestrationRunStatus =
  | 'awaiting_plan_approval'
  | 'running'
  | 'waiting_decision_gate'
  | 'completed'
  | 'failed'
  | 'canceled';

/** Lifecycle status of a single step within an orchestration run. */
export type OrchestrationStepStatus =
  | 'pending'
  | 'waiting_decision_gate'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'skipped'
  | 'canceled';

/** Per-step runtime record inside an `OrchestrationRunState`. */
export type OrchestrationStepRuntime = {
  step_id: string;
  status: OrchestrationStepStatus;
  output_summary?: string;
  error?: string;
  /** Defaults to `false` when omitted. */
  gate_approved?: boolean;
  gate_decision_note?: string;
  /** Defaults to `0` when omitted; incremented each time the step starts running. */
  attempt?: number;
};

export type OrchestrationRunPlanStepRisk = 'low' | 'medium' | 'high';

/** Minimal view of one plan step (`plan_schema.rs` `OrchestrationStep`). */
export type OrchestrationRunPlanStepView = {
  id: string;
  title: string;
  description?: string;
  depends_on?: string[];
  role?: string;
  risk_level?: OrchestrationRunPlanStepRisk;
  requires_decision_gate?: boolean;
  decision_gate_reason?: string;
};

/** Minimal view of one scheduled wave (`plan_schema.rs` `OrchestrationWave`). `wave_index` starts at 0. */
export type OrchestrationRunPlanWaveView = {
  wave_index: number;
  step_ids: string[];
};

/** Minimal view of a gate the planner placed after a step (`plan_schema.rs` `OrchestrationGate`). */
export type OrchestrationRunPlanGateView = {
  after_step: string;
  question: string;
  options?: string[];
};

/** Minimal view of the validated plan a run executes (`plan_schema.rs` `OrchestrationPlan`). */
export type OrchestrationRunPlanView = {
  goal: string;
  summary?: string;
  steps: OrchestrationRunPlanStepView[];
  waves?: OrchestrationRunPlanWaveView[];
  gates?: OrchestrationRunPlanGateView[];
  max_parallel?: number;
  risks?: string[];
  requires_plan_review?: boolean;
  high_risk_step_ids?: string[];
};

/** Runtime state of an orchestration run (`runtime.rs` `OrchestrationRunState`). */
export type OrchestrationRunState = {
  plan: OrchestrationRunPlanView;
  status: OrchestrationRunStatus;
  plan_approved: boolean;
  /** Keyed by step id (Core serializes a `BTreeMap`). */
  steps: Record<string, OrchestrationStepRuntime>;
  /** Defaults to `0` when omitted. */
  replan_count?: number;
  /** Defaults to `2` (Core `DEFAULT_MAX_REPLANS`) when omitted. */
  max_replans?: number;
  last_replan_reason?: string;
};

/** Summary returned after a bounded replan succeeds (`replan.rs` `OrchestrationReplanResult`). */
export type OrchestrationReplanResult = {
  replan_count: number;
  preserved_step_ids: string[];
  reset_or_added_step_ids: string[];
  requires_plan_approval: boolean;
  newly_gated_step_ids: string[];
  status: OrchestrationRunStatus;
};

/** Core `DEFAULT_MAX_REPLANS`. */
export const DEFAULT_ORCHESTRATION_MAX_REPLANS = 2;

export const ORCHESTRATION_RUN_STATUSES: readonly OrchestrationRunStatus[] = [
  'awaiting_plan_approval',
  'running',
  'waiting_decision_gate',
  'completed',
  'failed',
  'canceled',
];

export const ORCHESTRATION_STEP_STATUSES: readonly OrchestrationStepStatus[] = [
  'pending',
  'waiting_decision_gate',
  'running',
  'succeeded',
  'failed',
  'skipped',
  'canceled',
];

const TERMINAL_RUN_STATUSES: ReadonlySet<OrchestrationRunStatus> = new Set(['completed', 'failed', 'canceled']);

/** `true` when the run has reached a terminal state (Core `OrchestrationRunStatus::is_terminal`). */
export function isOrchestrationRunTerminal(status: OrchestrationRunStatus): boolean {
  return TERMINAL_RUN_STATUSES.has(status);
}

export type OrchestrationRunProgressSummary = {
  total: number;
  succeeded: number;
  running: number;
  waitingGate: number;
  failed: number;
  skipped: number;
  canceled: number;
  pending: number;
};

/** A plan step joined with its runtime record. */
export type OrchestrationRunStepView = {
  step: OrchestrationRunPlanStepView;
  runtime: OrchestrationStepRuntime;
};

/** One rendered wave: its 0-based index and the joined steps, in wave order. */
export type OrchestrationRunWaveSection = {
  wave_index: number;
  steps: OrchestrationRunStepView[];
};

const planSteps = (state: Pick<OrchestrationRunState, 'plan'>): OrchestrationRunPlanStepView[] => {
  const steps = Array.isArray(state.plan?.steps) ? state.plan.steps : [];
  const seen = new Set<string>();
  return steps.filter((step) => {
    if (!step || typeof step.id !== 'string' || !step.id || seen.has(step.id)) return false;
    seen.add(step.id);
    return true;
  });
};

/** Runtime record for a step; a step without a record is treated as `pending` (Core `new_pending`). */
export function getStepRuntime(state: Pick<OrchestrationRunState, 'steps'>, stepId: string): OrchestrationStepRuntime {
  const runtime = state.steps?.[stepId];
  if (runtime && typeof runtime === 'object') {
    const status = (ORCHESTRATION_STEP_STATUSES as readonly string[]).includes(runtime.status)
      ? runtime.status
      : 'pending';
    return { ...runtime, step_id: runtime.step_id || stepId, status };
  }
  return { step_id: stepId, status: 'pending', gate_approved: false, attempt: 0 };
}

/** Counts plan steps by runtime status. `total` is the number of distinct plan steps. */
export function summarizeRunProgress(
  state: Pick<OrchestrationRunState, 'plan' | 'steps'>
): OrchestrationRunProgressSummary {
  const summary: OrchestrationRunProgressSummary = {
    total: 0,
    succeeded: 0,
    running: 0,
    waitingGate: 0,
    failed: 0,
    skipped: 0,
    canceled: 0,
    pending: 0,
  };
  for (const step of planSteps(state)) {
    summary.total += 1;
    switch (getStepRuntime(state, step.id).status) {
      case 'succeeded':
        summary.succeeded += 1;
        break;
      case 'running':
        summary.running += 1;
        break;
      case 'waiting_decision_gate':
        summary.waitingGate += 1;
        break;
      case 'failed':
        summary.failed += 1;
        break;
      case 'skipped':
        summary.skipped += 1;
        break;
      case 'canceled':
        summary.canceled += 1;
        break;
      default:
        summary.pending += 1;
    }
  }
  return summary;
}

/**
 * Fallback wave schedule from `depends_on` (Kahn levels, ids sorted within a level,
 * like Core). Steps stuck in a cycle are appended as a final wave in plan order.
 */
function scheduleFromDependencies(steps: readonly OrchestrationRunPlanStepView[]): OrchestrationRunPlanStepView[][] {
  const known = new Set(steps.map((step) => step.id));
  const placed = new Set<string>();
  const waves: OrchestrationRunPlanStepView[][] = [];
  let remaining = [...steps];
  while (remaining.length > 0) {
    const ready = remaining
      .filter((step) => (step.depends_on ?? []).every((dep) => !known.has(dep) || placed.has(dep) || dep === step.id))
      .toSorted((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    if (ready.length === 0) {
      waves.push(remaining);
      break;
    }
    for (const step of ready) placed.add(step.id);
    const readyIds = new Set(ready.map((step) => step.id));
    remaining = remaining.filter((step) => !readyIds.has(step.id));
    waves.push(ready);
  }
  return waves;
}

/**
 * Groups the run's steps by execution wave, joined with their runtime records.
 *
 * - Waves are ordered by `wave_index`; steps keep the order of `step_ids`.
 * - Unknown ids and ids already placed in an earlier wave are skipped.
 * - Steps no wave references are appended after the last wave, scheduled from
 *   their dependencies; when `plan.waves` is empty, all steps are scheduled so.
 */
export function groupRunStepsByWave(
  state: Pick<OrchestrationRunState, 'plan' | 'steps'>
): OrchestrationRunWaveSection[] {
  const steps = planSteps(state);
  const byId = new Map(steps.map((step) => [step.id, step]));
  const join = (step: OrchestrationRunPlanStepView): OrchestrationRunStepView => ({
    step,
    runtime: getStepRuntime(state, step.id),
  });

  const placed = new Set<string>();
  const sections: OrchestrationRunWaveSection[] = [];
  const waves = (Array.isArray(state.plan?.waves) ? state.plan.waves : [])
    .filter((wave) => wave && Array.isArray(wave.step_ids))
    .toSorted((a, b) => (a.wave_index ?? 0) - (b.wave_index ?? 0));
  for (const wave of waves) {
    const resolved: OrchestrationRunPlanStepView[] = [];
    for (const id of wave.step_ids) {
      const step = byId.get(id);
      if (!step || placed.has(id)) continue;
      placed.add(id);
      resolved.push(step);
    }
    if (resolved.length > 0) {
      sections.push({
        wave_index: typeof wave.wave_index === 'number' ? wave.wave_index : sections.length,
        steps: resolved.map(join),
      });
    }
  }

  const leftovers = steps.filter((step) => !placed.has(step.id));
  if (leftovers.length === 0) return sections;
  const offset = sections.length === 0 ? 0 : sections[sections.length - 1].wave_index + 1;
  scheduleFromDependencies(leftovers).forEach((waveSteps, index) => {
    sections.push({ wave_index: offset + index, steps: waveSteps.map(join) });
  });
  return sections;
}

/**
 * Steps currently paused at a decision gate, in `(wave_index, step_id)` order
 * (the order Core's `advance_gates` uses).
 */
export function getWaitingGateSteps(state: Pick<OrchestrationRunState, 'plan' | 'steps'>): OrchestrationRunStepView[] {
  const waiting: { wave: number; view: OrchestrationRunStepView }[] = [];
  for (const section of groupRunStepsByWave(state)) {
    for (const view of section.steps) {
      if (view.runtime.status === 'waiting_decision_gate') waiting.push({ wave: section.wave_index, view });
    }
  }
  return waiting
    .toSorted(
      (a, b) => a.wave - b.wave || (a.view.step.id < b.view.step.id ? -1 : a.view.step.id > b.view.step.id ? 1 : 0)
    )
    .map((entry) => entry.view);
}

/** Gate questions the planner attached after a step. */
export function gateQuestionsAfterStep(plan: Pick<OrchestrationRunPlanView, 'gates'>, stepId: string): string[] {
  return (plan.gates ?? [])
    .filter((gate) => gate && gate.after_step === stepId && typeof gate.question === 'string' && gate.question.trim())
    .map((gate) => gate.question);
}
