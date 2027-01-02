/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import OrchestrationRunView from '@/renderer/pages/tasks/OrchestrationRunView';
import {
  getWaitingGateSteps,
  groupRunStepsByWave,
  isOrchestrationRunTerminal,
  summarizeRunProgress,
  type OrchestrationRunPlanStepView,
  type OrchestrationRunState,
  type OrchestrationStepRuntime,
  type OrchestrationStepStatus,
} from '@/renderer/pages/tasks/orchestrationRun.types';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) => (options ? `${key} ${JSON.stringify(options)}` : key),
    i18n: { language: 'en-US' },
  }),
}));

const step = (id: string, overrides: Partial<OrchestrationRunPlanStepView> = {}): OrchestrationRunPlanStepView => ({
  id,
  title: `Title ${id}`,
  description: `Description ${id}`,
  depends_on: [],
  risk_level: 'low',
  requires_decision_gate: false,
  ...overrides,
});

const rt = (
  step_id: string,
  status: OrchestrationStepStatus,
  overrides: Partial<OrchestrationStepRuntime> = {}
): OrchestrationStepRuntime => ({ step_id, status, gate_approved: false, attempt: 0, ...overrides });

/** Diamond: a -> (b, c) -> deploy. Deploy is gated. */
const runState = (overrides: Partial<OrchestrationRunState> = {}): OrchestrationRunState => ({
  plan: {
    goal: 'Prepare the release notes and deploy the docs site',
    summary: 'Draft notes, review them in parallel, then deploy.',
    steps: [
      step('a'),
      step('b', { depends_on: ['a'] }),
      step('c', { depends_on: ['a'] }),
      step('deploy', {
        depends_on: ['b', 'c'],
        risk_level: 'high',
        requires_decision_gate: true,
        decision_gate_reason: 'mentions high-risk action(s): deploy',
      }),
    ],
    waves: [
      { wave_index: 0, step_ids: ['a'] },
      { wave_index: 1, step_ids: ['b', 'c'] },
      { wave_index: 2, step_ids: ['deploy'] },
    ],
    gates: [{ after_step: 'deploy', question: 'Deploy to production?', options: ['Deploy', 'Hold'] }],
    max_parallel: 2,
    risks: [],
    requires_plan_review: true,
    high_risk_step_ids: ['deploy'],
  },
  status: 'running',
  plan_approved: true,
  steps: {
    a: rt('a', 'succeeded', { attempt: 1, output_summary: 'Notes outline ready' }),
    b: rt('b', 'running', { attempt: 2 }),
    c: rt('c', 'failed', { attempt: 1, error: 'Reviewer timed out' }),
    deploy: rt('deploy', 'skipped'),
  },
  replan_count: 0,
  max_replans: 2,
  ...overrides,
});

const waitingState = (overrides: Partial<OrchestrationRunState> = {}): OrchestrationRunState =>
  runState({
    status: 'waiting_decision_gate',
    steps: {
      a: rt('a', 'succeeded', { attempt: 1 }),
      b: rt('b', 'succeeded', { attempt: 1 }),
      c: rt('c', 'succeeded', { attempt: 1 }),
      deploy: rt('deploy', 'waiting_decision_gate'),
    },
    ...overrides,
  });

const textbox = (element: HTMLElement): HTMLElement =>
  element.tagName === 'TEXTAREA' ? element : within(element).getByRole('textbox');

afterEach(() => cleanup());

