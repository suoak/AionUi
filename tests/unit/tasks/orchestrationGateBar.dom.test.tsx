/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import OrchestrationGateBar from '@/renderer/pages/tasks/OrchestrationGateBar';
import type {
  OrchestrationStreamRunState,
  OrchestrationStreamStepRuntime,
} from '@/renderer/pages/tasks/orchestrationEvents.types';
import {
  extractPendingDecisionGates,
  type OrchestrationPendingGate,
} from '@/renderer/pages/tasks/orchestrationGateBar.types';

vi.mock('react-i18next', async () => {
  const locale = await import('@/renderer/services/i18n/locales/en-US/conversation.json');
  const translate = (key: string, options?: Record<string, unknown>) => {
    let value: unknown = { conversation: locale.default };
    for (const part of key.split('.')) {
      value = value && typeof value === 'object' ? (value as Record<string, unknown>)[part] : undefined;
    }
    if (typeof value !== 'string') return key;
    return value.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => {
      return String(options?.[name] ?? '');
    });
  };
  return {
    useTranslation: () => {
      return { t: translate, i18n: { language: 'en-US' } };
    },
  };
});

const el = (name: string) => screen.getByTestId(`orchestration-gate-bar-${name}`);
const maybe = (name: string) => screen.queryByTestId(`orchestration-gate-bar-${name}`);
const bar = () => screen.queryByTestId('orchestration-gate-bar');

function runtime(stepId: string, status: OrchestrationStreamStepRuntime['status']): OrchestrationStreamStepRuntime {
  return { step_id: stepId, status, gate_approved: false, attempt: 0 };
}

function planStep(
  id: string,
  title: string,
  extra: Partial<OrchestrationStreamRunState['plan']['steps'][number]> = {}
): OrchestrationStreamRunState['plan']['steps'][number] {
  return {
    id,
    title,
    description: '',
    depends_on: [],
    risk_level: 'low',
    requires_decision_gate: false,
    estimated_kind: 'work',
    workspace: 'read_only',
    acceptance: [],
    ...extra,
  };
}

function makeState(overrides: Partial<OrchestrationStreamRunState> = {}): OrchestrationStreamRunState {
  return {
    plan: {
      goal: 'Ship the release',
      summary: '',
      steps: [
        planStep('collect', 'Collect changes'),
        planStep('deploy', 'Deploy to production', {
          risk_level: 'high',
          requires_decision_gate: true,
          decision_gate_reason: 'Production deploy',
        }),
        planStep('notify', 'Notify customers', {
          risk_level: 'medium',
          requires_decision_gate: true,
          decision_gate_reason: 'External message',
        }),
      ],
      waves: [],
      gates: [
        { after_step: 'deploy', question: 'Deploy now or wait for QA?', options: ['Deploy now', 'Wait for QA', ' '] },
        { after_step: 'other', question: 'Unrelated?', options: ['x'] },
      ],
      max_parallel: 2,
      risks: [],
      requires_plan_review: true,
      high_risk_step_ids: ['deploy'],
    },
    status: 'waiting_decision_gate',
    plan_approved: true,
    steps: {
      collect: runtime('collect', 'succeeded'),
      deploy: runtime('deploy', 'waiting_decision_gate'),
      notify: runtime('notify', 'pending'),
    },
    replan_count: 0,
    max_replans: 2,
    ...overrides,
  };
}

const directGates: OrchestrationPendingGate[] = [
  {
    stepId: 'deploy',
    title: 'Deploy to production',
    reason: 'Production deploy',
    question: 'Deploy now or wait for QA?',
    options: ['Deploy now', 'Wait for QA'],
    riskLevel: 'high',
  },
  { stepId: 'notify', title: 'Notify customers', riskLevel: 'medium' },
];

afterEach(() => {
  cleanup();
});

describe('extractPendingDecisionGates', () => {
  it('returns waiting gates in plan order with title, reason, risk, question and options', () => {
    const state = makeState({
      steps: {
        notify: runtime('notify', 'waiting_decision_gate'),
        deploy: runtime('deploy', 'waiting_decision_gate'),
        collect: runtime('collect', 'succeeded'),
      },
    });
    expect(extractPendingDecisionGates(state)).toEqual([
      {
        stepId: 'deploy',
        title: 'Deploy to production',
        reason: 'Production deploy',
        question: 'Deploy now or wait for QA?',
        options: ['Deploy now', 'Wait for QA'],
        riskLevel: 'high',
      },
      {
        stepId: 'notify',
        title: 'Notify customers',
        reason: 'External message',
        riskLevel: 'medium',
      },
    ]);
  });

  it('returns an empty list when nothing waits or the snapshot is missing', () => {
    expect(
      extractPendingDecisionGates(
        makeState({ steps: { collect: runtime('collect', 'running'), deploy: runtime('deploy', 'pending') } })
      )
    ).toEqual([]);
    expect(extractPendingDecisionGates(null)).toEqual([]);
    expect(extractPendingDecisionGates(undefined)).toEqual([]);
  });

  it('keeps a waiting runtime step that is missing from the plan', () => {
    const state = makeState({ steps: { ghost: runtime('ghost', 'waiting_decision_gate') } });
    expect(extractPendingDecisionGates(state)).toEqual([{ stepId: 'ghost', title: 'ghost' }]);
  });
});

