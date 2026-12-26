/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import OrchestrationPlanReviewCard from '@/renderer/pages/tasks/OrchestrationPlanReviewCard';
import {
  countDecisionGates,
  groupPlanStepsByWave,
  normalizeOrchestrationPlan,
  type OrchestrationPlan,
  type OrchestrationStep,
} from '@/renderer/pages/tasks/orchestrationPlan.types';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) => (options ? `${key} ${JSON.stringify(options)}` : key),
    i18n: { language: 'en-US' },
  }),
}));

const step = (id: string, overrides: Partial<OrchestrationStep> = {}): OrchestrationStep => ({
  id,
  title: `Title ${id}`,
  description: `Description ${id}`,
  depends_on: [],
  risk_level: 'low',
  requires_decision_gate: false,
  estimated_kind: 'work',
  workspace: 'read_only',
  acceptance: [],
  ...overrides,
});

/** Diamond: a -> (b, c) -> deploy. Deploy is high risk and gated. */
const plan = (overrides: Partial<OrchestrationPlan> = {}): OrchestrationPlan => ({
  goal: 'Prepare the release notes and deploy the docs site',
  summary: 'Draft notes, review them in parallel, then deploy.',
  steps: [
    step('a', { estimated_kind: 'research', role: 'Researcher' }),
    step('b', { depends_on: ['a'], estimated_kind: 'implement', workspace: 'worktree', acceptance: ['Notes drafted'] }),
    step('c', { depends_on: ['a'], risk_level: 'medium', estimated_kind: 'review' }),
    step('deploy', {
      depends_on: ['b', 'c'],
      risk_level: 'high',
      requires_decision_gate: true,
      decision_gate_reason: 'mentions high-risk action(s): deploy',
      estimated_kind: 'deliver',
    }),
  ],
  waves: [
    { wave_index: 0, step_ids: ['a'] },
    { wave_index: 1, step_ids: ['b', 'c'] },
    { wave_index: 2, step_ids: ['deploy'] },
  ],
  gates: [{ after_step: 'deploy', question: 'Deploy to production?', options: ['Deploy', 'Hold'] }],
  max_parallel: 2,
  risks: ['Deploy touches production'],
  requires_plan_review: true,
  high_risk_step_ids: ['deploy'],
  ...overrides,
});

afterEach(() => cleanup());

const ids = (sections: ReturnType<typeof groupPlanStepsByWave>) =>
  sections.map((section) => [section.wave_index, section.steps.map((s) => s.id)]);

