/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { useSyncExternalStore } from 'react';

/**
 * With the unified Composer the model control lives in the composer instead of
 * the header, but the header's "restart runtime" button still needs to know when
 * the ACP runtime is ready. The composer reports it here, per conversation.
 */
const ready = new Map<string, boolean>();
const listeners = new Set<() => void>();

export const setComposerRuntimeReady = (conversationId: string, value: boolean): void => {
  if ((ready.get(conversationId) ?? false) === value) return;
  if (value) ready.set(conversationId, true);
  else ready.delete(conversationId);
  for (const listener of listeners) listener();
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useComposerRuntimeReady = (conversationId: string | undefined): boolean =>
  useSyncExternalStore(
    subscribe,
    () => (conversationId ? (ready.get(conversationId) ?? false) : false),
    () => false
  );