describe('orchestration run helpers', () => {
  it('summarizes step counts by runtime status', () => {
    expect(summarizeRunProgress(runState())).toEqual({
      total: 4,
      succeeded: 1,
      running: 1,
      waitingGate: 0,
      failed: 1,
      skipped: 1,
      canceled: 0,
      pending: 0,
    });
    const pending = summarizeRunProgress(
      runState({ steps: { a: rt('a', 'canceled'), b: rt('b', 'waiting_decision_gate') } })
    );
    expect(pending.canceled).toBe(1);
    expect(pending.waitingGate).toBe(1);
    expect(pending.pending).toBe(2);
  });

  it('groups steps by wave and joins runtime records, defaulting missing ones to pending', () => {
    const sections = groupRunStepsByWave(runState({ steps: { a: rt('a', 'succeeded') } }));
    expect(sections.map((s) => [s.wave_index, s.steps.map((v) => [v.step.id, v.runtime.status])])).toEqual([
      [0, [['a', 'succeeded']]],
      [
        1,
        [
          ['b', 'pending'],
          ['c', 'pending'],
        ],
      ],
      [2, [['deploy', 'pending']]],
    ]);
  });

  it('schedules waves from dependencies when the plan has no waves', () => {
    const state = runState();
    state.plan = { ...state.plan, waves: [] };
    expect(groupRunStepsByWave(state).map((s) => s.steps.map((v) => v.step.id))).toEqual([
      ['a'],
      ['b', 'c'],
      ['deploy'],
    ]);
  });

  it('returns waiting decision-gate steps in wave/id order', () => {
    const state = waitingState({
      steps: {
        a: rt('a', 'succeeded'),
        b: rt('b', 'waiting_decision_gate'),
        c: rt('c', 'waiting_decision_gate'),
        deploy: rt('deploy', 'pending'),
      },
    });
    expect(getWaitingGateSteps(state).map((v) => v.step.id)).toEqual(['b', 'c']);
    expect(getWaitingGateSteps(runState())).toEqual([]);
  });

  it('knows terminal run statuses', () => {
    expect(isOrchestrationRunTerminal('completed')).toBe(true);
    expect(isOrchestrationRunTerminal('failed')).toBe(true);
    expect(isOrchestrationRunTerminal('canceled')).toBe(true);
    expect(isOrchestrationRunTerminal('running')).toBe(false);
    expect(isOrchestrationRunTerminal('awaiting_plan_approval')).toBe(false);
    expect(isOrchestrationRunTerminal('waiting_decision_gate')).toBe(false);
  });
});

