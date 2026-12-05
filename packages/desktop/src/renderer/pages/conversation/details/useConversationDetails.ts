/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import useSWR from 'swr';

import { ipcBridge } from '@/common';
import type { TaskBoardItem, TaskSession } from '@/common/types/agent/taskSession';
import { useTaskBoardItem } from '@/renderer/pages/conversation/components/ConversationTaskPill';
import {
  loadAllConversationMessagesPaged,
  loadLatestConversationMessages,
} from '@/renderer/utils/chat/messagePagination';
import { EMPTY_OUTLINE, buildConversationOutline, type ConversationOutline } from './detailsModel';

export type ConversationDetails = {
  task: TaskSession | null;
  boardItem: TaskBoardItem | null;
  /** True once the conversation is known to have at least one message. */
  hasMessages: boolean;
  /** Loaded only while the Details view is open. */
  outline: ConversationOutline;
  outlineLoading: boolean;
  /** Something real to show: a task, or messages to navigate. */
  available: boolean;
};

/**
 * Real data for the Details rail view: the conversation's task (same SWR key as
 * the header task control, so they share one request), its board row, and the
 * message outline. Everything refreshes when a turn of this conversation ends.
 */
export function useConversationDetails(conversationId: string | null, active: boolean): ConversationDetails {
  const { data: tasks, mutate: mutateTasks } = useSWR(conversationId ? ['taskSession', conversationId] : null, () =>
    ipcBridge.taskSession.list.invoke({ conversation_id: conversationId as string })
  );
  const task = tasks?.[0] ?? null;
  const boardItem = useTaskBoardItem(task?.id);

  const [turnVersion, setTurnVersion] = useState(0);
  useEffect(() => {
    if (!conversationId) return undefined;
    return ipcBridge.conversation.turnCompleted.on((event) => {
      if (event.session_id !== conversationId) return;
      setTurnVersion((n) => n + 1);
      void mutateTasks();
    });
  }, [conversationId, mutateTasks]);

  // Cheap presence check (one compact message) so the rail can hide Details for an empty chat.
  const [hasMessages, setHasMessages] = useState(false);
  useEffect(() => {
    setHasMessages(false);
    if (!conversationId) return undefined;
    let cancelled = false;
    loadLatestConversationMessages(conversationId, { limit: 1, contentMode: 'compact' })
      .then((page) => {
        if (!cancelled) setHasMessages((page?.items?.length ?? 0) > 0);
      })
      .catch((): void => {});
    return () => {
      cancelled = true;
    };
  }, [conversationId, turnVersion]);

  const [outline, setOutline] = useState<ConversationOutline>(EMPTY_OUTLINE);
  const [outlineLoading, setOutlineLoading] = useState(false);
  const [outlineLoaded, setOutlineLoaded] = useState(false);
  useEffect(() => {
    setOutline(EMPTY_OUTLINE);
    setOutlineLoaded(false);
  }, [conversationId]);
  useEffect(() => {
    if (!conversationId || !active || !hasMessages) return undefined;
    const controller = new AbortController();
    setOutlineLoading(true);
    loadAllConversationMessagesPaged(conversationId, { signal: controller.signal })
      .then((messages) => {
        if (controller.signal.aborted) return;
        setOutline(buildConversationOutline(messages));
        setOutlineLoaded(true);
      })
      .catch((): void => {})
      .finally(() => {
        if (!controller.signal.aborted) setOutlineLoading(false);
      });
    return () => controller.abort();
  }, [conversationId, active, hasMessages, turnVersion]);

  return {
    task,
    boardItem,
    hasMessages,
    outline,
    outlineLoading,
    // Messages alone count until the outline shows they hold no turn or plan to list.
    available:
      Boolean(conversationId) &&
      (Boolean(task) ||
        (hasMessages && (!outlineLoaded || outline.turns.length > 0 || outline.planEntries.length > 0))),
  };
}
