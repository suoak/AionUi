/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import type { OrchestrationStreamRunState, OrchestrationStreamStepRisk } from './orchestrationEvents.types';

/**
 * One decision gate that is currently waiting for the user, flattened from an
 * `OrchestrationStreamRunState` (or supplied directly by the host).
 */
export interface OrchestrationPendingGate {
  stepId: string;
  title: string;
  /** Why the planner required a decision before this step runs. */
  reason?: string;
  /** Question the planner attached after this step (`plan.gates[].question`). */
  question?: string;
  /** Suggested answers for {@link question}. */
  options?: string[];
  riskLevel?: OrchestrationStreamStepRisk;
}

const RISK_LEVELS: ReadonlySet<string> = new Set(['low', 'medium', 'high']);

function cleanText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function cleanOptions(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const option of value) {
    const text = cleanText(option);
    if (text && !seen.has(text)) {
      seen.add(text);
      result.push(text);
    }
  }
  return result;
}

/**
 * Collects the steps whose runtime status is `waiting_decision_gate`, in plan
 * order (steps missing from the plan follow, in runtime order). Each gate is
 * enriched with the plan step's title, risk and gate reason, plus the planner
 * question / options whose `after_step` is that step. Tolerates partial or
 * malformed snapshots by returning an empty list.
 */
export function extractPendingDecisionGates(
  state: OrchestrationStreamRunState | null | undefined
): OrchestrationPendingGate[] {
  if (!state || typeof state !== 'object') return [];
  const runtimeSteps = state.steps && typeof state.steps === 'object' ? state.steps : {};
  const planSteps = Array.isArray(state.plan?.steps) ? state.plan.steps : [];
  const planGates = Array.isArray(state.plan?.gates) ? state.plan.gates : [];

  const waiting = new Set<string>();
  for (const [key, runtime] of Object.entries(runtimeSteps)) {
    if (runtime && runtime.status === 'waiting_decision_gate') {
      waiting.add(typeof runtime.step_id === 'string' && runtime.step_id ? runtime.step_id : key);
    }
  }
  if (waiting.size === 0) return [];

  const ordered: string[] = [];
  const planById = new Map<string, (typeof planSteps)[number]>();
  for (const step of planSteps) {
    if (!step || typeof step.id !== 'string') continue;
    if (!planById.has(step.id)) planById.set(step.id, step);
    if (waiting.has(step.id) && !ordered.includes(step.id)) ordered.push(step.id);
  }
  for (const id of waiting) {
    if (!ordered.includes(id)) ordered.push(id);
  }

  return ordered.map((stepId) => {
    const planStep = planById.get(stepId);
    const gate: OrchestrationPendingGate = {
      stepId,
      title: cleanText(planStep?.title) ?? stepId,
    };
    const reason = cleanText(planStep?.decision_gate_reason);
    if (reason) gate.reason = reason;
    if (planStep && RISK_LEVELS.has(planStep.risk_level)) gate.riskLevel = planStep.risk_level;

    const questions: string[] = [];
    const options: string[] = [];
    for (const planGate of planGates) {
      if (!planGate || planGate.after_step !== stepId) continue;
      const question = cleanText(planGate.question);
      if (question && !questions.includes(question)) questions.push(question);
      for (const option of cleanOptions(planGate.options)) {
        if (!options.includes(option)) options.push(option);
      }
    }
    if (questions.length > 0) gate.question = questions.join('\n');
    if (options.length > 0) gate.options = options;
    return gate;
  });
}

/** Normalizes a directly supplied gate list: drops invalid entries and duplicate step ids. */
export function normalizePendingGates(
  gates: readonly OrchestrationPendingGate[] | null | undefined
): OrchestrationPendingGate[] {
  if (!Array.isArray(gates)) return [];
  const seen = new Set<string>();
  const result: OrchestrationPendingGate[] = [];
  for (const gate of gates) {
    if (!gate || typeof gate.stepId !== 'string' || !gate.stepId || seen.has(gate.stepId)) continue;
    seen.add(gate.stepId);
    const normalized: OrchestrationPendingGate = {
      stepId: gate.stepId,
      title: cleanText(gate.title) ?? gate.stepId,
    };
    const reason = cleanText(gate.reason);
    if (reason) normalized.reason = reason;
    const question = cleanText(gate.question);
    if (question) normalized.question = question;
    const options = cleanOptions(gate.options);
    if (options.length > 0) normalized.options = options;
    if (gate.riskLevel && RISK_LEVELS.has(gate.riskLevel)) normalized.riskLevel = gate.riskLevel;
    result.push(normalized);
  }
  return result;
}
