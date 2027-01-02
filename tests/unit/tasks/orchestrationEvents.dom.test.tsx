/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { applyOrchestrationEvent, applyOrchestrationEvents } from '@/renderer/pages/tasks/orchestrationEvents.reducer';
import {
  isOrchestrationEvent,
  isOrchestrationStreamRunState,
  type OrchestrationEvent,
  type OrchestrationStreamRunState,
  type OrchestrationStreamStepRuntime,
} from '@/renderer/pages/tasks/orchestrationEvents.types';
import {
  ORCHESTRATION_EVENT_LOG_LIMIT,
  useOrchestrationStream,
  type OrchestrationStreamListener,
} from '@/renderer/pages/tasks/useOrchestrationStream';

function step(
  stepId: string,
  status: OrchestrationStreamStepRuntime['status'],
  extra: Partial<OrchestrationStreamStepRuntime> = {}
): OrchestrationStreamStepRuntime {
  return { step_id: stepId, status, gate_approved: false, attempt: 0, ...extra };
}

function makeState(overrides: Partial<OrchestrationStreamRunState> = {}): OrchestrationStreamRunState {
  return {
    plan: {
      goal: 'Ship the report',
      summary: '',
      steps: [
        {
          id: 'a',
          title: 'Draft',
          description: '',
          depends_on: [],
          risk_level: 'low',
          requires_decision_gate: false,
          estimated_kind: 'work',
          workspace: 'read_only',
          acceptance: [],
        },
        {
          id: 'b',
          title: 'Deploy',
          description: '',
          depends_on: ['a'],
          risk_level: 'high',
          requires_decision_gate: true,
          decision_gate_reason: 'deploy',
          estimated_kind: 'deliver',
          workspace: 'worktree',
          acceptance: [],
        },
      ],
      waves: [
        { wave_index: 0, step_ids: ['a'] },
        { wave_index: 1, step_ids: ['b'] },
      ],
      gates: [],
      max_parallel: 2,
      risks: [],
      requires_plan_review: true,
      high_risk_step_ids: ['b'],
    },
    status: 'awaiting_plan_approval',
    plan_approved: false,
    steps: { a: step('a', 'pending'), b: step('b', 'pending') },
    replan_count: 0,
    max_replans: 2,
    ...overrides,
  };
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value as Record<string, unknown>).forEach((child) => deepFreeze(child));
    Object.freeze(value);
  }
  return value;
}

const validEvents: Record<OrchestrationEvent['type'], OrchestrationEvent> = {
  plan_approved: { type: 'plan_approved', replan_count: 0 },
  run_status_changed: { type: 'run_status_changed', from: 'awaiting_plan_approval', to: 'running' },
  step_status_changed: {
    type: 'step_status_changed',
    step_id: 'a',
    from: 'pending',
    to: 'running',
    attempt: 1,
  },
  decision_gate_opened: { type: 'decision_gate_opened', step_id: 'b', title: 'Deploy', reason: 'deploy' },
  decision_gate_resolved: { type: 'decision_gate_resolved', step_id: 'b', approved: true },
  replan_applied: {
    type: 'replan_applied',
    replan_count: 1,
    remaining_replans: 1,
    reason: 'step a failed',
    preserved_step_ids: [],
    reset_or_added_step_ids: ['a', 'b'],
    removed_step_ids: [],
    requires_plan_approval: false,
  },
  run_finished: { type: 'run_finished', status: 'completed', succeeded_step_ids: ['a', 'b'], failed_step_ids: [] },
};

