/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import type { IMessagePlan, TMessage } from '@/common/chat/chatLib';
import { buildTurnPreview } from '@/renderer/pages/conversation/components/ConversationTitleMinimap/minimapUtils';
import type { TurnPreviewItem } from '@/renderer/pages/conversation/components/ConversationTitleMinimap/minimapTypes';

export type PlanEntry = IMessagePlan['content']['entries'][number];

export type ConversationOutline = {
  /** One row per user message, with the first reply line. */
  turns: TurnPreviewItem[];
  /** Entries of the newest plan / to-do snapshot the agent sent, if any. */
  planEntries: PlanEntry[];
};

export const EMPTY_OUTLINE: ConversationOutline = { turns: [], planEntries: [] };

/** Turns and latest plan from the persisted messages (oldest first). */
export const buildConversationOutline = (messages: readonly TMessage[]): ConversationOutline => {
  let planEntries: PlanEntry[] = [];
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i];
    if (message.type === 'plan') {
      const entries = (message as IMessagePlan).content?.entries;
      if (Array.isArray(entries)) {
        planEntries = entries.filter((entry) => typeof entry?.content === 'string' && entry.content.trim());
      }
      break;
    }
  }
  return { turns: buildTurnPreview([...messages]), planEntries };
};
