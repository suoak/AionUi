/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Orchestration plan types, aligned 1:1 with AionCore's
 * `crates/aionui-conversation/src/orchestration/plan_schema.rs` (AionCore #346).
 * Field names are the snake_case JSON wire format; optional fields are the ones
 * Core skips when serializing (`role`, `decision_gate_reason`) or defaults.
 */

/** Risk of a step, as judged by the planner and then conservatively upgraded. */
export type OrchestrationStepRisk = 'low' | 'medium' | 'high';

/** What a step does (`estimated_kind`). */
export type OrchestrationStepKind =
  | 'work'
  | 'research'
  | 'implement'
  | 'review'
  | 'verify'
  | 'gate'
  | 'synthesize'
  | 'deliver';

/** Where a step runs. */
export type OrchestrationWorkspace = 'read_only' | 'worktree' | 'shared';

/** One step of an orchestration plan. */
export type OrchestrationStep = {
  id: string;
  title: string;
  description: string;
  depends_on: string[];
  /** Suggested assistant (`assistant_hint` in the planner output). */
  role?: string;
  risk_level: OrchestrationStepRisk;
  requires_decision_gate: boolean;
  decision_gate_reason?: string;
  estimated_kind: OrchestrationStepKind;
  workspace: OrchestrationWorkspace;
  acceptance: string[];
};

/** A decision gate the planner placed after a step. */
export type OrchestrationGate = {
  after_step: string;
  question: string;
  options: string[];
};

/** Steps that can run in parallel because all their dependencies finished in earlier waves. `wave_index` starts at 0. */
export type OrchestrationWave = {
  wave_index: number;
  step_ids: string[];
};

/** A validated, scheduled plan ready for user review. Never executed directly. */
export type OrchestrationPlan = {
  goal: string;
  summary: string;
  steps: OrchestrationStep[];
  waves: OrchestrationWave[];
  gates: OrchestrationGate[];
  max_parallel: number;
  risks: string[];
  /** Always `true` from Core: a planned DAG waits for the user's confirmation. */
  requires_plan_review: boolean;
  high_risk_step_ids: string[];
};

/** One rendered wave: its 0-based index and the resolved steps, in wave order. */
export type OrchestrationWaveSection = {
  wave_index: number;
  steps: OrchestrationStep[];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];

const RISKS: readonly OrchestrationStepRisk[] = ['low', 'medium', 'high'];
const KINDS: readonly OrchestrationStepKind[] = [
  'work',
  'research',
  'implement',
  'review',
  'verify',
  'gate',
  'synthesize',
  'deliver',
];
const WORKSPACES: readonly OrchestrationWorkspace[] = ['read_only', 'worktree', 'shared'];

const pick = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;

const optionalText = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value : undefined;

/**
 * Normalizes an untrusted wire payload (e.g. a stored plan artifact) into an
 * `OrchestrationPlan`, applying the same defaults as Core's serde attributes.
 * Returns `null` when the payload is not a plan object with a step list.
 */
export function normalizeOrchestrationPlan(raw: unknown): OrchestrationPlan | null {
  if (!isRecord(raw) || !Array.isArray(raw.steps)) return null;
  const goal = typeof raw.goal === 'string' ? raw.goal : typeof raw.objective === 'string' ? raw.objective : '';
  const steps: OrchestrationStep[] = [];
  for (const entry of raw.steps) {
    if (!isRecord(entry)) continue;
    const id = typeof entry.id === 'string' ? entry.id : typeof entry.key === 'string' ? entry.key : '';
    if (!id) continue;
    const role = optionalText(entry.role ?? entry.assistant_hint);
    const reason = optionalText(entry.decision_gate_reason);
    steps.push({
      id,
      title: typeof entry.title === 'string' && entry.title.trim() ? entry.title : id,
      description:
        typeof entry.description === 'string' ? entry.description : typeof entry.spec === 'string' ? entry.spec : '',
      depends_on: strings(entry.depends_on),
      ...(role ? { role } : {}),
      risk_level: pick(entry.risk_level, RISKS, 'low'),
      requires_decision_gate: entry.requires_decision_gate === true,
      ...(reason ? { decision_gate_reason: reason } : {}),
      estimated_kind: pick(entry.estimated_kind ?? entry.kind, KINDS, 'work'),
      workspace: pick(entry.workspace, WORKSPACES, 'read_only'),
      acceptance: strings(entry.acceptance),
    });
  }
  const waves: OrchestrationWave[] = Array.isArray(raw.waves)
    ? raw.waves.flatMap((wave, index) =>
        isRecord(wave)
          ? [
              {
                wave_index:
                  typeof wave.wave_index === 'number' && Number.isFinite(wave.wave_index) ? wave.wave_index : index,
                step_ids: strings(wave.step_ids),
              },
            ]
          : []
      )
    : [];
  const gates: OrchestrationGate[] = Array.isArray(raw.gates)
    ? raw.gates.flatMap((gate) =>
        isRecord(gate) && typeof gate.after_step === 'string'
          ? [
              {
                after_step: gate.after_step,
                question: typeof gate.question === 'string' ? gate.question : '',
                options: strings(gate.options),
              },
            ]
          : []
      )
    : [];
  return {
    goal,
    summary: typeof raw.summary === 'string' ? raw.summary : '',
    steps,
    waves,
    gates,
    max_parallel:
      typeof raw.max_parallel === 'number' && Number.isFinite(raw.max_parallel) && raw.max_parallel > 0
        ? raw.max_parallel
        : 2,
    risks: strings(raw.risks),
    requires_plan_review: raw.requires_plan_review !== false,
    high_risk_step_ids: strings(raw.high_risk_step_ids),
  };
}

/**
 * Fallback wave schedule from `depends_on` (Kahn levels, ids sorted within a
 * level, like Core). Steps stuck in a cycle, or depending on unknown ids only
 * through a cycle, are appended as a final wave in plan order.
 */
function scheduleFromDependencies(steps: readonly OrchestrationStep[]): OrchestrationWaveSection[] {
  const known = new Set(steps.map((step) => step.id));
  const placed = new Set<string>();
  const sections: OrchestrationWaveSection[] = [];
  let remaining = [...steps];
  while (remaining.length > 0) {
    const ready = remaining
      .filter((step) => step.depends_on.every((dep) => !known.has(dep) || placed.has(dep) || dep === step.id))
      .toSorted((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    if (ready.length === 0) {
      sections.push({ wave_index: sections.length, steps: remaining });
      break;
    }
    for (const step of ready) placed.add(step.id);
    const readyIds = new Set(ready.map((step) => step.id));
    remaining = remaining.filter((step) => !readyIds.has(step.id));
    sections.push({ wave_index: sections.length, steps: ready });
  }
  return sections;
}

/**
 * Maps `plan.waves` to ordered wave sections with resolved steps.
 *
 * - Waves are ordered by `wave_index`; steps keep the order of `step_ids`.
 * - Unknown ids and ids already placed in an earlier wave are skipped.
 * - Steps that no wave references are appended after the last wave, scheduled
 *   from their dependencies.
 * - When `plan.waves` is empty (or references no known step), all steps are
 *   scheduled from their dependencies.
 */
export function groupPlanStepsByWave(plan: Pick<OrchestrationPlan, 'steps' | 'waves'>): OrchestrationWaveSection[] {
  const steps = Array.isArray(plan.steps) ? plan.steps : [];
  const byId = new Map<string, OrchestrationStep>();
  for (const step of steps) if (!byId.has(step.id)) byId.set(step.id, step);

  const placed = new Set<string>();
  const sections: OrchestrationWaveSection[] = [];
  const waves = (Array.isArray(plan.waves) ? plan.waves : []).toSorted((a, b) => a.wave_index - b.wave_index);
  for (const wave of waves) {
    const resolved: OrchestrationStep[] = [];
    for (const id of wave.step_ids ?? []) {
      const step = byId.get(id);
      if (!step || placed.has(id)) continue;
      placed.add(id);
      resolved.push(step);
    }
    if (resolved.length > 0) sections.push({ wave_index: wave.wave_index, steps: resolved });
  }

  const leftovers = steps.filter((step) => !placed.has(step.id) && byId.get(step.id) === step);
  if (leftovers.length === 0) return sections;
  if (sections.length === 0) return scheduleFromDependencies(leftovers);

  const offset = sections[sections.length - 1].wave_index + 1;
  for (const section of scheduleFromDependencies(leftovers)) {
    sections.push({ wave_index: offset + section.wave_index, steps: section.steps });
  }
  return sections;
}

/** Steps that pause for a user decision: explicitly gated, or listed as high risk. */
export function countDecisionGates(plan: Pick<OrchestrationPlan, 'steps' | 'high_risk_step_ids'>): number {
  const highRisk = new Set(plan.high_risk_step_ids ?? []);
  return plan.steps.filter((step) => step.requires_decision_gate || highRisk.has(step.id)).length;
}

/** Gates the planner placed after a given step. */
export function gatesAfterStep(plan: Pick<OrchestrationPlan, 'gates'>, stepId: string): OrchestrationGate[] {
  return (plan.gates ?? []).filter((gate) => gate.after_step === stepId);
}
