/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IMessageText } from '@/common/chat/chatLib';
import type { TaskComment } from '@/common/types/agent/taskSession';
import MessageText from '@/renderer/pages/conversation/Messages/components/MessageText';
import TaskBoardTimeline from '@/renderer/pages/tasks/TaskBoardTimeline';
import TeamLeaderHealthPill from '@/renderer/pages/team/resilience/TeamLeaderHealthPill';
import {
  latestLeaderResilienceNotice,
  parseLeaderResilienceNotice,
  parseMemberDeliveryFailure,
} from '@/renderer/pages/team/resilience/teamResilienceSignals';

// Verbatim Core output (AionCore crates/aionui-team/src/leader_resilience.rs, session.rs).
const TRUNCATION =
  '[Leader Truncation Warning] Planner reached the output token limit (max_tokens) before producing an actionable reply or tool call. This is an output-length cap rather than a context-window overflow; the leader slot remains healthy and ready. Next step: break the request into smaller steps, ask Planner to delegate or summarize concisely, or send a follow-up message.';
const CONTINUATION =
  '[Host-Side Continuation] Planner (aionrs) hit a context limit on a non-compactable backend and rolled over to a fresh session. Durable team state was preserved outside the transcript (3 active task(s), 4 team member(s)) and handed off cleanly.';
const CONTINUATION_FAILED =
  '[Host-Side Continuation Failed] Planner (antigravity) hit a context limit and could not recover automatically (cooldown active). Host-side continuation failed closed to prevent a retry loop. Review the task board and send a shorter follow-up or reset the session.';
const DELIVERY_RETRY =
  '成员投递失败：\n成员：Worker（worker-1）\n原因：回合执行失败\n消息：2 条（第 1/3 次投递）\n结果：消息保留未读，将自动重试';
const DELIVERY_EXHAUSTED =
  '成员投递失败：\n成员：worker-1\n原因：回合启动失败\n消息：1 条（第 3/3 次投递）\n结果：已达重试上限，消息已丢弃，该成员已暂停，需 Leader 或用户介入';
const DELIVERY_NO_ROWS = '成员投递失败：\n成员：Worker（worker-1）\n原因：turn_timeout\n结果：消息保留未读，将自动重试';
const LEADER_EVAL = '本轮评估：\n成员：Worker 完成';
// Verbatim Core #338 output (AionCore crates/aionui-team/src/leader_resilience.rs @ cd3fc34e).
const PROACTIVE_COMPACT =
  '[Leader Context Compacted] Planner (claude) proactively compacted context before wake (~82% usage) to prevent overflow.';
const OVERFLOW_COMPACT_REPLAY =
  '[Leader Context Compacted] Planner (codex) hit a context limit, compacted the conversation, and replayed the wake turn.';
const MAILBOX_DEFERRED =
  '[Leader Mailbox Deferred] Planner received 10 message(s) this turn and deferred 5 older/excess message(s) to the next wake.';

const mocks = vi.hoisted(() => ({
  comments: [] as unknown[],
  messages: [] as unknown[],
}));

vi.mock('@/common', () => ({
  ipcBridge: {
    fs: {
      getFileMetadata: { invoke: vi.fn() },
      getImageBase64: { invoke: vi.fn() },
      readFile: { invoke: vi.fn() },
      getContentMetadata: { invoke: vi.fn() },
      readContent: { invoke: vi.fn() },
    },
    conversation: {
      fork: { invoke: vi.fn() },
      ensureRuntime: { invoke: vi.fn() },
      turnCompleted: { on: () => () => undefined },
    },
    database: {
      getConversationMessages: {
        invoke: () =>
          Promise.resolve({
            items: mocks.messages,
            oldest_cursor: null,
            newest_cursor: null,
            has_more_before: false,
            has_more_after: false,
          }),
      },
    },
    taskSession: {
      board: {
        comments: {
          list: { invoke: () => Promise.resolve(mocks.comments) },
          create: { invoke: vi.fn() },
          edit: { invoke: vi.fn() },
          created: { on: () => () => undefined },
          updated: { on: () => () => undefined },
        },
      },
      run: {
        list: { invoke: () => Promise.resolve([]) },
        replay: { invoke: () => Promise.resolve({ events: [] }) },
      },
    },
    taskTrace: { appended: { on: () => () => undefined } },
  },
}));

vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }));

vi.mock('@/renderer/pages/conversation/Preview/context/PreviewContext', () => ({
  usePreviewContext: () => ({ openPreview: vi.fn() }),
  useOptionalPreviewContext: () => null,
}));

