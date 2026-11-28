/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { app, ipcMain } from 'electron';

export const APP_BADGE_CHANNEL = 'app:set-badge-count';

/** Whole, non-negative and bounded; anything else clears the badge. */
export const normalizeBadgeCount = (value: unknown): number => {
  const n = typeof value === 'number' ? value : Number.NaN;
  return Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), 9999) : 0;
};

/**
 * 3.0 V9: the renderer reports how many things need the user; show it on the
 * Dock (macOS) or launcher (Linux Unity). Windows has no count badge, so
 * `setBadgeCount` is a no-op there.
 */
ipcMain.on(APP_BADGE_CHANNEL, (_event, value: unknown) => {
  try {
    app.setBadgeCount(normalizeBadgeCount(value));
  } catch (error) {
    console.warn('[app-badge] setBadgeCount failed', error);
  }
});
