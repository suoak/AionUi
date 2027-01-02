/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Pure, immutable reducer that applies AionCore `OrchestrationEvent`s to a
 * client-side copy of `OrchestrationRunState`.
 *
 * The transitions mirror Core's runtime semantics:
 * - `plan_approved`: `approve_plan` sets `plan_approved` and moves the run to `running`.
 * - `decision_gate_resolved`: approval returns the step to `pending` with
 *   `gate_approved`; rejection marks it `canceled` (downstream `skipped`
 *   propagation arrives as separate `step_status_changed` events).
 * - `replan_applied`: preserved steps keep their runtime, reset/added steps
 *   become fresh `pending` records, removed steps are dropped, and the run
 *   either waits for plan approval again or resumes `running`.
 *
 * The event stream does not carry the replacement plan itself, so `plan` is
 * left unchanged by `replan_applied`; call `replaceSnapshot` with a fresh
 * snapshot (see `useOrchestrationStream`) to pick up the new plan content.
 * Events that reference unknown step ids are ignored safely.
 */

import type {
  OrchestrationEvent,
  OrchestrationStreamRunState,
  OrchestrationStreamStepRuntime,
} from './orchestrationEvents.types';

function cloneStep(step: OrchestrationStreamStepRuntime): OrchestrationStreamStepRuntime {
  return { ...step };
}

function cloneState(state: OrchestrationStreamRunState): OrchestrationStreamRunState {
  const steps: Record<string, OrchestrationStreamStepRuntime> = {};
  for (const [id, step] of Object.entries(state.steps)) {
    steps[id] = cloneStep(step);
  }
  return { ...state, steps };
}

function newPendingStep(stepId: string): OrchestrationStreamStepRuntime {
  return {
    step_id: stepId,
    status: 'pending',
    gate_approved: false,
    attempt: 0,
  };
}

function hasOwnStep(state: OrchestrationStreamRunState, stepId: string): boolean {
  return Object.prototype.hasOwnProperty.call(state.steps, stepId);
}

/** Applies one event, returning a new state object and never mutating `state`. */
export function applyOrchestrationEvent(
  state: OrchestrationStreamRunState,
  event: OrchestrationEvent
): OrchestrationStreamRunState {
  switch (event.type) {
    case 'plan_approved': {
      const next = cloneState(state);
      next.plan_approved = true;
      if (next.status === 'awaiting_plan_approval') {
        next.status = 'running';
      }
      return next;
    }
    case 'run_status_changed': {
      const next = cloneState(state);
      next.status = event.to;
      return next;
    }
    case 'step_status_changed': {
      if (!hasOwnStep(state, event.step_id)) {
        return state;
      }
      const next = cloneState(state);
      const step = next.steps[event.step_id];
      step.status = event.to;
      step.attempt = event.attempt;
      // Core skips `None` optional fields when serializing, so an absent
      // `output_summary` / `error` means the recorded value is empty.
      step.output_summary = event.output_summary ?? undefined;
      step.error = event.error ?? undefined;
      if (event.to === 'waiting_decision_gate') {
        step.gate_approved = false;
      }
      return next;
    }
    case 'decision_gate_opened': {
      if (!hasOwnStep(state, event.step_id)) {
        return state;
      }
      const next = cloneState(state);
      const step = next.steps[event.step_id];
      step.status = 'waiting_decision_gate';
      step.gate_approved = false;
      return next;
    }
    case 'decision_gate_resolved': {
      if (!hasOwnStep(state, event.step_id)) {
        return state;
      }
      const next = cloneState(state);
      const step = next.steps[event.step_id];
      if (event.approved) {
        step.gate_approved = true;
        step.gate_decision_note = event.note ?? undefined;
        step.status = 'pending';
      } else {
        step.gate_approved = false;
        step.status = 'canceled';
        step.gate_decision_note = event.note ?? undefined;
        step.error = event.note ?? undefined;
      }
      return next;
    }
    case 'replan_applied': {
      const next = cloneState(state);
      const steps: Record<string, OrchestrationStreamStepRuntime> = {};
      for (const id of event.preserved_step_ids) {
        if (hasOwnStep(state, id)) {
          steps[id] = cloneStep(state.steps[id]);
        }
      }
      for (const id of event.reset_or_added_step_ids) {
        steps[id] = newPendingStep(id);
      }
      // Steps not mentioned by the event and not removed are kept as-is so a
      // partial event can never silently drop runtime records.
      const removed = new Set(event.removed_step_ids);
      const mentioned = new Set([...event.preserved_step_ids, ...event.reset_or_added_step_ids]);
      for (const [id, step] of Object.entries(state.steps)) {
        if (!removed.has(id) && !mentioned.has(id)) {
          steps[id] = cloneStep(step);
        }
      }
      next.steps = steps;
      next.replan_count = event.replan_count;
      next.max_replans = event.replan_count + event.remaining_replans;
      next.last_replan_reason = event.reason ?? undefined;
      if (event.requires_plan_approval) {
        next.plan_approved = false;
        next.status = 'awaiting_plan_approval';
      } else {
        next.plan_approved = true;
        if (next.status === 'awaiting_plan_approval' || next.status === 'failed') {
          next.status = 'running';
        }
      }
      return next;
    }
    case 'run_finished': {
      const next = cloneState(state);
      next.status = event.status;
      return next;
    }
    default: {
      // Exhaustiveness guard: unknown variants leave the state untouched.
      const exhaustive: never = event;
      void exhaustive;
      return state;
    }
  }
}

/** Applies a sequence of events in order. */
export function applyOrchestrationEvents(
  state: OrchestrationStreamRunState,
  events: readonly OrchestrationEvent[]
): OrchestrationStreamRunState {
  let current = state;
  for (const event of events) {
    current = applyOrchestrationEvent(current, event);
  }
  return current;
}
