/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import type { TMessage } from '@/common/chat/chatLib';
import { loadAllConversationMessagesPaged } from '@/renderer/utils/chat/messagePagination';
import { useEffect, useMemo, useState } from 'react';
import { buildMessageAnchors, type MessageAnchorItem } from './anchors';

export const ANCHOR_HISTORY_DEFER_MS = 500;

type AnchorHistory = { conversationId: string; anchors: MessageAnchorItem[] };

/**
 * Keep navigation responsive with the visible chat window first. Only a visible
 * rail with incomplete timeline data needs its own full history read, after a
 * short grace period for first paint, quick switches and user input.
 */
export const useConversationAnchors = (
  conversationId: string | undefined,
  liveMessages: TMessage[],
  shouldReadHistory: boolean
): MessageAnchorItem[] => {
  const [history, setHistory] = useState<AnchorHistory | null>(null);

  useEffect(() => {
    if (!conversationId || !shouldReadHistory || history?.conversationId === conversationId) return;

    const controller = new AbortController();
    const timer = setTimeout(() => {
      void loadAllConversationMessagesPaged(conversationId, { contentMode: 'compact', signal: controller.signal })
        .then((messages) => {
          if (!controller.signal.aborted) setHistory({ conversationId, anchors: buildMessageAnchors(messages) });
        })
        .catch(() => {
          // Best effort: the timeline anchors and header search stay available.
        });
    }, ANCHOR_HISTORY_DEFER_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [conversationId, shouldReadHistory, history?.conversationId]);

  const liveAnchors = useMemo(
    () => (conversationId ? buildMessageAnchors(liveMessages.filter((m) => m.conversation_id === conversationId)) : []),
    [conversationId, liveMessages]
  );

  return useMemo(() => {
    const saved = history?.conversationId === conversationId && history !== null ? history.anchors : [];
    if (!saved.length || !shouldReadHistory) return liveAnchors;
    const newest = saved[saved.length - 1];
    // Stored history is an ordered snapshot. When its newest tick is also in
    // the timeline window, keep the older prefix and use the live suffix so
    // recent prompts appear immediately even on a partially loaded timeline.
    const overlap = liveAnchors.findIndex((anchor) => anchor.messageId === newest.messageId);
    if (overlap < 0) return liveAnchors.length >= saved.length ? liveAnchors : saved;
    const answer = liveAnchors[overlap].answer || newest.answer;
    if (answer === newest.answer && overlap === liveAnchors.length - 1) return saved;
    const merged = saved.slice();
    if (answer !== newest.answer) merged[merged.length - 1] = { ...newest, answer };
    for (const anchor of liveAnchors.slice(overlap + 1)) {
      merged.push({ ...anchor, index: merged.length + 1 });
    }
    return merged;
  }, [conversationId, history, liveAnchors, shouldReadHistory]);
};
