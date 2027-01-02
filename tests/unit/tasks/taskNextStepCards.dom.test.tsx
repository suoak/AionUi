/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TaskNextStepCards from '@/renderer/pages/tasks/TaskNextStepCards';
import {
  buildTaskNextStepSignals,
  deriveTaskNextSteps,
  MAX_TASK_NEXT_STEP_CARDS,
  type TaskNextStepCardItem,
  type TaskNextStepSignals,
} from '@/renderer/pages/tasks/taskNextSteps.types';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) => (options ? `${key} ${JSON.stringify(options)}` : key),
    i18n: { language: 'en-US' },
  }),
}));

const base = (overrides: Partial<TaskNextStepSignals> = {}): TaskNextStepSignals => ({
  status: 'running',
  waitingDecisionGateCount: 0,
  hasWorktree: true,
  canCreateWorktree: false,
  changedFileCount: 0,
  hasReplyDraft: true,
  deliveryReady: false,
  hasFailedStep: false,
  canReplan: false,
  ...overrides,
});

const kinds = (signals: TaskNextStepSignals) => deriveTaskNextSteps(signals).map((item) => item.kind);

afterEach(() => cleanup());

describe('deriveTaskNextSteps', () => {
  it('returns no suggestions when nothing applies', () => {
    expect(deriveTaskNextSteps(base())).toEqual([]);
    expect(deriveTaskNextSteps(base({ status: 'completed', hasReplyDraft: true }))).toEqual([]);
  });

  it('suggests reviewing decision gates first, as high priority, with the gate count', () => {
    const items = deriveTaskNextSteps(base({ waitingDecisionGateCount: 2, changedFileCount: 3 }));
    expect(items[0]).toMatchObject({
      id: 'next-step:review_decision_gate',
      kind: 'review_decision_gate',
      priority: 'high',
      count: 2,
    });
  });

  it('suggests replanning only when a step failed and replanning is allowed', () => {
    expect(kinds(base({ hasFailedStep: true, canReplan: true }))).toEqual(['replan_after_failure']);
    expect(kinds(base({ hasFailedStep: true, canReplan: false }))).toEqual([]);
    expect(kinds(base({ hasFailedStep: false, canReplan: true }))).toEqual([]);
  });

  it('marks verification high when it failed and normal when changed files were never verified', () => {
    expect(deriveTaskNextSteps(base({ verificationStatus: 'failed' }))).toEqual([
      { id: 'next-step:run_verification', kind: 'run_verification', priority: 'high' },
    ]);
    expect(
      deriveTaskNextSteps(base({ changedFileCount: 2, verificationStatus: 'none' })).map((i) => i.priority)
    ).toEqual(['normal', 'normal']);
    // Unknown verification state never produces a verification suggestion.
    expect(kinds(base({ changedFileCount: 2 }))).toEqual(['inspect_changed_files']);
    expect(kinds(base({ changedFileCount: 2, verificationStatus: 'passed' }))).toEqual(['inspect_changed_files']);
    // Nothing changed and nothing failed: no verification suggestion.
    expect(kinds(base({ verificationStatus: 'none' }))).toEqual([]);
  });

  it('suggests a worktree only when none exists and the task may create one', () => {
    expect(kinds(base({ hasWorktree: false, canCreateWorktree: true }))).toEqual(['create_worktree']);
    expect(kinds(base({ hasWorktree: true, canCreateWorktree: true }))).toEqual([]);
    expect(kinds(base({ hasWorktree: false, canCreateWorktree: false }))).toEqual([]);
  });

  it('suggests a reply draft only when none exists and the task is delivered or completed', () => {
    expect(kinds(base({ hasReplyDraft: false, status: 'completed' }))).toEqual(['prepare_reply_draft']);
    expect(kinds(base({ hasReplyDraft: false, deliveryReady: true }))).toEqual([
      'prepare_reply_draft',
      'review_delivery',
    ]);
    expect(kinds(base({ hasReplyDraft: false, status: 'running' }))).toEqual([]);
    expect(kinds(base({ hasReplyDraft: true, status: 'completed' }))).toEqual([]);
  });

  it('orders by priority and caps the list at four cards', () => {
    const all = base({
      status: 'completed',
      waitingDecisionGateCount: 1,
      hasFailedStep: true,
      canReplan: true,
      changedFileCount: 4,
      verificationStatus: 'failed',
      hasWorktree: false,
      canCreateWorktree: true,
      hasReplyDraft: false,
      deliveryReady: true,
    });
    const items = deriveTaskNextSteps(all);
    expect(items).toHaveLength(MAX_TASK_NEXT_STEP_CARDS);
    expect(items.map((i) => i.kind)).toEqual([
      'review_decision_gate',
      'replan_after_failure',
      'run_verification',
      'inspect_changed_files',
    ]);
    expect(items.map((i) => i.priority)).toEqual(['high', 'high', 'high', 'normal']);
  });

  it('is deterministic and ignores invalid counts', () => {
    const s = base({ waitingDecisionGateCount: Number.NaN, changedFileCount: -3 });
    expect(deriveTaskNextSteps(s)).toEqual([]);
    const t = base({ changedFileCount: 2, hasWorktree: false, canCreateWorktree: true });
    expect(deriveTaskNextSteps(t)).toEqual(deriveTaskNextSteps(t));
  });
});

