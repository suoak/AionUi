/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  setBadgeCount: vi.fn(),
  handlers: new Map<string, (event: unknown, value: unknown) => void>(),
}));

vi.mock('electron', () => ({
  app: { setBadgeCount: mocks.setBadgeCount },
  ipcMain: { on: (channel: string, fn: (event: unknown, value: unknown) => void) => mocks.handlers.set(channel, fn) },
}));

import { APP_BADGE_CHANNEL, normalizeBadgeCount } from '@process/bridge/appBadgeBridge';

describe('app badge bridge (3.0 V9)', () => {
  it('normalizes counts and clears on anything odd', () => {
    expect(normalizeBadgeCount(3)).toBe(3);
    expect(normalizeBadgeCount(2.7)).toBe(2);
    expect(normalizeBadgeCount(0)).toBe(0);
    expect(normalizeBadgeCount(-4)).toBe(0);
    expect(normalizeBadgeCount('5')).toBe(0);
    expect(normalizeBadgeCount(Number.NaN)).toBe(0);
    expect(normalizeBadgeCount(1e9)).toBe(9999);
  });

  it('sets the Dock badge from the renderer message', () => {
    const handler = mocks.handlers.get(APP_BADGE_CHANNEL);
    expect(handler).toBeTypeOf('function');
    handler?.({}, 4);
    expect(mocks.setBadgeCount).toHaveBeenLastCalledWith(4);
    handler?.({}, null);
    expect(mocks.setBadgeCount).toHaveBeenLastCalledWith(0);
  });
});
