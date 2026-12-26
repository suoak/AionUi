/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  decide: vi.fn(),
  listForTask: vi.fn(),
  taskList: vi.fn(),
}));

vi.mock('@/common', () => ({
  ipcBridge: {
    remoteApproval: {
      decide: { invoke: mocks.decide },
      listForTask: { invoke: mocks.listForTask },
      changed: { on: vi.fn(() => () => {}) },
    },
    taskSession: {
      list: { invoke: mocks.taskList },
    },
  },
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts?.reason
        ? `${key}:${String(opts.reason)}`
        : opts?.minutes !== undefined
          ? `${key}[${String(opts.minutes)}]`
          : key,
    i18n: { language: 'en-US' },
  }),
}));

import type { TaskBoardItem } from '@/common/types/agent/taskSession';
import type { ReleaseLockSummary } from '@/common/types/releaseLock';
import type { ApprovalRequest } from '@/common/types/remoteApproval';
import ConversationReleaseLockBar from '@/renderer/components/release-lock/ConversationReleaseLockBar';
import ReleaseLockApprovalCard from '@/renderer/components/release-lock/ReleaseLockApprovalCard';
import ReleaseLockCapabilityBadge from '@/renderer/components/release-lock/ReleaseLockCapabilityBadge';
import {
  matchEventForApproval,
  pendingReleaseRequests,
  resolveCapabilityView,
} from '@/renderer/components/release-lock/releaseLockModel';
import { mergeNeedsYou, NEEDS_YOU_REASON_LABEL } from '@/renderer/hooks/system/needsYou/needsYouModel';
import { NEEDS_YOU_REASON_I18N, needsYouReasonForItem } from '@/renderer/pages/tasks/laneModel';
import RemoteApprovalCard from '@/renderer/pages/tasks/RemoteApprovalCard';
import TaskBoardCard from '@/renderer/pages/tasks/TaskBoardCard';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const makeReleaseRequest = (over: Partial<ApprovalRequest> = {}): ApprovalRequest => ({
  id: 'rl-req-1',
  task_session_id: 'task-1',
  kind: 'release',
  status: 'pending',
  digest: 'abcdef1234567890abcdef1234567890',
  subject_digest: 'abcdef1234567890abcdef1234567890',
  requested_at: 1000,
  expires_at: 1000 + 5 * 60_000,
  ...over,
});

const makeSummary = (over: Partial<ReleaseLockSummary> = {}): ReleaseLockSummary => ({
  enabled: true,
  capability: {
    backend: 'claude',
    support: 'supported',
    note: 'Claude ACP exposes shell command payloads before execution.',
  },
  pending_count: 1,
  recent_events: [
    {
      id: 'rle-1',
      conversation_id: 'conv-1',
      task_session_id: 'task-1',
      backend: 'claude',
      action_kind: 'push',
      command_digest: 'abcdef1234567890abcdef1234567890',
      matched_rule: 'git.push',
      decision: 'blocked',
      approval_request_id: 'rl-req-1',
      created_at: 1000,
    },
  ],
  ...over,
});

const makeBoardItem = (over: Partial<TaskBoardItem> = {}): TaskBoardItem => ({
  id: 'task-1',
  title: 'Ship release',
  project_id: null,
  conversation_id: 'conv-1',
  mode: 'agent',
  status: 'waiting_approval',
  board_status: 'in_progress',
  assignee: null,
  priority: 0,
  labels: [],
  board_rank: null,
  external_ref: null,
  created_at: 1000,
  updated_at: 2000,
  lane: 'needs_you',
  needs_you_reason: 'release_lock',
  ...over,
});