describe('isOrchestrationEvent', () => {
  it.each(Object.entries(validEvents))('accepts a valid %s payload', (_type, payload) => {
    expect(isOrchestrationEvent(payload)).toBe(true);
    // Round-trip through JSON like a WS/SSE frame.
    expect(isOrchestrationEvent(JSON.parse(JSON.stringify(payload)))).toBe(true);
  });

  it('accepts null from and omitted optional fields on step_status_changed', () => {
    expect(
      isOrchestrationEvent({ type: 'step_status_changed', step_id: 'c', from: null, to: 'pending', attempt: 0 })
    ).toBe(true);
    expect(
      isOrchestrationEvent({
        type: 'step_status_changed',
        step_id: 'c',
        from: 'running',
        to: 'failed',
        attempt: 2,
        output_summary: null,
        error: 'boom',
      })
    ).toBe(true);
  });

  it('ignores extra forward-compatible fields', () => {
    expect(isOrchestrationEvent({ type: 'plan_approved', replan_count: 1, future_field: true })).toBe(true);
  });

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['string', 'plan_approved'],
    ['number', 3],
    ['array', [{ type: 'plan_approved', replan_count: 0 }]],
    ['missing type', { replan_count: 0 }],
    ['unknown type', { type: 'step_paused', step_id: 'a' }],
    ['non-string type', { type: 1 }],
    ['plan_approved missing count', { type: 'plan_approved' }],
    ['plan_approved negative count', { type: 'plan_approved', replan_count: -1 }],
    ['plan_approved string count', { type: 'plan_approved', replan_count: '1' }],
    ['run_status_changed bad status', { type: 'run_status_changed', from: 'running', to: 'paused' }],
    ['run_status_changed missing from', { type: 'run_status_changed', to: 'running' }],
    [
      'step_status_changed bad to',
      { type: 'step_status_changed', step_id: 'a', from: 'pending', to: 'done', attempt: 1 },
    ],
    [
      'step_status_changed bad from',
      { type: 'step_status_changed', step_id: 'a', from: 'done', to: 'running', attempt: 1 },
    ],
    [
      'step_status_changed missing step_id',
      { type: 'step_status_changed', from: 'pending', to: 'running', attempt: 1 },
    ],
    [
      'step_status_changed fractional attempt',
      { type: 'step_status_changed', step_id: 'a', from: null, to: 'running', attempt: 1.5 },
    ],
    [
      'step_status_changed non-string error',
      { type: 'step_status_changed', step_id: 'a', from: null, to: 'failed', attempt: 1, error: 5 },
    ],
    ['decision_gate_opened missing title', { type: 'decision_gate_opened', step_id: 'b' }],
    ['decision_gate_resolved non-boolean approved', { type: 'decision_gate_resolved', step_id: 'b', approved: 'yes' }],
    [
      'replan_applied non-string ids',
      {
        type: 'replan_applied',
        replan_count: 1,
        remaining_replans: 1,
        preserved_step_ids: [1],
        reset_or_added_step_ids: [],
        removed_step_ids: [],
        requires_plan_approval: false,
      },
    ],
    [
      'replan_applied missing requires_plan_approval',
      {
        type: 'replan_applied',
        replan_count: 1,
        remaining_replans: 1,
        preserved_step_ids: [],
        reset_or_added_step_ids: [],
        removed_step_ids: [],
      },
    ],
    ['run_finished missing lists', { type: 'run_finished', status: 'completed' }],
    ['run_finished bad status', { type: 'run_finished', status: 'done', succeeded_step_ids: [], failed_step_ids: [] }],
  ])('rejects malformed payload: %s', (_label, payload) => {
    expect(isOrchestrationEvent(payload)).toBe(false);
  });
});

describe('isOrchestrationStreamRunState', () => {
  it('accepts a Core-shaped run state and rejects malformed snapshots', () => {
    expect(isOrchestrationStreamRunState(makeState())).toBe(true);
    expect(isOrchestrationStreamRunState(null)).toBe(false);
    expect(isOrchestrationStreamRunState({ ...makeState(), status: 'paused' })).toBe(false);
    expect(isOrchestrationStreamRunState({ ...makeState(), steps: [] })).toBe(false);
    expect(isOrchestrationStreamRunState({ ...makeState(), steps: { a: { step_id: 'a', status: 'nope' } } })).toBe(
      false
    );
    expect(isOrchestrationStreamRunState({ ...makeState(), plan: {} })).toBe(false);
  });
});

