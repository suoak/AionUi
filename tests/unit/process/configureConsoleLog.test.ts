/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { fileTransport } = vi.hoisted(() => ({
  fileTransport: {} as {
    resolvePathFn: (
      variables: { libraryDefaultDir: string; electronDefaultDir: string },
      message: { date: Date }
    ) => string;
  },
}));

vi.mock('electron', () => ({
  app: {
    isPackaged: false,
  },
}));

vi.mock('electron-log/main', () => ({
  default: {
    functions: {},
    hooks: [],
    initialize: vi.fn(),
    transports: {
      console: { level: undefined },
      file: fileTransport,
    },
  },
}));

import { buildDatedLogFileName } from '@/process/utils/configureConsoleLog';

describe('configureConsoleLog', () => {
  afterEach(() => vi.unstubAllEnvs());
  it('uses year/month/day directories for frontend log files', () => {
    const date = new Date(Date.UTC(2026, 6, 2, 12));

    expect(buildDatedLogFileName(date)).toBe('2026/07/02/2026-07-02.log');
  });
  it.each([
    ['1', 'benchmark'],
    ['0', 'regular'],
  ])('selects the profile log directory only in E2E mode (flag %s)', (mode, expectedDirectory) => {
    const root = mkdtempSync(join(tmpdir(), 'workmate-logs-test-'));
    try {
      vi.stubEnv('CSBU_WORKMATE_E2E_TEST', mode);
      vi.stubEnv('CSBU_WORKMATE_E2E_USER_DATA_DIR', join(root, 'benchmark'));
      const logPath = fileTransport.resolvePathFn(
        { libraryDefaultDir: join(root, 'regular'), electronDefaultDir: join(root, 'benchmark') },
        { date: new Date(2026, 6, 2, 12) }
      );
      expect(logPath).toBe(join(root, expectedDirectory, '2026', '07', '02', '2026-07-02.log'));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