vi.mock('@/renderer/components/Markdown', () => ({
  __esModule: true,
  default: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) => (options ? key + ':' + JSON.stringify(options) : key),
    i18n: { language: 'en-US' },
  }),
}));

const teamSystemMessage = (content: string, senderName = 'team_system'): IMessageText => ({
  id: 'm1',
  msg_id: 'm1',
  conversation_id: 'lead-conv',
  type: 'text',
  position: 'left',
  createdAt: Date.now(),
  content: { content, teammateMessage: true, senderName },
});

const comment = (id: string, body: string, overrides: Partial<TaskComment> = {}): TaskComment => ({
  id,
  task_session_id: 'task-1',
  author_kind: 'agent',
  author_id: 'worker-1',
  kind: 'comment',
  body,
  created_at: 1_700_000_000_000,
  edited_at: null,
  ...overrides,
});

describe('parseLeaderResilienceNotice (Core #336 wording)', () => {
  it('parses the truncation warning', () => {
    expect(parseLeaderResilienceNotice(TRUNCATION)).toMatchObject({ kind: 'truncation', leaderName: 'Planner' });
  });
  it('parses the host-side continuation handoff with task and member counts', () => {
    expect(parseLeaderResilienceNotice(CONTINUATION)).toMatchObject({
      kind: 'continuation',
      leaderName: 'Planner',
      backend: 'aionrs',
      activeTaskCount: 3,
      memberCount: 4,
    });
  });
  it('parses the continuation failure and its reason', () => {
    expect(parseLeaderResilienceNotice(CONTINUATION_FAILED)).toMatchObject({
      kind: 'continuationFailed',
      backend: 'antigravity',
      reason: 'cooldown active',
    });
  });
  it('ignores ordinary text and lookalike prefixes', () => {
    expect(parseLeaderResilienceNotice('Hello [Leader Truncation Warning] team')).toBeNull();
    expect(parseLeaderResilienceNotice('[Leader Truncation Warning] something else')).toBeNull();
    expect(parseLeaderResilienceNotice('[Host-Side Continuation] nope')).toBeNull();
    expect(parseLeaderResilienceNotice(undefined)).toBeNull();
  });
});

describe('parseMemberDeliveryFailure (Core #330 wording)', () => {
  it('parses a retrying failure', () => {
    expect(parseMemberDeliveryFailure(DELIVERY_RETRY)).toMatchObject({
      member: 'Worker（worker-1）',
      reason: 'turnFailed',
      messageCount: 2,
      attempt: 1,
      maxAttempts: 3,
      exhausted: false,
    });
  });
  it('parses an exhausted failure with a bare slot id', () => {
    expect(parseMemberDeliveryFailure(DELIVERY_EXHAUSTED)).toMatchObject({
      member: 'worker-1',
      reason: 'turnStartFailed',
      attempt: 3,
      exhausted: true,
    });
  });
  it('keeps unknown classifications and omits the attempt when Core omits the message line', () => {
    expect(parseMemberDeliveryFailure(DELIVERY_NO_ROWS)).toMatchObject({
      reason: 'other',
      rawReason: 'turn_timeout',
      messageCount: null,
    });
  });
  it('does not match leader evaluations or plain comments', () => {
    expect(parseMemberDeliveryFailure(LEADER_EVAL)).toBeNull();
    expect(parseMemberDeliveryFailure('成员投递失败：')).toBeNull();
    expect(parseMemberDeliveryFailure('Looks good')).toBeNull();
  });
});

describe('latestLeaderResilienceNotice', () => {
  it('returns the newest team system notice from raw persisted rows', () => {
    const rows = [
      {
        type: 'text',
        created_at: 1,
        content: { content: TRUNCATION, teammate_message: true, sender_name: 'team_system' },
      },
      {
        type: 'text',
        created_at: 5,
        content: { content: CONTINUATION, teammate_message: true, sender_name: 'team_system' },
      },
      { type: 'text', created_at: 9, content: { content: TRUNCATION, teammate_message: true, sender_name: 'Worker' } },
    ];
    expect(latestLeaderResilienceNotice(rows)?.notice.kind).toBe('continuation');
  });
  it('returns null when no notice exists', () => {
    expect(latestLeaderResilienceNotice([{ type: 'text', content: { content: 'hi' } }])).toBeNull();
  });
});

