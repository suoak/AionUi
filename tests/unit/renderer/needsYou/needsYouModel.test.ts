/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import type { IInboxItem } from '@/common/adapter/ipcBridge';
import type { TaskBoardItem } from '@/common/types/agent/taskSession';
import { mergeNeedsYou } from '@/renderer/hooks/system/needsYou/needsYouModel';

const task = (id: string, more: Partial<TaskBoardItem> = {}) =>
  ({
    id,
    title: `Task ${id}`,
    conversation_id: null,
    updated_at: 10,
    needs_you_reason: 'review',
    ...more,
  }) as TaskBoardItem;
const inbox = (id: string, kind: string, more: Partial<IInboxItem> = {}) =>
  ({ id, kind, source_kind: 'x', source_id: id, title: `Inbox ${id}`, created_at: 5, ...more }) as IInboxItem;

describe('mergeNeedsYou (3.0 V9 shared count)', () => {
  it('counts a task once across board, inbox and its waiting conversation', () => {
    const entries = mergeNeedsYou({
      boardItems: [task('t1', { conversation_id: 'c1' })],
      inboxItems: [
        inbox('i1', 'approval', { task_session_id: 't1' }),
        inbox('i2', 'blocked', { conversation_id: 'c1' }),
      ],
      waitingConversationIds: ['c1'],
      now: 100,
    });
    expect(entries.map((e) => e.key)).toEqual(['task:t1']);
    expect(entries[0]).toMatchObject({ path: '/tasks?task=t1&tab=review', reason: 'review', title: 'Task t1' });
  });

  it('targets the existing Review tab only for review and conflicts; opaque IDs round trip', () => {
    const entries = mergeNeedsYou({
      boardItems: [
        task('repo #1+a', { needs_you_reason: 'merge_conflict' }),
        task('approval', { needs_you_reason: 'plan_approval', board_status: 'in_review' }),
      ],
      inboxItems: [],
      waitingConversationIds: [],
    });
    const decoded = entries.map((entry) => Object.fromEntries(new URLSearchParams(entry.path.split('?')[1])));
    expect(decoded).toEqual([{ task: 'repo #1+a', tab: 'review' }, { task: 'approval' }]);
  });

  it('ignores done, failed and resolved inbox items and items with nowhere to go', () => {
    const entries = mergeNeedsYou({
      boardItems: [],
      inboxItems: [
        inbox('a', 'completed', { conversation_id: 'c1' }),
        inbox('b', 'failed', { conversation_id: 'c2' }),
        inbox('c', 'approval', { conversation_id: 'c3', resolved_at: 1 }),
        inbox('d', 'approval'),
        inbox('e', 'blocked', { conversation_id: 'c5' }),
      ],
      waitingConversationIds: [],
    });
    expect(entries.map((e) => e.key)).toEqual(['conversation:c5']);
  });

  it('merges a waiting conversation with its inbox approval and sorts newest first', () => {
    const entries = mergeNeedsYou({
      boardItems: [task('t1', { updated_at: 1 })],
      inboxItems: [inbox('i1', 'approval', { conversation_id: 'c1', created_at: 3 })],
      waitingConversationIds: ['c1', 'c2'],
      conversationName: (id) => (id === 'c2' ? 'Draft' : undefined),
      now: 50,
    });
    expect(entries.map((e) => e.key)).toEqual(['conversation:c2', 'conversation:c1', 'task:t1']);
    expect(entries[0]).toMatchObject({ title: 'Draft', reason: 'waiting', path: '/conversation/c2' });
  });
});