describe('ReleaseLockApprovalCard', () => {
  it('renders matched rule, action category, short digest, and submits approve with subject_digest', async () => {
    const req = makeReleaseRequest();
    const summary = makeSummary();
    const decided = makeReleaseRequest({ status: 'approved', decided_by: 'desktop' });
    mocks.decide.mockResolvedValue(decided);
    const onDecided = vi.fn();

    render(<ReleaseLockApprovalCard request={req} summary={summary} now={() => 1000} onDecided={onDecided} />);

    expect(screen.getByTestId('release-lock-action-kind').textContent).toBe(
      'conversation.taskBoard.releaseLock.actions.push'
    );
    expect(screen.getByTestId('release-lock-rule').textContent).toContain('git.push');
    expect(screen.getByTestId('release-lock-digest').textContent).toContain('abcdef123456');
    expect(screen.getByTestId('release-lock-expiry').textContent).toBe(
      'conversation.taskBoard.releaseLock.expiresIn[5]'
    );

    fireEvent.click(screen.getByTestId('release-lock-approve'));

    await waitFor(() =>
      expect(mocks.decide).toHaveBeenCalledWith({
        id: 'rl-req-1',
        decision: 'approve',
        digest: 'abcdef1234567890abcdef1234567890',
      })
    );
    expect(onDecided).toHaveBeenCalledWith(decided);
  });

  it('submits reject and shows inline error if Core refuses decision', async () => {
    const req = makeReleaseRequest();
    mocks.decide.mockRejectedValue(new Error('digest mismatch'));

    render(<ReleaseLockApprovalCard request={req} now={() => 1000} />);
    fireEvent.click(screen.getByTestId('release-lock-reject'));

    await waitFor(() =>
      expect(screen.getByTestId('release-lock-error').textContent).toBe(
        'conversation.taskBoard.releaseLock.decideFailed:digest mismatch'
      )
    );
    expect(mocks.decide).toHaveBeenCalledWith({
      id: 'rl-req-1',
      decision: 'reject',
      digest: 'abcdef1234567890abcdef1234567890',
    });
  });

  it('hides decision buttons when expired or already decided', () => {
    const req = makeReleaseRequest({ expires_at: 500 });
    render(<ReleaseLockApprovalCard request={req} now={() => 1000} />);
    expect(screen.getByTestId('release-lock-approval-card').getAttribute('data-status')).toBe('expired');
    expect(screen.queryByTestId('release-lock-approve')).toBeNull();
    expect(screen.queryByTestId('release-lock-reject')).toBeNull();
  });

  it('RemoteApprovalCard delegates kind=release to ReleaseLockApprovalCard', () => {
    const req = makeReleaseRequest();
    const summary = makeSummary();
    render(<RemoteApprovalCard requests={[req]} releaseLock={summary} now={() => 1000} />);
    expect(screen.getByTestId('task-remote-approval').getAttribute('data-kind')).toBe('release');
    expect(screen.getByTestId('release-lock-approval-card')).toBeTruthy();
  });
});

describe('Task Board release_lock reason badge', () => {
  it('maps release_lock in laneModel, needsYouModel, and TaskBoardCard', () => {
    const item = makeBoardItem();
    expect(needsYouReasonForItem(item)).toBe('release_lock');
    expect(NEEDS_YOU_REASON_I18N.release_lock).toBe('conversation.taskBoard.needsYou.release_lock');
    expect(NEEDS_YOU_REASON_LABEL.release_lock).toBe('conversation.taskBoard.needsYou.release_lock');

    const entries = mergeNeedsYou({ boardItems: [item], inboxItems: [], waitingConversationIds: [] });
    expect(entries).toHaveLength(1);
    expect(entries[0]?.reason).toBe('release_lock');

    render(<TaskBoardCard task={item} />);
    expect(screen.getByTestId('task-board-card-needs-you').textContent).toBe(
      'conversation.taskBoard.needsYou.release_lock'
    );
  });
});

