/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useSyncExternalStore } from 'react';
import { ipcBridge } from '@/common';
import type { IInboxItem } from '@/common/adapter/ipcBridge';
import type { TaskBoardItem } from '@/common/types/agent/taskSession';
import {
  getSnapshotConversationName,
  getWaitingConfirmationConversationIds,
  subscribeConversationListChanges,
} from '@/renderer/pages/conversation/GroupedHistory/hooks/useConversationListSync';
import { columnsFromBoardResponse } from '@/renderer/pages/tasks/boardModel';
import { lanesFromColumns } from '@/renderer/pages/tasks/laneModel';
import { mergeNeedsYou, type NeedsYouEntry } from './needsYouModel';

/** Coalesce bursts of board / inbox pushes into one refetch. */
const PUSH_DEBOUNCE_MS = 800;
/** Safety refresh when no push arrives (socket down, older core). */
const POLL_MS = 60_000;
const INBOX_PAGE = 50;

type NeedsYouState = { entries: NeedsYouEntry[]; count: number };

let boardItems: TaskBoardItem[] = [];
let inboxItems: IInboxItem[] = [];
let state: NeedsYouState = { entries: [], count: 0 };
const listeners = new Set<() => void>();
let mounts = 0;
let teardown: (() => void) | null = null;

const recompute = () => {
  const entries = mergeNeedsYou({
    boardItems,
    inboxItems,
    waitingConversationIds: getWaitingConfirmationConversationIds(),
    conversationName: getSnapshotConversationName,
  });
  const unchanged =
    entries.length === state.entries.length &&
    entries.every((entry, i) => {
      const prev = state.entries[i];
      return (
        prev?.key === entry.key &&
        prev.title === entry.title &&
        prev.reason === entry.reason &&
        prev.path === entry.path
      );
    });
  if (unchanged) return;
  state = { entries, count: entries.length };
  listeners.forEach((listener) => listener());
};

const refreshBoard = (): Promise<void> => {
  const get = ipcBridge.taskSession?.board?.get;
  if (!get?.invoke) return Promise.resolve();
  return Promise.resolve()
    .then(() => get.invoke({}))
    .then((response) => {
      boardItems = lanesFromColumns(columnsFromBoardResponse(response)).needs_you;
    })
    .catch(() => {
      boardItems = [];
    })
    .then(recompute);
};

const refreshInbox = (): Promise<void> => {
  const list = ipcBridge.inbox?.list;
  if (!list?.invoke) return Promise.resolve();
  return Promise.resolve()
    .then(() => list.invoke({ limit: INBOX_PAGE }))
    .then((response) => {
      inboxItems = Array.isArray(response?.items) ? response.items : [];
    })
    .catch(() => {
      inboxItems = [];
    })
    .then(recompute);
};

/** Fetch board and inbox now (Cmd+K calls this on open). */
export const refreshNeedsYou = (): Promise<void> => Promise.all([refreshBoard(), refreshInbox()]).then(() => {});

const start = () => {
  let boardTimer: ReturnType<typeof setTimeout> | null = null;
  let inboxTimer: ReturnType<typeof setTimeout> | null = null;
  void refreshNeedsYou();
  const poll = setInterval(() => void refreshNeedsYou(), POLL_MS);
  const offBoard = ipcBridge.taskSession?.board?.updated?.on?.(() => {
    if (boardTimer) clearTimeout(boardTimer);
    boardTimer = setTimeout(() => void refreshBoard(), PUSH_DEBOUNCE_MS);
  });
  const offInbox = ipcBridge.inbox?.changed?.on?.(() => {
    if (inboxTimer) clearTimeout(inboxTimer);
    inboxTimer = setTimeout(() => void refreshInbox(), PUSH_DEBOUNCE_MS);
  });
  const offConversations = subscribeConversationListChanges(recompute);
  const offReconnect = ipcBridge.realtime?.reconnected?.on(() => {
    if (boardTimer) clearTimeout(boardTimer);
    if (inboxTimer) clearTimeout(inboxTimer);
    boardTimer = null;
    inboxTimer = null;
    void refreshNeedsYou();
  });
  return () => {
    clearInterval(poll);
    if (boardTimer) clearTimeout(boardTimer);
    if (inboxTimer) clearTimeout(inboxTimer);
    offBoard?.();
    offInbox?.();
    offReconnect?.();
    offConversations();
  };
};

export const getNeedsYouState = (): NeedsYouState => state;

export const subscribeNeedsYou = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/**
 * Shared "needs you" list. The first mounted consumer starts the board /
 * inbox / conversation feeds; the last one to unmount stops them.
 */
export const useNeedsYou = (enabled = true): NeedsYouState => {
  useEffect(() => {
    if (!enabled) return;
    mounts += 1;
    if (mounts === 1) teardown = start();
    return () => {
      mounts -= 1;
      if (mounts === 0) {
        teardown?.();
        teardown = null;
      }
    };
  }, [enabled]);
  return useSyncExternalStore(subscribeNeedsYou, getNeedsYouState, getNeedsYouState);
};

/** Test hook: reset module state between cases. */
export const resetNeedsYouStoreForTests = (): void => {
  teardown?.();
  teardown = null;
  mounts = 0;
  boardItems = [];
  inboxItems = [];
  state = { entries: [], count: 0 };
  listeners.clear();
};
