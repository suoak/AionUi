/**
 * @license
 * Copyright 2026 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  store: {} as Record<string, unknown>,
  set: vi.fn(),
  conversations: vi.fn(),
}));

vi.mock('@/common/config/configService', () => ({
  configService: {
    whenReady: () => Promise.resolve(),
    get: (key: string) => mocks.store[key],
    set: (key: string, value: unknown) => {
      mocks.set(key, value);
      mocks.store[key] = value;
      return Promise.resolve();
    },
  },
}));
vi.mock('@/common', () => ({
  ipcBridge: { database: { getUserConversations: { invoke: mocks.conversations } } },
}));

import { useFirstRun } from '@/renderer/pages/guid/firstRun/useFirstRun';

beforeEach(() => {
  mocks.store = {};
  mocks.set.mockClear();
  mocks.conversations.mockReset();
});
afterEach(() => {
  delete (window as { __workMateE2ETest?: boolean }).__workMateE2ETest;
});

describe('useFirstRun', () => {
  it('guides a new install and records it once finished', async () => {
    mocks.conversations.mockResolvedValue({ items: [] });
    const { result } = renderHook(() => useFirstRun());
    await waitFor(() => expect(result.current.mode).toBe('onboarding'));
    act(() => result.current.finish());
    expect(result.current.mode).toBeNull();
    expect(mocks.set).toHaveBeenCalledWith('onboarding.v3Shown', true);
    expect(mocks.set).toHaveBeenCalledWith('theme.refreshNoticeShown', true);
  });

  it("shows What's new when conversations already exist", async () => {
    mocks.conversations.mockResolvedValue({ items: [{ id: 'c1' }] });
    const { result } = renderHook(() => useFirstRun());
    await waitFor(() => expect(result.current.mode).toBe('whatsNew'));
  });

  it('stays quiet once shown, on probe failure, and in E2E runs', async () => {
    mocks.store['onboarding.v3Shown'] = true;
    const shown = renderHook(() => useFirstRun());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(shown.result.current.mode).toBeNull();
    expect(mocks.conversations).not.toHaveBeenCalled();

    mocks.store = {};
    mocks.conversations.mockRejectedValue(new Error('offline'));
    const failed = renderHook(() => useFirstRun());
    await waitFor(() => expect(mocks.conversations).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(failed.result.current.mode).toBeNull();

    mocks.conversations.mockClear();
    (window as { __workMateE2ETest?: boolean }).__workMateE2ETest = true;
    const e2e = renderHook(() => useFirstRun());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(e2e.result.current.mode).toBeNull();
    expect(mocks.conversations).not.toHaveBeenCalled();
  });
});