describe('applyOrchestrationEvent', () => {
  it('plan_approved marks the plan approved and leaves awaiting state', () => {
    const state = deepFreeze(makeState());
    const next = applyOrchestrationEvent(state, validEvents.plan_approved);
    expect(next).not.toBe(state);
    expect(next.plan_approved).toBe(true);
    expect(next.status).toBe('running');
    expect(state.plan_approved).toBe(false);
    expect(state.status).toBe('awaiting_plan_approval');
  });

  it('run_status_changed moves the run to the target status', () => {
    const state = deepFreeze(makeState({ status: 'running', plan_approved: true }));
    const next = applyOrchestrationEvent(state, {
      type: 'run_status_changed',
      from: 'running',
      to: 'waiting_decision_gate',
    });
    expect(next.status).toBe('waiting_decision_gate');
    expect(next.steps).not.toBe(state.steps);
    expect(state.status).toBe('running');
  });

  it('step_status_changed updates status, attempt, output and error immutably', () => {
    const state = deepFreeze(makeState({ status: 'running', plan_approved: true }));
    const running = applyOrchestrationEvent(state, {
      type: 'step_status_changed',
      step_id: 'a',
      from: 'pending',
      to: 'running',
      attempt: 1,
    });
    expect(running.steps.a).toMatchObject({ status: 'running', attempt: 1 });
    expect(running.steps.b).toEqual(state.steps.b);
    expect(running.steps.a).not.toBe(state.steps.a);

    const failed = applyOrchestrationEvent(running, {
      type: 'step_status_changed',
      step_id: 'a',
      from: 'running',
      to: 'failed',
      attempt: 1,
      error: 'compile error',
    });
    expect(failed.steps.a).toMatchObject({ status: 'failed', error: 'compile error' });

    const succeeded = applyOrchestrationEvent(failed, {
      type: 'step_status_changed',
      step_id: 'a',
      from: 'failed',
      to: 'succeeded',
      attempt: 2,
      output_summary: 'fixed',
    });
    // Absent `error` on the wire means Core recorded no error.
    expect(succeeded.steps.a.status).toBe('succeeded');
    expect(succeeded.steps.a.output_summary).toBe('fixed');
    expect(succeeded.steps.a.error).toBeUndefined();
    expect(succeeded.steps.a.attempt).toBe(2);
    expect(state.steps.a.status).toBe('pending');
  });

  it('decision_gate_opened puts the step into waiting_decision_gate', () => {
    const state = deepFreeze(
      makeState({
        status: 'running',
        plan_approved: true,
        steps: { a: step('a', 'succeeded'), b: step('b', 'pending', { gate_approved: true }) },
      })
    );
    const next = applyOrchestrationEvent(state, validEvents.decision_gate_opened);
    expect(next.steps.b.status).toBe('waiting_decision_gate');
    expect(next.steps.b.gate_approved).toBe(false);
    expect(state.steps.b.status).toBe('pending');
  });

  it('decision_gate_resolved approval returns the step to pending with gate_approved', () => {
    const state = deepFreeze(
      makeState({
        status: 'waiting_decision_gate',
        plan_approved: true,
        steps: { a: step('a', 'succeeded'), b: step('b', 'waiting_decision_gate') },
      })
    );
    const next = applyOrchestrationEvent(state, {
      type: 'decision_gate_resolved',
      step_id: 'b',
      approved: true,
      note: 'go ahead',
    });
    expect(next.steps.b).toMatchObject({ status: 'pending', gate_approved: true, gate_decision_note: 'go ahead' });
    expect(state.steps.b.status).toBe('waiting_decision_gate');
  });

  it('decision_gate_resolved rejection cancels the step and records the note', () => {
    const state = deepFreeze(
      makeState({
        status: 'waiting_decision_gate',
        plan_approved: true,
        steps: { a: step('a', 'succeeded'), b: step('b', 'waiting_decision_gate') },
      })
    );
    const next = applyOrchestrationEvent(state, {
      type: 'decision_gate_resolved',
      step_id: 'b',
      approved: false,
      note: 'not now',
    });
    expect(next.steps.b).toMatchObject({
      status: 'canceled',
      gate_approved: false,
      gate_decision_note: 'not now',
      error: 'not now',
    });
  });

  it('replan_applied preserves, resets, adds and removes steps', () => {
    const state = deepFreeze(
      makeState({
        status: 'failed',
        plan_approved: true,
        steps: {
          a: step('a', 'succeeded', { output_summary: 'ok', attempt: 1 }),
          b: step('b', 'failed', { error: 'boom', attempt: 2 }),
          old: step('old', 'skipped'),
        },
      })
    );
    const next = applyOrchestrationEvent(state, {
      type: 'replan_applied',
      replan_count: 1,
      remaining_replans: 1,
      reason: 'b failed',
      preserved_step_ids: ['a'],
      reset_or_added_step_ids: ['b', 'c'],
      removed_step_ids: ['old'],
      requires_plan_approval: true,
    });
    expect(next.replan_count).toBe(1);
    expect(next.max_replans).toBe(2);
    expect(next.last_replan_reason).toBe('b failed');
    expect(next.plan_approved).toBe(false);
    expect(next.status).toBe('awaiting_plan_approval');
    expect(Object.keys(next.steps).toSorted()).toEqual(['a', 'b', 'c']);
    expect(next.steps.a).toEqual(state.steps.a);
    expect(next.steps.a).not.toBe(state.steps.a);
    expect(next.steps.b).toEqual({ step_id: 'b', status: 'pending', gate_approved: false, attempt: 0 });
    expect(next.steps.c).toEqual({ step_id: 'c', status: 'pending', gate_approved: false, attempt: 0 });
    expect(state.steps.b.status).toBe('failed');
    expect(Object.keys(state.steps)).toContain('old');
  });

  it('replan_applied without required approval resumes running', () => {
    const state = deepFreeze(
      makeState({ status: 'failed', plan_approved: true, steps: { a: step('a', 'failed'), b: step('b', 'pending') } })
    );
    const next = applyOrchestrationEvent(state, validEvents.replan_applied);
    expect(next.plan_approved).toBe(true);
    expect(next.status).toBe('running');
    expect(next.steps.a.status).toBe('pending');
  });

  it('run_finished sets the terminal status', () => {
    const state = deepFreeze(makeState({ status: 'running', plan_approved: true }));
    for (const status of ['completed', 'failed', 'canceled'] as const) {
      const next = applyOrchestrationEvent(state, {
        type: 'run_finished',
        status,
        succeeded_step_ids: [],
        failed_step_ids: [],
      });
      expect(next.status).toBe(status);
    }
    expect(state.status).toBe('running');
  });

  it('ignores events for unknown step ids without mutating or replacing state', () => {
    const state = deepFreeze(makeState({ status: 'running', plan_approved: true }));
    const unknown: OrchestrationEvent[] = [
      { type: 'step_status_changed', step_id: 'zzz', from: null, to: 'running', attempt: 1 },
      { type: 'decision_gate_opened', step_id: 'zzz', title: 'x' },
      { type: 'decision_gate_resolved', step_id: 'zzz', approved: true },
      { type: 'decision_gate_resolved', step_id: '__proto__', approved: false },
    ];
    for (const event of unknown) {
      expect(applyOrchestrationEvent(state, event)).toBe(state);
    }
    expect(Object.keys(state.steps)).toEqual(['a', 'b']);
  });

  it('applyOrchestrationEvents replays a Core diff sequence in order', () => {
    const state = deepFreeze(makeState());
    const sequence: OrchestrationEvent[] = [
      { type: 'plan_approved', replan_count: 0 },
      { type: 'run_status_changed', from: 'awaiting_plan_approval', to: 'running' },
      { type: 'step_status_changed', step_id: 'a', from: 'pending', to: 'running', attempt: 1 },
      { type: 'step_status_changed', step_id: 'a', from: 'running', to: 'succeeded', attempt: 1, output_summary: 'ok' },
      { type: 'step_status_changed', step_id: 'b', from: 'pending', to: 'waiting_decision_gate', attempt: 0 },
      { type: 'decision_gate_opened', step_id: 'b', title: 'Deploy', reason: 'deploy' },
      { type: 'run_status_changed', from: 'running', to: 'waiting_decision_gate' },
    ];
    const next = applyOrchestrationEvents(state, sequence);
    expect(next.plan_approved).toBe(true);
    expect(next.status).toBe('waiting_decision_gate');
    expect(next.steps.a).toMatchObject({ status: 'succeeded', output_summary: 'ok', attempt: 1 });
    expect(next.steps.b.status).toBe('waiting_decision_gate');
    expect(state.status).toBe('awaiting_plan_approval');
    expect(applyOrchestrationEvents(state, [])).toBe(state);
  });
});

