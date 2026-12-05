/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const list = vi.hoisted(() => vi.fn());
vi.mock('@/common/adapter/ipcBridge', () => ({
  worktreePty: {
    list: { invoke: list },
    readForAgent: { invoke: vi.fn().mockResolvedValue({ data: '' }) },
  },
}));

import { withAttachedTerminalContext } from '@/renderer/utils/chat/withAttachedTerminalContext';

// The shared jsdom setup installs a desktop `electronAPI`; each case picks its own.
const host = window as { electronAPI?: unknown };
let desktopApi: unknown;
beforeEach(() => {
  desktopApi = host.electronAPI;
});
afterEach(() => {
  list.mockReset();
  host.electronAPI = desktopApi;
});

describe('withAttachedTerminalContext', () => {
  it('does not wait on the terminal bridge in WebUI, where nothing answers it', async () => {
    delete host.electronAPI;
    list.mockReturnValue(new Promise(() => {}));
    await expect(withAttachedTerminalContext('hello', '/repo')).resolves.toBe('hello');
    expect(list).not.toHaveBeenCalled();
  });

  it('still reads attached terminals in the desktop app', async () => {
    list.mockResolvedValue([]);
    await expect(withAttachedTerminalContext('hello', '/repo')).resolves.toBe('hello');
    expect(list).toHaveBeenCalledTimes(1);
  });
});