describe('ReleaseLockCapabilityBadge & older Core fallback', () => {
  it('renders honest supported, mode_dependent, unsupported, and disabled states', () => {
    const supported = makeSummary();
    const { rerender } = render(<ReleaseLockCapabilityBadge summary={supported} variant='detail' />);
    expect(screen.getByTestId('release-lock-capability').getAttribute('data-support')).toBe('supported');
    expect(screen.getByTestId('release-lock-capability-status').textContent).toBe(
      'conversation.taskBoard.releaseLock.capability.supported'
    );

    const modeDep = makeSummary({
      capability: { backend: 'codex', support: 'mode_dependent', note: 'Bypass mode skips hooks.' },
    });
    rerender(<ReleaseLockCapabilityBadge summary={modeDep} variant='detail' />);
    expect(screen.getByTestId('release-lock-capability').getAttribute('data-support')).toBe('mode_dependent');
    expect(screen.getByTestId('release-lock-capability-note').textContent).toBe('Bypass mode skips hooks.');

    const unsupported = makeSummary({
      capability: { backend: 'opaque-cli', support: 'unsupported', note: 'No pre-execution command text.' },
    });
    rerender(<ReleaseLockCapabilityBadge summary={unsupported} variant='detail' />);
    expect(screen.getByTestId('release-lock-capability').getAttribute('data-support')).toBe('unsupported');
    expect(screen.getByTestId('release-lock-capability-status').textContent).toBe(
      'conversation.taskBoard.releaseLock.capability.unsupported'
    );
    expect(screen.getByTestId('release-lock-capability-note').textContent).toBe('No pre-execution command text.');

    const disabled = makeSummary({ enabled: false });
    rerender(<ReleaseLockCapabilityBadge summary={disabled} variant='detail' />);
    expect(screen.getByTestId('release-lock-capability').getAttribute('data-enabled')).toBe('false');
    expect(screen.getByTestId('release-lock-capability-status').textContent).toBe(
      'conversation.taskBoard.releaseLock.capability.disabled'
    );
  });

  it('degrades silently when connected to older Core payloads without release_lock', () => {
    expect(resolveCapabilityView(undefined)).toBeNull();
    expect(resolveCapabilityView(null)).toBeNull();
    const { container } = render(<ReleaseLockCapabilityBadge summary={undefined} />);
    expect(container.innerHTML).toBe('');

    mocks.taskList.mockResolvedValue([]);
    const bar = render(<ConversationReleaseLockBar conversationId='conv-old' releaseLock={undefined} />);
    expect(bar.container.innerHTML).toBe('');
  });

  it('shows honest inline notice in ConversationReleaseLockBar when backend is unsupported', () => {
    mocks.taskList.mockResolvedValue([]);
    const unsupported = makeSummary({
      capability: { backend: 'opaque-cli', support: 'unsupported', note: 'Backend hides shell commands.' },
      pending_count: 0,
      recent_events: [],
    });
    render(<ConversationReleaseLockBar conversationId='conv-unsup' releaseLock={unsupported} />);
    expect(screen.getByTestId('conversation-release-lock-bar')).toBeTruthy();
    expect(screen.getByTestId('release-lock-capability-status').textContent).toBe(
      'conversation.taskBoard.releaseLock.capability.unsupported'
    );
  });

  it('matches events by approval_request_id or command_digest and filters pending release requests', () => {
    const req = makeReleaseRequest({ id: 'rl-2', subject_digest: 'deadbeef' });
    const summary = makeSummary({
      recent_events: [
        {
          id: 'rle-2',
          conversation_id: 'conv-1',
          backend: 'claude',
          action_kind: 'publish',
          command_digest: 'deadbeef',
          matched_rule: 'npm.publish',
          decision: 'blocked',
          created_at: 2000,
        },
      ],
    });
    expect(matchEventForApproval(req, summary.recent_events)?.action_kind).toBe('publish');
    expect(
      pendingReleaseRequests([
        makeReleaseRequest({ id: 'a', status: 'approved' }),
        makeReleaseRequest({ id: 'b', kind: 'plan', status: 'pending' }),
        makeReleaseRequest({ id: 'c', status: 'pending', requested_at: 500 }),
        makeReleaseRequest({ id: 'd', status: 'pending', requested_at: 900 }),
      ]).map((r) => r.id)
    ).toEqual(['d', 'c']);
  });
});