describe('OrchestrationRunView', () => {
  it('renders run status, goal and progress summary', () => {
    render(<OrchestrationRunView state={runState()} />);
    expect(screen.getByTestId('orchestration-run-status')).toHaveAttribute('data-status', 'running');
    expect(screen.getByTestId('orchestration-run-status')).toHaveTextContent(
      'conversation.orchestrationRun.status.running'
    );
    expect(screen.getByTestId('orchestration-run-goal')).toHaveTextContent(
      'Prepare the release notes and deploy the docs site'
    );
    expect(screen.getByTestId('orchestration-run-progress-completed')).toHaveTextContent('"done":1');
    expect(screen.getByTestId('orchestration-run-progress-completed')).toHaveTextContent('"total":4');
    expect(screen.getByTestId('orchestration-run-progress-running')).toHaveTextContent('"count":1');
    expect(screen.getByTestId('orchestration-run-progress-failed')).toHaveTextContent('"count":1');
    expect(screen.getByTestId('orchestration-run-progress-skipped')).toHaveTextContent('"count":1');
    expect(screen.queryByTestId('orchestration-run-replan')).toBeNull();
  });

  it.each(['awaiting_plan_approval', 'running', 'waiting_decision_gate', 'completed', 'failed', 'canceled'] as const)(
    'renders the %s run status pill',
    (status) => {
      render(<OrchestrationRunView state={runState({ status })} />);
      expect(screen.getByTestId('orchestration-run-status')).toHaveTextContent(
        `conversation.orchestrationRun.status.${status}`
      );
    }
  );

  it('shows the awaiting-plan hint only before plan approval', () => {
    render(<OrchestrationRunView state={runState({ status: 'awaiting_plan_approval', plan_approved: false })} />);
    expect(screen.getByTestId('orchestration-run-awaiting-plan')).toBeInTheDocument();
    cleanup();
    render(<OrchestrationRunView state={runState()} />);
    expect(screen.queryByTestId('orchestration-run-awaiting-plan')).toBeNull();
  });

  it('renders wave-by-wave step statuses, output summaries, errors and retry attempts', () => {
    render(
      <OrchestrationRunView
        state={runState({
          steps: {
            a: rt('a', 'succeeded', { attempt: 1, output_summary: 'Notes outline ready' }),
            b: rt('b', 'running', { attempt: 3 }),
            c: rt('c', 'canceled', { attempt: 1 }),
            deploy: rt('deploy', 'skipped'),
          },
        })}
      />
    );
    const wave1 = screen.getByTestId('orchestration-run-wave-1');
    expect(within(wave1).getByTestId('orchestration-run-step-b')).toHaveAttribute('data-status', 'running');
    expect(within(wave1).getByTestId('orchestration-run-step-c')).toHaveAttribute('data-status', 'canceled');
    expect(screen.getByTestId('orchestration-run-step-a')).toHaveAttribute('data-status', 'succeeded');
    expect(screen.getByTestId('orchestration-run-step-deploy')).toHaveAttribute('data-status', 'skipped');
    expect(screen.getByTestId('orchestration-run-step-status-b')).toHaveTextContent(
      'conversation.orchestrationRun.stepStatus.running'
    );
    expect(screen.getByTestId('orchestration-run-step-output-a')).toHaveTextContent('Notes outline ready');
    expect(screen.getByTestId('orchestration-run-step-attempt-b')).toHaveTextContent('"count":3');
    expect(screen.queryByTestId('orchestration-run-step-attempt-a')).toBeNull();
    expect(screen.getByTestId('orchestration-run-wave-parallel-1')).toHaveTextContent('"count":2');
  });

  it('shows a failed step error callout', () => {
    render(<OrchestrationRunView state={runState({ status: 'failed' })} />);
    const error = screen.getByTestId('orchestration-run-step-error-c');
    expect(error).toHaveTextContent('Reviewer timed out');
    expect(screen.getByTestId('orchestration-run-step-c')).toHaveAttribute('data-status', 'failed');
  });

  it('shows the replan indicator and last replan reason when the run was replanned', () => {
    render(
      <OrchestrationRunView
        state={runState({ replan_count: 1, max_replans: 2, last_replan_reason: 'Reviewer asked for a shorter draft' })}
      />
    );
    const pill = screen.getByTestId('orchestration-run-replan');
    expect(pill).toHaveTextContent('"count":1');
    expect(pill).toHaveTextContent('"max":2');
    expect(screen.getByTestId('orchestration-run-replan-reason')).toHaveTextContent(
      'Reviewer asked for a shorter draft'
    );
  });

  it('defaults max replans to the Core default when omitted', () => {
    render(<OrchestrationRunView state={runState({ replan_count: 2, max_replans: undefined })} />);
    expect(screen.getByTestId('orchestration-run-replan')).toHaveTextContent('"max":2');
  });

  it('renders an inline decision gate with reason and wires approve with an optional note', () => {
    const onApproveGate = vi.fn();
    const onRejectGate = vi.fn();
    render(<OrchestrationRunView state={waitingState()} onApproveGate={onApproveGate} onRejectGate={onRejectGate} />);
    const gate = screen.getByTestId('orchestration-run-gate-deploy');
    expect(within(gate).getByTestId('orchestration-run-gate-step-deploy')).toHaveTextContent('Title deploy');
    expect(within(gate).getByTestId('orchestration-run-gate-reason-deploy')).toHaveTextContent(
      'mentions high-risk action(s): deploy'
    );
    expect(within(gate).getByTestId('orchestration-run-gate-reason-deploy')).toHaveTextContent('Deploy to production?');

    fireEvent.click(screen.getByTestId('orchestration-run-gate-approve-deploy'));
    expect(onApproveGate).toHaveBeenCalledWith('deploy', undefined);

    const textarea = textbox(screen.getByTestId('orchestration-run-gate-note-deploy'));
    fireEvent.change(textarea, { target: { value: '  Ship after smoke test  ' } });
    fireEvent.click(screen.getByTestId('orchestration-run-gate-approve-deploy'));
    expect(onApproveGate).toHaveBeenLastCalledWith('deploy', 'Ship after smoke test');
    expect(onRejectGate).not.toHaveBeenCalled();
  });

  it('wires reject with an optional reason', () => {
    const onRejectGate = vi.fn();
    render(<OrchestrationRunView state={waitingState()} onApproveGate={vi.fn()} onRejectGate={onRejectGate} />);
    fireEvent.click(screen.getByTestId('orchestration-run-gate-reject-deploy'));
    expect(onRejectGate).toHaveBeenCalledWith('deploy', undefined);

    const note = screen.getByTestId('orchestration-run-gate-note-deploy');
    const textarea = textbox(note);
    fireEvent.change(textarea, { target: { value: 'Not ready' } });
    fireEvent.click(screen.getByTestId('orchestration-run-gate-reject-deploy'));
    expect(onRejectGate).toHaveBeenLastCalledWith('deploy', 'Not ready');
  });

  it('hides gate action buttons whose callbacks are not provided', () => {
    render(<OrchestrationRunView state={waitingState()} onApproveGate={vi.fn()} />);
    expect(screen.getByTestId('orchestration-run-gate-approve-deploy')).toBeInTheDocument();
    expect(screen.queryByTestId('orchestration-run-gate-reject-deploy')).toBeNull();
    cleanup();
    render(<OrchestrationRunView state={waitingState()} />);
    expect(screen.getByTestId('orchestration-run-gate-deploy')).toBeInTheDocument();
    expect(screen.queryByTestId('orchestration-run-gate-approve-deploy')).toBeNull();
    expect(screen.queryByTestId('orchestration-run-gate-note-deploy')).toBeNull();
  });

  it('shows a recorded gate decision note and does not duplicate a rejection reason', () => {
    render(
      <OrchestrationRunView
        state={runState({
          status: 'canceled',
          steps: {
            a: rt('a', 'succeeded', { attempt: 1 }),
            b: rt('b', 'succeeded', { attempt: 1 }),
            c: rt('c', 'succeeded', { attempt: 1 }),
            deploy: rt('deploy', 'canceled', { gate_decision_note: 'Hold the release', error: 'Hold the release' }),
          },
        })}
      />
    );
    expect(screen.getByTestId('orchestration-run-step-note-deploy')).toHaveTextContent('Hold the release');
    expect(screen.queryByTestId('orchestration-run-step-error-deploy')).toBeNull();
    expect(screen.queryByTestId('orchestration-run-gates')).toBeNull();
  });

  it('shows Cancel run only while the run is active and onCancelRun is provided', () => {
    const onCancelRun = vi.fn();
    for (const status of ['awaiting_plan_approval', 'running', 'waiting_decision_gate'] as const) {
      render(<OrchestrationRunView state={runState({ status })} onCancelRun={onCancelRun} />);
      fireEvent.click(screen.getByTestId('orchestration-run-cancel'));
      cleanup();
    }
    expect(onCancelRun).toHaveBeenCalledTimes(3);

    for (const status of ['completed', 'failed', 'canceled'] as const) {
      render(<OrchestrationRunView state={runState({ status })} onCancelRun={onCancelRun} />);
      expect(screen.queryByTestId('orchestration-run-cancel')).toBeNull();
      cleanup();
    }
    render(<OrchestrationRunView state={runState()} />);
    expect(screen.queryByTestId('orchestration-run-cancel')).toBeNull();
  });

  it('locks all actions while submitting and shows a spinner on cancel', () => {
    const onCancelRun = vi.fn();
    const onApproveGate = vi.fn();
    render(
      <OrchestrationRunView
        state={waitingState()}
        onCancelRun={onCancelRun}
        onApproveGate={onApproveGate}
        onRejectGate={vi.fn()}
        submitting
      />
    );
    const cancel = screen.getByTestId('orchestration-run-cancel');
    expect(cancel).toBeDisabled();
    expect(screen.getByTestId('orchestration-run-gate-approve-deploy')).toBeDisabled();
    expect(screen.getByTestId('orchestration-run-gate-reject-deploy')).toBeDisabled();
    fireEvent.click(cancel);
    fireEvent.click(screen.getByTestId('orchestration-run-gate-approve-deploy'));
    expect(onCancelRun).not.toHaveBeenCalled();
    expect(onApproveGate).not.toHaveBeenCalled();
  });

  it('locks actions while a gate decision for a step is in flight', () => {
    const onApproveGate = vi.fn();
    const onCancelRun = vi.fn();
    render(
      <OrchestrationRunView
        state={waitingState()}
        onApproveGate={onApproveGate}
        onRejectGate={vi.fn()}
        onCancelRun={onCancelRun}
        busyStepId='deploy'
      />
    );
    expect(screen.getByTestId('orchestration-run-step-deploy')).toHaveAttribute('data-busy', 'true');
    expect(screen.getByTestId('orchestration-run-gate-approve-deploy')).toBeDisabled();
    expect(screen.getByTestId('orchestration-run-cancel')).toBeDisabled();
    fireEvent.click(screen.getByTestId('orchestration-run-gate-reject-deploy'));
    expect(onApproveGate).not.toHaveBeenCalled();
  });

  it('renders an empty state when the plan has no steps', () => {
    const state = runState({ steps: {} });
    state.plan = { ...state.plan, steps: [], waves: [] };
    render(<OrchestrationRunView state={state} />);
    expect(screen.getByTestId('orchestration-run-empty')).toBeInTheDocument();
  });
});