describe('buildTaskNextStepSignals', () => {
  it('treats missing data as unknown and suggests nothing', () => {
    const signals = buildTaskNextStepSignals({});
    expect(deriveTaskNextSteps(signals)).toEqual([]);
  });

  it('reads gates, failures and replan budget from a persisted orchestration run', () => {
    const signals = buildTaskNextStepSignals({
      task: { status: 'running' },
      orchestrationRun: {
        status: 'waiting_decision_gate',
        replan_count: 0,
        max_replans: 2,
        steps: { a: { status: 'waiting_decision_gate' }, b: { status: 'failed' } },
      },
      capabilities: { replan: true },
    });
    expect(signals.waitingDecisionGateCount).toBe(1);
    expect(signals.hasFailedStep).toBe(true);
    expect(signals.canReplan).toBe(true);
    expect(kinds(signals)).toEqual(['review_decision_gate', 'replan_after_failure']);

    const exhausted = buildTaskNextStepSignals({
      task: { status: 'failed' },
      orchestrationRun: { status: 'failed', replan_count: 2, max_replans: 2, steps: {} },
      capabilities: { replan: true },
    });
    expect(exhausted.canReplan).toBe(false);
  });

  it('reads changed files, verification, drafts and delivery from persisted results', () => {
    const signals = buildTaskNextStepSignals({
      task: { status: 'completed', board_status: 'in_review' },
      results: {
        changed_files: [{ path: 'a.ts' }, { path: 'b.ts' }],
        drafts: [],
        verification: { status: 'pending' },
        delivery: { pull_request: { url: 'https://example.com/pr/1' } },
      },
      replyDrafts: [],
    });
    expect(signals.changedFileCount).toBe(2);
    expect(signals.verificationStatus).toBe('none');
    expect(signals.deliveryReady).toBe(true);
    expect(kinds(signals)).toEqual([
      'run_verification',
      'inspect_changed_files',
      'prepare_reply_draft',
      'review_delivery',
    ]);
  });

  it('does not offer a reply draft when the draft list was not loaded', () => {
    const signals = buildTaskNextStepSignals({ task: { status: 'completed' } });
    expect(kinds(signals)).toEqual([]);
  });

  it('offers a worktree only when the list is loaded, empty, allowed and the host supports it', () => {
    const ok = buildTaskNextStepSignals({
      task: { status: 'running', worktree_mode: 'on_demand' },
      worktrees: [],
      capabilities: { createWorktree: true },
    });
    expect(kinds(ok)).toEqual(['create_worktree']);
    expect(
      kinds(buildTaskNextStepSignals({ task: { status: 'running' }, capabilities: { createWorktree: true } }))
    ).toEqual([]);
    expect(
      kinds(
        buildTaskNextStepSignals({
          task: { status: 'running', worktree_mode: 'none' },
          worktrees: [],
          capabilities: { createWorktree: true },
        })
      )
    ).toEqual([]);
    expect(
      kinds(
        buildTaskNextStepSignals({
          task: { status: 'running' },
          worktrees: [{ status: 'ready' }],
          capabilities: { createWorktree: true },
        })
      )
    ).toEqual([]);
    expect(
      kinds(buildTaskNextStepSignals({ task: { status: 'running', board_status: 'done' }, worktrees: [] }))
    ).toEqual([]);
  });
});