describe('MessageText leader resilience cards', () => {
  it.each([
    [TRUNCATION, 'truncation', 'team.resilience.leader.truncation.title'],
    [CONTINUATION, 'continuation', 'team.resilience.leader.continuation.title'],
    [CONTINUATION_FAILED, 'continuationFailed', 'team.resilience.leader.continuationFailed.title'],
  ])('renders a status card instead of the raw notice (%#)', (text, kind, title) => {
    render(<MessageText message={teamSystemMessage(text)} />);
    const card = screen.getByTestId('leader-resilience-message-card');
    expect(card.getAttribute('data-kind')).toBe(kind);
    expect(card.textContent).toContain(title);
    expect(screen.queryByText(text)).toBeNull();
    fireEvent.click(screen.getByTestId('leader-resilience-message-card-toggle'));
    expect(screen.getByTestId('leader-resilience-message-card-details').textContent).toBe(text);
  });

  it('shows the handoff counts and failure reason', () => {
    const { unmount } = render(<MessageText message={teamSystemMessage(CONTINUATION)} />);
    expect(screen.getByTestId('leader-resilience-message-card-handoff').textContent).toContain('"tasks":3');
    unmount();
    render(<MessageText message={teamSystemMessage(CONTINUATION_FAILED)} />);
    expect(screen.getByTestId('leader-resilience-message-card-reason').textContent).toContain('cooldown active');
  });

  it('leaves ordinary team system messages and teammate messages unchanged', () => {
    const { unmount } = render(<MessageText message={teamSystemMessage('Team paused by user')} />);
    expect(screen.queryByTestId('leader-resilience-message-card')).toBeNull();
    expect(screen.getByTestId('message-text-content').textContent).toContain('Team paused by user');
    unmount();
    render(<MessageText message={teamSystemMessage(TRUNCATION, 'Worker')} />);
    expect(screen.queryByTestId('leader-resilience-message-card')).toBeNull();
  });

  it('still localizes the context reset notice', () => {
    render(
      <MessageText
        message={teamSystemMessage(
          JSON.stringify({ kind: 'context_reset', member_name: 'Writer', runtime_status: 'ready' })
        )}
      />
    );
    expect(screen.getByTestId('message-text-content').textContent).toContain('team.systemNotice.contextResetSuccess');
  });
});

describe('TaskBoardTimeline resilience entries', () => {
  beforeEach(() => {
    mocks.comments = [];
  });

  it('highlights teammate delivery failures and leader resilience notices, leaving other comments plain', async () => {
    mocks.comments = [
      comment('d1', DELIVERY_RETRY),
      comment('d2', DELIVERY_EXHAUSTED),
      comment('r1', TRUNCATION, { author_id: 'lead' }),
      comment('e1', LEADER_EVAL, { author_id: 'lead' }),
      comment('u1', DELIVERY_RETRY, { author_kind: 'user', author_id: 'user' }),
      comment('n1', 'Normal note'),
    ];
    render(<TaskBoardTimeline taskId='task-1' refreshKey={0} onOpenConversation={() => undefined} />);
    await screen.findByTestId('task-board-timeline-entry-n1');

    const retry = screen.getByTestId('member-delivery-failure-d1');
    expect(retry.getAttribute('data-exhausted')).toBe('false');
    expect(retry.textContent).toContain('team.resilience.delivery.titleRetry');
    expect(retry.textContent).toContain('Worker（worker-1）');
    expect(retry.textContent).toContain('team.resilience.delivery.reason.turnFailed');
    expect(screen.getByTestId('task-board-timeline-entry-d1').getAttribute('data-delivery-failure')).toBe('true');

    const exhausted = screen.getByTestId('member-delivery-failure-d2');
    expect(exhausted.getAttribute('data-exhausted')).toBe('true');
    expect(exhausted.textContent).toContain('team.resilience.delivery.titleExhausted');
    expect(screen.getByTestId('member-delivery-failure-d2-outcome').textContent).toContain('outcomeExhausted');

    expect(screen.getByTestId('leader-resilience-r1').getAttribute('data-kind')).toBe('truncation');
    expect(screen.getByTestId('task-board-timeline-entry-e1').getAttribute('data-leader-eval')).toBe('true');
    expect(screen.queryByTestId('member-delivery-failure-u1')).toBeNull();
    expect(screen.getByTestId('task-board-timeline-entry-u1').textContent).toContain('成员投递失败：');
    expect(screen.getByTestId('task-board-timeline-entry-n1').textContent).toContain('Normal note');
  });
});

