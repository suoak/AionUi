/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { ipcBridge } from '@/common';
import { buildSnippet } from '@/renderer/pages/conversation/GroupedHistory/ConversationSearchPopover';
import { useEffect, useState } from 'react';
import type { PaletteCommand } from './commandRegistry';

/** Typed characters before full-text message search runs. */
export const MESSAGE_SEARCH_MIN_CHARS = 2;
export const MESSAGE_SEARCH_DEBOUNCE_MS = 250;
const MESSAGE_SEARCH_PAGE_SIZE = 8;

/**
 * 3.0 V9: the titlebar conversation search lives in Cmd+K as the "Messages"
 * group. Same `/api/messages/search` as the old popover; a row opens the
 * conversation scrolled to the hit.
 */
export function usePaletteMessageSearch(
  open: boolean,
  query: string
): { commands: PaletteCommand[]; loading: boolean } {
  const [commands, setCommands] = useState<PaletteCommand[]>([]);
  const [loading, setLoading] = useState(false);
  const keyword = query.trim();

  useEffect(() => {
    if (!open || keyword.length < MESSAGE_SEARCH_MIN_CHARS) {
      setCommands([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(() => {
      Promise.resolve()
        .then(() =>
          ipcBridge.database.searchConversationMessages.invoke({
            keyword,
            page: 1,
            page_size: MESSAGE_SEARCH_PAGE_SIZE,
          })
        )
        .then((result) => {
          if (cancelled) return;
          const items = Array.isArray(result?.items) ? result.items : [];
          setCommands(
            items.map(
              (item): PaletteCommand => ({
                id: `message.${item.message_id}`,
                title: item.conversation?.name?.trim() ?? '',
                group: 'messages',
                path: `/conversation/${encodeURIComponent(item.conversation.id)}`,
                pathState: { targetMessageId: item.message_id, fromConversationSearch: true },
                subtitle: buildSnippet(item.preview_text ?? '', keyword),
                // The hit came from full-text search; keep it past the title filter.
                keywords: [keyword],
              })
            )
          );
        })
        .catch(() => {
          if (!cancelled) setCommands([]);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, MESSAGE_SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, keyword]);

  return { commands, loading };
}