describe('TaskNextStepCards', () => {
  it('renders nothing when no suggestion applies', () => {
    const { container } = render(<TaskNextStepCards signals={base()} onAction={vi.fn()} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders nothing without signals or items, and nothing without an action handler', () => {
    const a = render(<TaskNextStepCards onAction={vi.fn()} />);
    expect(a.container.firstChild).toBeNull();
    cleanup();
    const b = render(<TaskNextStepCards signals={base({ waitingDecisionGateCount: 1 })} />);
    expect(b.container.firstChild).toBeNull();
  });

  it('renders derived cards in priority order with translated titles and counts', () => {
    render(
      <TaskNextStepCards
        signals={base({ waitingDecisionGateCount: 2, changedFileCount: 3, verificationStatus: 'failed' })}
        onAction={vi.fn()}
      />
    );
    const grid = screen.getByTestId('task-next-steps-grid');
    const order = Array.from(grid.querySelectorAll('li')).map((li) => li.getAttribute('data-testid'));
    expect(order).toEqual([
      'task-next-step-review_decision_gate',
      'task-next-step-run_verification',
      'task-next-step-inspect_changed_files',
    ]);
    expect(screen.getByTestId('task-next-step-review_decision_gate')).toHaveAttribute('data-priority', 'high');
    expect(screen.getByTestId('task-next-step-description-review_decision_gate')).toHaveTextContent(
      'conversation.nextSteps.reviewDecisionGate.description {"count":2}'
    );
    expect(screen.getByTestId('task-next-step-description-run_verification')).toHaveTextContent(
      'conversation.nextSteps.runVerification.failedDescription'
    );
    expect(screen.getByTestId('task-next-step-action-run_verification')).toHaveTextContent(
      'conversation.nextSteps.runVerification.retryAction'
    );
    expect(screen.getByTestId('task-next-step-inspect_changed_files')).toHaveAttribute('data-priority', 'normal');
    expect(screen.getByTestId('task-next-step-priority-review_decision_gate')).toBeInTheDocument();
    expect(screen.queryByTestId('task-next-step-priority-inspect_changed_files')).toBeNull();
  });

  it('shows at most four cards', () => {
    render(
      <TaskNextStepCards
        signals={base({
          status: 'completed',
          waitingDecisionGateCount: 1,
          hasFailedStep: true,
          canReplan: true,
          changedFileCount: 4,
          verificationStatus: 'none',
          hasWorktree: false,
          canCreateWorktree: true,
          hasReplyDraft: false,
          deliveryReady: true,
        })}
        onAction={vi.fn()}
      />
    );
    expect(screen.getByTestId('task-next-steps-grid').querySelectorAll('li')).toHaveLength(4);
  });

  it('calls onAction with the exact card item for every kind', () => {
    const onAction = vi.fn();
    const items: TaskNextStepCardItem[] = [
      { id: 'next-step:review_decision_gate', kind: 'review_decision_gate', priority: 'high', count: 1 },
      { id: 'next-step:replan_after_failure', kind: 'replan_after_failure', priority: 'high' },
      { id: 'next-step:run_verification', kind: 'run_verification', priority: 'normal' },
      { id: 'next-step:inspect_changed_files', kind: 'inspect_changed_files', priority: 'normal', count: 2 },
    ];
    render(<TaskNextStepCards items={items} onAction={onAction} />);
    for (const item of items) fireEvent.click(screen.getByTestId(`task-next-step-action-${item.kind}`));
    expect(onAction).toHaveBeenCalledTimes(4);
    items.forEach((item, index) => expect(onAction.mock.calls[index][0]).toBe(item));

    cleanup();
    const rest: TaskNextStepCardItem[] = [
      { id: 'next-step:create_worktree', kind: 'create_worktree', priority: 'normal', targetId: 'wt-1' },
      { id: 'next-step:prepare_reply_draft', kind: 'prepare_reply_draft', priority: 'normal' },
      { id: 'next-step:review_delivery', kind: 'review_delivery', priority: 'normal' },
    ];
    const onAction2 = vi.fn();
    render(<TaskNextStepCards items={rest} onAction={onAction2} />);
    for (const item of rest) fireEvent.click(screen.getByTestId(`task-next-step-action-${item.kind}`));
    rest.forEach((item, index) => expect(onAction2.mock.calls[index][0]).toBe(item));
  });

  it('locks every button while one action is busy and marks the busy card', () => {
    const onAction = vi.fn();
    render(
      <TaskNextStepCards
        signals={base({ waitingDecisionGateCount: 1, changedFileCount: 1 })}
        onAction={onAction}
        busyActionId='next-step:review_decision_gate'
      />
    );
    const gate = screen.getByTestId('task-next-step-action-review_decision_gate');
    const files = screen.getByTestId('task-next-step-action-inspect_changed_files');
    expect(gate).toBeDisabled();
    expect(files).toBeDisabled();
    expect(screen.getByTestId('task-next-step-review_decision_gate')).toHaveAttribute('data-busy', 'true');
    expect(screen.getByTestId('task-next-step-inspect_changed_files')).toHaveAttribute('data-busy', 'false');
    fireEvent.click(gate);
    fireEvent.click(files);
    expect(onAction).not.toHaveBeenCalled();
  });

  it('locks every button when disabled', () => {
    const onAction = vi.fn();
    render(<TaskNextStepCards signals={base({ changedFileCount: 1 })} onAction={onAction} disabled />);
    const button = screen.getByTestId('task-next-step-action-inspect_changed_files');
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onAction).not.toHaveBeenCalled();
  });

  it('hides cards whose action the host cannot perform', () => {
    render(
      <TaskNextStepCards
        signals={base({ changedFileCount: 2, hasWorktree: false, canCreateWorktree: true })}
        onAction={vi.fn()}
        availableActions={['inspect_changed_files']}
      />
    );
    expect(screen.getByTestId('task-next-step-inspect_changed_files')).toBeInTheDocument();
    expect(screen.queryByTestId('task-next-step-create_worktree')).toBeNull();
    cleanup();
    const none = render(
      <TaskNextStepCards signals={base({ changedFileCount: 2 })} onAction={vi.fn()} availableActions={[]} />
    );
    expect(none.container.firstChild).toBeNull();
  });

  it('drops unknown or duplicate pre-derived items and uses caller labels verbatim', () => {
    const items = [
      { id: 'x', kind: 'inspect_changed_files', priority: 'normal', label: 'Custom title', description: 'Custom text' },
      { id: 'y', kind: 'inspect_changed_files', priority: 'normal' },
      { id: 'z', kind: 'not_a_kind', priority: 'normal' },
    ] as unknown as TaskNextStepCardItem[];
    render(<TaskNextStepCards items={items} onAction={vi.fn()} />);
    expect(screen.getByTestId('task-next-steps-grid').querySelectorAll('li')).toHaveLength(1);
    expect(screen.getByTestId('task-next-step-title-inspect_changed_files')).toHaveTextContent('Custom title');
    expect(screen.getByTestId('task-next-step-description-inspect_changed_files')).toHaveTextContent('Custom text');
  });

  it('uses a container-based grid: one column when narrow, two columns from 560px', () => {
    const css = fs.readFileSync(
      path.resolve(__dirname, '../../../packages/desktop/src/renderer/pages/tasks/TaskNextStepCards.module.css'),
      'utf8'
    );
    expect(css).toMatch(/container-type:\s*inline-size/);
    expect(css).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)/);
    expect(css).toMatch(/@container\s*\(min-width:\s*560px\)[\s\S]*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
    render(<TaskNextStepCards signals={base({ changedFileCount: 1 })} onAction={vi.fn()} />);
    expect(screen.getByTestId('task-next-steps').className).toMatch(/min-w-0/);
  });
});