describe('TeamLeaderHealthPill', () => {
  beforeEach(() => {
    mocks.messages = [];
  });

  it('renders nothing when Core wrote no leader resilience notice', async () => {
    mocks.messages = [{ type: 'text', created_at: 1, content: { content: 'hello' } }];
    const { container } = render(<TeamLeaderHealthPill conversationId='lead-conv' />);
    await waitFor(() => expect(container.querySelector('[data-testid="team-leader-health-pill"]')).toBeNull());
  });

  it('shows the latest leader resilience notice from the leader conversation', async () => {
    mocks.messages = [
      {
        type: 'text',
        created_at: 1,
        content: { content: TRUNCATION, teammate_message: true, sender_name: 'team_system' },
      },
      {
        type: 'text',
        created_at: 2,
        content: { content: CONTINUATION_FAILED, teammate_message: true, sender_name: 'team_system' },
      },
    ];
    render(<TeamLeaderHealthPill conversationId='lead-conv' />);
    const pill = await screen.findByTestId('team-leader-health-pill');
    expect(pill.getAttribute('data-kind')).toBe('continuationFailed');
  });
});

describe('parseLeaderResilienceNotice (Core #338 wording)', () => {
  it('parses the proactive compaction notice with backend and usage percent', () => {
    expect(parseLeaderResilienceNotice(PROACTIVE_COMPACT)).toMatchObject({
      kind: 'proactiveCompact',
      leaderName: 'Planner',
      backend: 'claude',
      usagePercent: 82,
      deliveredCount: null,
      deferredCount: null,
      raw: PROACTIVE_COMPACT,
    });
  });

  it('parses the overflow compact-then-replay notice', () => {
    expect(parseLeaderResilienceNotice(OVERFLOW_COMPACT_REPLAY)).toMatchObject({
      kind: 'overflowCompactReplay',
      leaderName: 'Planner',
      backend: 'codex',
      usagePercent: null,
    });
  });

  it('parses the mailbox fan-in deferral notice with delivered and deferred counts', () => {
    expect(parseLeaderResilienceNotice(MAILBOX_DEFERRED)).toMatchObject({
      kind: 'mailboxDeferred',
      leaderName: 'Planner',
      backend: null,
      deliveredCount: 10,
      deferredCount: 5,
    });
  });

  it('keeps leader names that contain spaces or parentheses-free punctuation', () => {
    expect(
      parseLeaderResilienceNotice(
        '[Leader Mailbox Deferred] Lead Planner received 1 message(s) this turn and deferred 2 older/excess message(s) to the next wake.'
      )
    ).toMatchObject({ leaderName: 'Lead Planner', deliveredCount: 1, deferredCount: 2 });
  });

  it('ignores lookalike or altered #338 text so it renders unchanged', () => {
    expect(parseLeaderResilienceNotice('Note: ' + PROACTIVE_COMPACT)).toBeNull();
    expect(parseLeaderResilienceNotice('[Leader Context Compacted] something else')).toBeNull();
    expect(
      parseLeaderResilienceNotice(
        '[Leader Context Compacted] Planner (claude) proactively compacted context before wake (~high% usage) to prevent overflow.'
      )
    ).toBeNull();
    expect(parseLeaderResilienceNotice(OVERFLOW_COMPACT_REPLAY + ' Extra sentence.')).toBeNull();
    expect(parseLeaderResilienceNotice('[Leader Mailbox Deferred] Planner deferred messages.')).toBeNull();
    expect(
      parseLeaderResilienceNotice(
        '[Leader Mailbox Deferred] Planner received many message(s) this turn and deferred 5 older/excess message(s) to the next wake.'
      )
    ).toBeNull();
  });

  it('includes #338 notices when picking the latest leader notice', () => {
    const rows = [
      {
        type: 'text',
        created_at: 1,
        content: { content: TRUNCATION, teammate_message: true, sender_name: 'team_system' },
      },
      {
        type: 'text',
        created_at: 3,
        content: { content: MAILBOX_DEFERRED, teammate_message: true, sender_name: 'team_system' },
      },
    ];
    expect(latestLeaderResilienceNotice(rows)?.notice.kind).toBe('mailboxDeferred');
  });
});