describe('OrchestrationPlanReviewCard', () => {
  it('renders goal, summary, metadata, waves and steps', () => {
    render(<OrchestrationPlanReviewCard plan={plan()} onApprove={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByTestId('orchestration-plan-goal')).toHaveTextContent(
      'Prepare the release notes and deploy the docs site'
    );
    expect(screen.getByTestId('orchestration-plan-summary')).toHaveTextContent('Draft notes, review them in parallel');
    expect(screen.getByTestId('orchestration-plan-meta-steps')).toHaveTextContent('"count":4');
    expect(screen.getByTestId('orchestration-plan-meta-waves')).toHaveTextContent('"count":3');
    expect(screen.getByTestId('orchestration-plan-meta-parallel')).toHaveTextContent('"count":2');
    expect(screen.getByTestId('orchestration-plan-meta-gates')).toHaveTextContent('"count":1');

    const wave0 = screen.getByTestId('orchestration-plan-wave-0');
    const wave1 = screen.getByTestId('orchestration-plan-wave-1');
    const wave2 = screen.getByTestId('orchestration-plan-wave-2');
    expect(within(wave0).getByText(/waveLabel.*"index":1/)).toBeInTheDocument();
    expect(within(wave1).getByText(/waveLabel.*"index":2/)).toBeInTheDocument();
    expect(within(wave2).getByText(/waveLabel.*"index":3/)).toBeInTheDocument();
    expect(within(wave0).getByTestId('orchestration-plan-step-a')).toBeInTheDocument();
    expect(within(wave1).getByTestId('orchestration-plan-step-b')).toBeInTheDocument();
    expect(within(wave1).getByTestId('orchestration-plan-step-c')).toBeInTheDocument();
    expect(within(wave2).getByTestId('orchestration-plan-step-deploy')).toBeInTheDocument();

    // Parallel indicator only on waves with more than one step.
    expect(screen.queryByTestId('orchestration-plan-wave-parallel-0')).toBeNull();
    expect(screen.getByTestId('orchestration-plan-wave-parallel-1')).toHaveTextContent('"count":2');

    const b = screen.getByTestId('orchestration-plan-step-b');
    expect(b).toHaveTextContent('Title b');
    expect(b).toHaveTextContent('Description b');
    expect(b).toHaveTextContent('conversation.orchestrationPlan.kind.implement');
    expect(b).toHaveTextContent('conversation.orchestrationPlan.workspace.worktree');
    expect(b).toHaveTextContent('Notes drafted');
    expect(screen.getByTestId('orchestration-plan-step-dep-b-a')).toHaveTextContent('a');
    expect(screen.getByTestId('orchestration-plan-step-dep-deploy-b')).toBeInTheDocument();
    expect(screen.getByTestId('orchestration-plan-step-dep-deploy-c')).toBeInTheDocument();
    expect(screen.getByTestId('orchestration-plan-step-role-a')).toHaveTextContent('Researcher');
    expect(screen.getByTestId('orchestration-plan-step-risk-c')).toHaveTextContent(
      'conversation.orchestrationPlan.risk.medium'
    );
  });

  it('hides the optional summary and gate pill when absent', () => {
    render(
      <OrchestrationPlanReviewCard
        plan={plan({
          summary: '',
          risks: [],
          high_risk_step_ids: [],
          gates: [],
          steps: [step('a')],
          waves: [{ wave_index: 0, step_ids: ['a'] }],
        })}
        onApprove={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    expect(screen.queryByTestId('orchestration-plan-summary')).toBeNull();
    expect(screen.queryByTestId('orchestration-plan-meta-gates')).toBeNull();
    expect(screen.queryByTestId('orchestration-plan-risks')).toBeNull();
  });

  it('shows the risk banner, high-risk badge, decision-gate notice, reason and gate question', () => {
    render(<OrchestrationPlanReviewCard plan={plan()} onApprove={vi.fn()} onCancel={vi.fn()} />);
    const risks = screen.getByTestId('orchestration-plan-risks');
    expect(risks).toHaveTextContent('conversation.orchestrationPlan.risksTitle');
    expect(risks).toHaveTextContent('Title deploy');
    expect(risks).toHaveTextContent('Deploy touches production');

    const deploy = screen.getByTestId('orchestration-plan-step-deploy');
    expect(deploy).toHaveAttribute('data-risk', 'high');
    expect(deploy).toHaveAttribute('data-gated', 'true');
    expect(screen.getByTestId('orchestration-plan-step-risk-deploy')).toHaveTextContent(
      'conversation.orchestrationPlan.risk.high'
    );
    const gate = screen.getByTestId('orchestration-plan-step-gate-deploy');
    expect(gate).toHaveTextContent('conversation.orchestrationPlan.decisionGate');
    expect(screen.getByTestId('orchestration-plan-step-gate-reason-deploy')).toHaveTextContent(
      'mentions high-risk action(s): deploy'
    );
    expect(gate).toHaveTextContent('Deploy to production?');
    expect(gate).toHaveTextContent('Deploy / Hold');
    expect(screen.queryByTestId('orchestration-plan-step-gate-a')).toBeNull();
  });

  it('treats steps listed in high_risk_step_ids as gated even without the step flag', () => {
    const p = plan({
      steps: [step('a'), step('x', { depends_on: ['a'] })],
      waves: [
        { wave_index: 0, step_ids: ['a'] },
        { wave_index: 1, step_ids: ['x'] },
      ],
      gates: [],
      risks: [],
      high_risk_step_ids: ['x'],
    });
    render(<OrchestrationPlanReviewCard plan={p} onApprove={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByTestId('orchestration-plan-step-x')).toHaveAttribute('data-risk', 'high');
    expect(screen.getByTestId('orchestration-plan-step-gate-x')).toBeInTheDocument();
    expect(screen.getByTestId('orchestration-plan-risks')).toHaveTextContent('Title x');
  });

  it('invokes onApprove and onCancel', () => {
    const onApprove = vi.fn();
    const onCancel = vi.fn();
    render(<OrchestrationPlanReviewCard plan={plan()} onApprove={onApprove} onCancel={onCancel} />);
    fireEvent.click(screen.getByTestId('orchestration-plan-approve'));
    expect(onApprove).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('orchestration-plan-cancel'));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onApprove).toHaveBeenCalledTimes(1);
  });

  it('hides Request changes when no onRequestChanges callback is given', () => {
    render(<OrchestrationPlanReviewCard plan={plan()} onApprove={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.queryByTestId('orchestration-plan-request-changes')).toBeNull();
  });

  it('opens the revision note and submits only a non-empty trimmed note', () => {
    const onRequestChanges = vi.fn();
    render(
      <OrchestrationPlanReviewCard
        plan={plan()}
        onApprove={vi.fn()}
        onRequestChanges={onRequestChanges}
        onCancel={vi.fn()}
      />
    );
    expect(screen.queryByTestId('orchestration-plan-revision')).toBeNull();
    fireEvent.click(screen.getByTestId('orchestration-plan-request-changes'));
    const textarea = screen.getByTestId('orchestration-plan-revision-note');
    expect(screen.getByTestId('orchestration-plan-revision-submit')).toBeDisabled();

    fireEvent.change(textarea, { target: { value: '   ' } });
    expect(screen.getByTestId('orchestration-plan-revision-submit')).toBeDisabled();
    fireEvent.click(screen.getByTestId('orchestration-plan-revision-submit'));
    expect(onRequestChanges).not.toHaveBeenCalled();

    fireEvent.change(textarea, { target: { value: '  Split the deploy step  ' } });
    expect(screen.getByTestId('orchestration-plan-revision-submit')).not.toBeDisabled();
    fireEvent.click(screen.getByTestId('orchestration-plan-revision-submit'));
    expect(onRequestChanges).toHaveBeenCalledTimes(1);
    expect(onRequestChanges).toHaveBeenCalledWith('Split the deploy step');
  });

  it('can dismiss the revision note without submitting', () => {
    const onRequestChanges = vi.fn();
    render(
      <OrchestrationPlanReviewCard
        plan={plan()}
        onApprove={vi.fn()}
        onRequestChanges={onRequestChanges}
        onCancel={vi.fn()}
      />
    );
    fireEvent.click(screen.getByTestId('orchestration-plan-request-changes'));
    fireEvent.change(screen.getByTestId('orchestration-plan-revision-note'), { target: { value: 'draft' } });
    fireEvent.click(screen.getByTestId('orchestration-plan-revision-dismiss'));
    expect(screen.queryByTestId('orchestration-plan-revision')).toBeNull();
    fireEvent.click(screen.getByTestId('orchestration-plan-request-changes'));
    expect(screen.getByTestId('orchestration-plan-revision-note')).toHaveValue('');
    expect(onRequestChanges).not.toHaveBeenCalled();
  });

  it('disables every action while submitting', () => {
    const onApprove = vi.fn();
    const onCancel = vi.fn();
    const onRequestChanges = vi.fn();
    const props = { plan: plan(), onApprove, onRequestChanges, onCancel };
    const { rerender } = render(<OrchestrationPlanReviewCard {...props} />);
    fireEvent.click(screen.getByTestId('orchestration-plan-request-changes'));
    fireEvent.change(screen.getByTestId('orchestration-plan-revision-note'), { target: { value: 'change it' } });

    rerender(<OrchestrationPlanReviewCard {...props} submitting />);
    for (const id of [
      'orchestration-plan-approve',
      'orchestration-plan-cancel',
      'orchestration-plan-request-changes',
      'orchestration-plan-revision-submit',
      'orchestration-plan-revision-dismiss',
    ]) {
      expect(screen.getByTestId(id)).toBeDisabled();
    }
    fireEvent.click(screen.getByTestId('orchestration-plan-approve'));
    fireEvent.click(screen.getByTestId('orchestration-plan-cancel'));
    fireEvent.click(screen.getByTestId('orchestration-plan-revision-submit'));
    expect(onApprove).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
    expect(onRequestChanges).not.toHaveBeenCalled();
  });

  it('disables actions when disabled is set', () => {
    const onApprove = vi.fn();
    render(<OrchestrationPlanReviewCard plan={plan()} onApprove={onApprove} onCancel={vi.fn()} disabled />);
    expect(screen.getByTestId('orchestration-plan-approve')).toBeDisabled();
    fireEvent.click(screen.getByTestId('orchestration-plan-approve'));
    expect(onApprove).not.toHaveBeenCalled();
  });

  it('shows an empty state when the plan has no steps', () => {
    render(
      <OrchestrationPlanReviewCard
        plan={plan({ steps: [], waves: [], gates: [], risks: [], high_risk_step_ids: [] })}
        onApprove={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    expect(screen.getByTestId('orchestration-plan-empty')).toBeInTheDocument();
  });
});

describe('groupPlanStepsByWave', () => {
  it('maps plan.waves to ordered sections and keeps step_ids order', () => {
    const p = plan({
      waves: [
        { wave_index: 2, step_ids: ['deploy'] },
        { wave_index: 0, step_ids: ['a'] },
        { wave_index: 1, step_ids: ['c', 'b'] },
      ],
    });
    expect(ids(groupPlanStepsByWave(p))).toEqual([
      [0, ['a']],
      [1, ['c', 'b']],
      [2, ['deploy']],
    ]);
  });

  it('falls back to dependency scheduling when waves are empty', () => {
    expect(ids(groupPlanStepsByWave(plan({ waves: [] })))).toEqual([
      [0, ['a']],
      [1, ['b', 'c']],
      [2, ['deploy']],
    ]);
  });

  it('skips unknown and duplicate ids and appends unreferenced steps', () => {
    const p = plan({
      waves: [
        { wave_index: 0, step_ids: ['a', 'ghost'] },
        { wave_index: 1, step_ids: ['a', 'b'] },
      ],
    });
    expect(ids(groupPlanStepsByWave(p))).toEqual([
      [0, ['a']],
      [1, ['b']],
      [2, ['c']],
      [3, ['deploy']],
    ]);
  });

  it('falls back when waves reference no known step', () => {
    const p = plan({ waves: [{ wave_index: 0, step_ids: ['nope'] }] });
    expect(ids(groupPlanStepsByWave(p))).toEqual([
      [0, ['a']],
      [1, ['b', 'c']],
      [2, ['deploy']],
    ]);
  });

  it('puts steps of a dependency cycle in a final wave instead of dropping them', () => {
    const p = plan({
      steps: [step('a'), step('x', { depends_on: ['y'] }), step('y', { depends_on: ['x'] })],
      waves: [],
    });
    expect(ids(groupPlanStepsByWave(p))).toEqual([
      [0, ['a']],
      [1, ['x', 'y']],
    ]);
  });

  it('returns no sections for an empty plan', () => {
    expect(groupPlanStepsByWave({ steps: [], waves: [] })).toEqual([]);
  });
});

describe('countDecisionGates and normalizeOrchestrationPlan', () => {
  it('counts gated and high-risk steps once', () => {
    expect(countDecisionGates(plan())).toBe(1);
    expect(
      countDecisionGates({
        steps: [step('a', { requires_decision_gate: true }), step('b')],
        high_risk_step_ids: ['a', 'b'],
      })
    ).toBe(2);
  });

  it('normalizes a Core wire payload and applies serde defaults', () => {
    const wire = {
      goal: 'Ship it',
      steps: [
        { id: 'a', title: 'Draft', risk_level: 'low' },
        { key: 'b', title: 'Deploy', depends_on: ['a'], assistant_hint: 'Ops', kind: 'deliver', risk_level: 'high' },
        { title: 'no id' },
      ],
      waves: [
        { wave_index: 0, step_ids: ['a'] },
        { wave_index: 1, step_ids: ['b'] },
      ],
      high_risk_step_ids: ['b'],
      requires_plan_review: true,
    };
    const normalized = normalizeOrchestrationPlan(wire);
    expect(normalized).not.toBeNull();
    expect(normalized?.summary).toBe('');
    expect(normalized?.max_parallel).toBe(2);
    expect(normalized?.steps.map((s) => s.id)).toEqual(['a', 'b']);
    expect(normalized?.steps[0]).toMatchObject({
      description: '',
      depends_on: [],
      requires_decision_gate: false,
      estimated_kind: 'work',
      workspace: 'read_only',
      acceptance: [],
    });
    expect(normalized?.steps[1]).toMatchObject({ role: 'Ops', estimated_kind: 'deliver', risk_level: 'high' });
    expect(normalized?.steps[1].decision_gate_reason).toBeUndefined();
    expect(normalizeOrchestrationPlan(null)).toBeNull();
    expect(normalizeOrchestrationPlan({ goal: 'x' })).toBeNull();
  });
});