describe('OrchestrationGateBar', () => {
  it('renders null when no gate is pending', () => {
    const { container, rerender } = render(<OrchestrationGateBar gates={[]} onApprove={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<OrchestrationGateBar state={makeState({ steps: {} })} onApprove={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<OrchestrationGateBar onApprove={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('derives the pending gate from an OrchestrationStreamRunState', () => {
    render(<OrchestrationGateBar state={makeState()} onApprove={vi.fn()} onReject={vi.fn()} />);
    expect(bar()).toHaveAttribute('data-step-id', 'deploy');
    expect(el('step-title')).toHaveTextContent('Deploy to production');
    expect(el('risk')).toHaveAttribute('data-risk', 'high');
    expect(el('risk')).toHaveTextContent('High risk');
    expect(el('reason')).toHaveTextContent('Production deploy');
    expect(el('question')).toHaveTextContent('Deploy now or wait for QA?');
    expect(el('count')).toHaveTextContent('1 waiting');
    expect(maybe('switcher')).toBeNull();
  });

  it('fills the note from an option chip without submitting', () => {
    const onApprove = vi.fn();
    const onReject = vi.fn();
    render(<OrchestrationGateBar gates={directGates} onApprove={onApprove} onReject={onReject} />);
    fireEvent.click(el('option-1'));
    expect(el('note')).toHaveValue('Wait for QA');
    expect(el('option-1')).toHaveAttribute('aria-pressed', 'true');
    expect(onApprove).not.toHaveBeenCalled();
    expect(onReject).not.toHaveBeenCalled();
  });

  it('calls onApprove with the step id and the trimmed note', () => {
    const onApprove = vi.fn();
    render(<OrchestrationGateBar gates={directGates} onApprove={onApprove} onReject={vi.fn()} />);
    fireEvent.click(el('option-0'));
    fireEvent.change(el('note'), { target: { value: '  Deploy now, rollback ready  ' } });
    fireEvent.click(el('approve'));
    expect(onApprove).toHaveBeenCalledTimes(1);
    expect(onApprove).toHaveBeenCalledWith('deploy', 'Deploy now, rollback ready');
  });

  it('calls onReject with the step id and the trimmed reason', () => {
    const onReject = vi.fn();
    const onApprove = vi.fn();
    render(<OrchestrationGateBar gates={directGates} onApprove={onApprove} onReject={onReject} />);
    fireEvent.change(el('note'), { target: { value: '   ' } });
    fireEvent.click(el('reject'));
    expect(onReject).toHaveBeenCalledWith('deploy', '');
    expect(onApprove).not.toHaveBeenCalled();
  });

  it('hides an action whose callback is not provided', () => {
    render(<OrchestrationGateBar gates={directGates} onApprove={vi.fn()} />);
    expect(maybe('approve')).not.toBeNull();
    expect(maybe('reject')).toBeNull();
  });

  it('navigates between multiple waiting gates and keeps each draft note', () => {
    const onApprove = vi.fn();
    render(<OrchestrationGateBar gates={directGates} onApprove={onApprove} onReject={vi.fn()} />);
    expect(el('count')).toHaveTextContent('2 waiting');
    expect(el('position')).toHaveTextContent('1 of 2');
    fireEvent.change(el('note'), { target: { value: 'first note' } });

    fireEvent.click(el('next'));
    expect(bar()).toHaveAttribute('data-step-id', 'notify');
    expect(el('step-title')).toHaveTextContent('Notify customers');
    expect(el('position')).toHaveTextContent('2 of 2');
    expect(el('note')).toHaveValue('');
    expect(maybe('options')).toBeNull();

    fireEvent.click(el('next'));
    expect(bar()).toHaveAttribute('data-step-id', 'deploy');
    expect(el('note')).toHaveValue('first note');

    fireEvent.click(el('prev'));
    expect(bar()).toHaveAttribute('data-step-id', 'notify');
    fireEvent.change(el('note'), { target: { value: ' hold the email ' } });
    fireEvent.click(el('approve'));
    expect(onApprove).toHaveBeenCalledWith('notify', 'hold the email');
  });

  it('locks every control while the selected step is busy', () => {
    const onApprove = vi.fn();
    const onReject = vi.fn();
    render(<OrchestrationGateBar gates={directGates} onApprove={onApprove} onReject={onReject} busyStepId='deploy' />);
    expect(bar()).toHaveAttribute('aria-busy', 'true');
    expect(el('approve')).toBeDisabled();
    expect(el('reject')).toBeDisabled();
    expect(el('note')).toBeDisabled();
    expect(el('option-0')).toBeDisabled();
    fireEvent.click(el('approve'));
    fireEvent.click(el('reject'));
    expect(onApprove).not.toHaveBeenCalled();
    expect(onReject).not.toHaveBeenCalled();
  });

  it('locks actions when another step is busy or disabled is set', () => {
    const onApprove = vi.fn();
    const { rerender } = render(<OrchestrationGateBar gates={directGates} onApprove={onApprove} busyStepId='notify' />);
    expect(el('approve')).toBeDisabled();
    rerender(<OrchestrationGateBar gates={directGates} onApprove={onApprove} disabled />);
    expect(el('approve')).toBeDisabled();
    fireEvent.click(el('approve'));
    expect(onApprove).not.toHaveBeenCalled();
    rerender(<OrchestrationGateBar gates={directGates} onApprove={onApprove} />);
    expect(el('approve')).not.toBeDisabled();
  });

  it('prefers directly supplied gates over the state snapshot', () => {
    render(<OrchestrationGateBar gates={[directGates[1]]} state={makeState()} onApprove={vi.fn()} />);
    expect(bar()).toHaveAttribute('data-step-id', 'notify');
  });
});