describe('MessageText Core #338 leader notices', () => {
  it.each([
    [PROACTIVE_COMPACT, 'proactiveCompact', 'team.resilience.leader.proactiveCompact.title'],
    [OVERFLOW_COMPACT_REPLAY, 'overflowCompactReplay', 'team.resilience.leader.overflowCompactReplay.title'],
    [MAILBOX_DEFERRED, 'mailboxDeferred', 'team.resilience.leader.mailboxDeferred.title'],
  ])('renders a status card instead of the raw #338 notice (%#)', (text, kind, title) => {
    render(<MessageText message={teamSystemMessage(text)} />);
    const card = screen.getByTestId('leader-resilience-message-card');
    expect(card.getAttribute('data-kind')).toBe(kind);
    expect(card.textContent).toContain(title);
    expect(card.textContent).toContain('"leader":"Planner"');
    expect(screen.queryByText(text)).toBeNull();
    fireEvent.click(screen.getByTestId('leader-resilience-message-card-toggle'));
    expect(screen.getByTestId('leader-resilience-message-card-details').textContent).toBe(text);
  });

  it('shows the usage percent and mailbox counts reported by Core', () => {
    const { unmount } = render(<MessageText message={teamSystemMessage(PROACTIVE_COMPACT)} />);
    expect(screen.getByTestId('leader-resilience-message-card-usage').textContent).toContain('"percent":82');
    expect(screen.getByTestId('leader-resilience-message-card').textContent).toContain('claude');
    unmount();
    render(<MessageText message={teamSystemMessage(MAILBOX_DEFERRED)} />);
    const mailbox = screen.getByTestId('leader-resilience-message-card-mailbox');
    expect(mailbox.textContent).toContain('"count":10');
    expect(mailbox.textContent).toContain('"count":5');
  });

  it('leaves #338-like text from non team_system senders unchanged', () => {
    render(<MessageText message={teamSystemMessage(PROACTIVE_COMPACT, 'Worker')} />);
    expect(screen.queryByTestId('leader-resilience-message-card')).toBeNull();
    expect(screen.getByTestId('message-text-content').textContent).toContain(PROACTIVE_COMPACT);
  });
});

describe('TaskBoardTimeline Core #338 entries', () => {
  beforeEach(() => {
    mocks.comments = [];
  });

  it('renders #338 notices as leader resilience cards and leaves altered text plain', async () => {
    mocks.comments = [
      comment('c1', PROACTIVE_COMPACT, { author_id: 'lead' }),
      comment('c2', OVERFLOW_COMPACT_REPLAY, { author_id: 'lead' }),
      comment('c3', MAILBOX_DEFERRED, { author_id: 'lead' }),
      comment('c4', '[Leader Context Compacted] not a Core notice', { author_id: 'lead' }),
      comment('c5', MAILBOX_DEFERRED, { author_kind: 'user', author_id: 'user' }),
    ];
    render(<TaskBoardTimeline taskId='task-1' refreshKey={0} onOpenConversation={() => undefined} />);
    await screen.findByTestId('task-board-timeline-entry-c5');

    expect(screen.getByTestId('leader-resilience-c1').getAttribute('data-kind')).toBe('proactiveCompact');
    expect(screen.getByTestId('leader-resilience-c2').getAttribute('data-kind')).toBe('overflowCompactReplay');
    expect(screen.getByTestId('leader-resilience-c3').getAttribute('data-kind')).toBe('mailboxDeferred');
    expect(screen.queryByTestId('leader-resilience-c4')).toBeNull();
    expect(screen.getByTestId('task-board-timeline-entry-c4').textContent).toContain(
      '[Leader Context Compacted] not a Core notice'
    );
    expect(screen.queryByTestId('leader-resilience-c5')).toBeNull();
  });
});

describe('TeamLeaderHealthPill Core #338 notices', () => {
  beforeEach(() => {
    mocks.messages = [];
  });

  it.each([
    [PROACTIVE_COMPACT, 'proactiveCompact', 'team.resilience.leader.proactiveCompact.title'],
    [OVERFLOW_COMPACT_REPLAY, 'overflowCompactReplay', 'team.resilience.leader.overflowCompactReplay.title'],
    [MAILBOX_DEFERRED, 'mailboxDeferred', 'team.resilience.leader.mailboxDeferred.title'],
  ])('shows the latest #338 notice in the leader header pill (%#)', async (text, kind, title) => {
    mocks.messages = [
      {
        type: 'text',
        created_at: 1,
        content: { content: TRUNCATION, teammate_message: true, sender_name: 'team_system' },
      },
      { type: 'text', created_at: 2, content: { content: text, teammate_message: true, sender_name: 'team_system' } },
    ];
    render(<TeamLeaderHealthPill conversationId='lead-conv' />);
    const pill = await screen.findByTestId('team-leader-health-pill');
    expect(pill.getAttribute('data-kind')).toBe(kind);
    expect(pill.textContent).toContain(title);
  });
});
