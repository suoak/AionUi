/**
 * @license
 * Copyright 2026 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getEnvAwareName } from '@/common/config/appEnv';
import { getConfigPath, getDataPath } from '@/process/utils/utils';

const sandbox = vi.hoisted(() => ({ home: '', profile: '' }));

vi.mock('@/common/platform', () => ({
  getPlatformServices: () => ({
    paths: {
      getHomeDir: () => sandbox.home,
      getDataDir: () => sandbox.profile,
      needsCliSafeSymlinks: () => true,
      isPackaged: () => false,
    },
  }),
}));

describe('startup benchmark profile isolation', () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    ['.csbu-workmate', 'csbu-workmate', getDataPath],
    ['.csbu-workmate-config', 'config', getConfigPath],
  ])('does not replace the existing home entry for %s', (baseName, folder, getPath) => {
    sandbox.home = mkdtempSync(join(tmpdir(), 'workmate-test-home-'));
    sandbox.profile = mkdtempSync(join(tmpdir(), 'workmate-test-profile-'));
    try {
      vi.stubEnv('CSBU_WORKMATE_E2E_TEST', '1');
      vi.stubEnv('CSBU_WORKMATE_E2E_USER_DATA_DIR', sandbox.profile);
      const homeEntry = join(sandbox.home, getEnvAwareName(baseName));
      writeFileSync(homeEntry, 'existing home entry');
      expect(getPath()).toBe(join(sandbox.profile, folder));
      expect(readFileSync(homeEntry, 'utf8')).toBe('existing home entry');
    } finally {
      rmSync(sandbox.home, { recursive: true, force: true });
      rmSync(sandbox.profile, { recursive: true, force: true });
    }
  });
});
