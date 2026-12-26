/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import type { IInboxItem } from '@/common/adapter/ipcBridge';
import type { TaskBoardItem, TaskNeedsYouReason } from '@/common/types/agent/taskSession';
import { inboxItemTarget } from '@/renderer/hooks/system/inbox/inboxItemTarget';
import type { I18nKey } from '@/renderer/services/i18n/i18n-keys';

export type NeedsYouReason = TaskNeedsYouReason | 'approval' | 'blocked' | 'waiting';

export const NEEDS_YOU_REASON_LABEL: Record<NeedsYouReason, I18nKey> = {
  approval: 'common.commandPalette.needsYou.approval',
  blocked: 'common.commandPalette.needsYou.blocked',
  waiting: 'common.commandPalette.needsYou.waiting',
  plan_approval: 'conversation.taskBoard.needsYou.plan_approval',
  tool_permission: 'conversation.taskBoard.needsYou.tool_permission',
  review: 'conversation.taskBoard.needsYou.review',
  failed: 'conversation.taskBoard.needsYou.failed',
  merge_conflict: 'conversation.taskBoard.needsYou.merge_conflict',
  input: 'conversation.taskBoard.needsYou.input',
  release_lock: 'conversation.taskBoard.needsYou.release_lock',
};

/** One thing waiting on the user, wherever it came from. */
export type NeedsYouEntry = {
  /** Identity used to count it once: `task:<id>`, `conversation:<id>` or the deep link. */
  key: string;
  title: string;
  path: string;
  reason: NeedsYouReason;
  at: number;
};

export type NeedsYouSources = {
  /** Cards in the Needs-you lane of the task board. */
  boardItems: readonly TaskBoardItem[];
  /** Inbox items (any kind; only open approvals / blocked turns count). */
  inboxItems: readonly IInboxItem[];
  /** Conversations waiting on a confirmation right now. */
  waitingConversationIds: readonly string[];
  conversationName?: (id: string) => string | undefined;
  now?: number;
};

const conversationPath = (id: string) => `/conversation/${encodeURIComponent(id)}`;

/**
 * 3.0 V9: the single "needs you" list behind the sider Tasks badge, the
 * titlebar bell, the status bar, Cmd+K and the Dock badge, so all five show
 * the same number. A task counts once even when its approval is also in the
 * inbox and its conversation is waiting; newest first.
 */
export function mergeNeedsYou(sources: NeedsYouSources): NeedsYouEntry[] {
  const now = sources.now ?? Date.now();
  const byKey = new Map<string, NeedsYouEntry>();
  // Conversations owned by a counted task fold into that task.
  const taskByConversation = new Map<string, string>();

  for (const item of sources.boardItems) {
    if (!item?.id) continue;
    const key = `task:${item.id}`;
    if (item.conversation_id) taskByConversation.set(item.conversation_id, key);
    const reason = item.needs_you_reason ?? 'input';
    const query = new URLSearchParams({ task: item.id });
    if (
      reason === 'review' ||
      reason === 'merge_conflict' ||
      (!item.needs_you_reason && item.board_status === 'in_review')
    ) {
      query.set('tab', 'review');
    }
    byKey.set(key, {
      key,
      title: item.title ?? '',
      path: `/tasks?${query.toString()}`,
      reason,
      at: item.updated_at ?? 0,
    });
  }

  for (const item of sources.inboxItems) {
    if (!item || item.resolved_at || (item.kind !== 'approval' && item.kind !== 'blocked')) continue;
    const path = inboxItemTarget(item);
    if (!path) continue;
    const conversationKey = item.conversation_id ? taskByConversation.get(item.conversation_id) : undefined;
    const key = item.task_session_id
      ? `task:${item.task_session_id}`
      : (conversationKey ?? (item.conversation_id ? `conversation:${item.conversation_id}` : path));
    if (byKey.has(key)) continue;
    byKey.set(key, { key, title: item.title ?? '', path, reason: item.kind, at: item.created_at ?? 0 });
  }

  for (const id of sources.waitingConversationIds) {
    const key = taskByConversation.get(id) ?? `conversation:${id}`;
    if (byKey.has(key)) continue;
    byKey.set(key, {
      key,
      title: sources.conversationName?.(id) ?? '',
      path: conversationPath(id),
      reason: 'waiting',
      at: now,
    });
  }

  return [...byKey.values()].toSorted((a, b) => b.at - a.at);
}