describe('useOrchestrationStream', () => {
  function createChannel() {
    const listeners = new Set<OrchestrationStreamListener>();
    const unsubscribe = vi.fn();
    const subscribe = vi.fn((listener: OrchestrationStreamListener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        unsubscribe();
      };
    });
    const emit = (payload: unknown) => {
      listeners.forEach((listener) => listener(payload));
    };
    return { subscribe, emit, unsubscribe, listeners };
  }

  it('applies live events from the subscription and tracks the log', () => {
    const channel = createChannel();
    const { result } = renderHook(() =>
      useOrchestrationStream({ initialState: makeState(), subscribe: channel.subscribe })
    );
    expect(result.current.isConnected).toBe(true);
    expect(channel.subscribe).toHaveBeenCalledTimes(1);

    act(() => {
      channel.emit(JSON.stringify({ type: 'plan_approved', replan_count: 0 }));
      channel.emit({ type: 'run_status_changed', from: 'awaiting_plan_approval', to: 'running' });
      channel.emit({ type: 'step_status_changed', step_id: 'a', from: 'pending', to: 'running', attempt: 1 });
    });

    expect(result.current.state.plan_approved).toBe(true);
    expect(result.current.state.status).toBe('running');
    expect(result.current.state.steps.a.status).toBe('running');
    expect(result.current.eventLog.map((event) => event.type)).toEqual([
      'plan_approved',
      'run_status_changed',
      'step_status_changed',
    ]);
    expect(result.current.lastError).toBeNull();
  });

  it('rejects invalid payloads without changing state', () => {
    const channel = createChannel();
    const { result } = renderHook(() =>
      useOrchestrationStream({ initialState: makeState(), subscribe: channel.subscribe })
    );
    act(() => {
      channel.emit('{not json');
      channel.emit({ type: 'mystery' });
    });
    expect(result.current.state.status).toBe('awaiting_plan_approval');
    expect(result.current.eventLog).toHaveLength(0);
    expect(result.current.lastError).toBeInstanceOf(Error);

    let applied = true;
    act(() => {
      applied = result.current.applyEvent({ type: 'plan_approved', replan_count: 0 });
    });
    expect(applied).toBe(true);
    expect(result.current.lastError).toBeNull();
  });

  it('caps the event log at the bounded ring-buffer size', () => {
    const { result } = renderHook(() => useOrchestrationStream({ initialState: makeState() }));
    expect(result.current.isConnected).toBe(false);
    const total = ORCHESTRATION_EVENT_LOG_LIMIT + 25;
    act(() => {
      result.current.applyEvents(
        Array.from({ length: total }, (_, index) => ({ type: 'plan_approved', replan_count: index }))
      );
    });
    expect(result.current.eventLog).toHaveLength(ORCHESTRATION_EVENT_LOG_LIMIT);
    expect((result.current.eventLog[0] as { replan_count: number }).replan_count).toBe(25);
    expect((result.current.eventLog[ORCHESTRATION_EVENT_LOG_LIMIT - 1] as { replan_count: number }).replan_count).toBe(
      total - 1
    );

    const small = renderHook(() => useOrchestrationStream({ initialState: makeState(), eventLogLimit: 3 }));
    act(() => {
      for (let i = 0; i < 5; i += 1) {
        small.result.current.applyEvent({ type: 'plan_approved', replan_count: i });
      }
    });
    expect(small.result.current.eventLog.map((event) => (event as { replan_count: number }).replan_count)).toEqual([
      2, 3, 4,
    ]);
  });

  it('replaceSnapshot reconciles with the authoritative state and clears the log', async () => {
    const authoritative = makeState({
      status: 'completed',
      plan_approved: true,
      steps: { a: step('a', 'succeeded', { output_summary: 'done' }), b: step('b', 'succeeded') },
    });
    const fetchSnapshot = vi.fn(async () => authoritative);
    const { result } = renderHook(() => useOrchestrationStream({ initialState: makeState(), fetchSnapshot }));

    await act(async () => {
      await Promise.resolve();
    });
    expect(fetchSnapshot).toHaveBeenCalledTimes(1);
    expect(result.current.state.status).toBe('completed');

    act(() => {
      result.current.applyEvent({
        type: 'step_status_changed',
        step_id: 'a',
        from: 'succeeded',
        to: 'failed',
        attempt: 1,
      });
      result.current.replaceSnapshot(makeState({ status: 'running', plan_approved: true }));
    });
    expect(result.current.state.status).toBe('running');
    expect(result.current.state.steps.a.status).toBe('pending');
    expect(result.current.eventLog).toHaveLength(0);

    let ok = true;
    act(() => {
      ok = result.current.replaceSnapshot({ status: 'running' });
    });
    expect(ok).toBe(false);
    expect(result.current.state.status).toBe('running');
    expect(result.current.lastError?.message).toMatch(/snapshot/);

    act(() => {
      result.current.reset();
    });
    expect(result.current.state.status).toBe('awaiting_plan_approval');
  });

  it('records fetchSnapshot failures in lastError', async () => {
    const fetchSnapshot = vi.fn(async () => {
      throw new Error('offline');
    });
    const { result } = renderHook(() => useOrchestrationStream({ initialState: makeState(), fetchSnapshot }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.lastError?.message).toBe('offline');
    expect(result.current.state.status).toBe('awaiting_plan_approval');
  });

  it('unsubscribes on unmount and when the subscription changes', () => {
    const first = createChannel();
    const second = createChannel();
    const { rerender, unmount, result } = renderHook(
      ({ subscribe }) => useOrchestrationStream({ initialState: makeState(), subscribe }),
      { initialProps: { subscribe: first.subscribe } }
    );
    expect(first.listeners.size).toBe(1);

    rerender({ subscribe: second.subscribe });
    expect(first.unsubscribe).toHaveBeenCalledTimes(1);
    expect(first.listeners.size).toBe(0);
    expect(second.listeners.size).toBe(1);

    act(() => {
      first.emit({ type: 'plan_approved', replan_count: 0 });
    });
    expect(result.current.state.plan_approved).toBe(false);

    unmount();
    expect(second.unsubscribe).toHaveBeenCalledTimes(1);
    expect(second.listeners.size).toBe(0);
  });
});
