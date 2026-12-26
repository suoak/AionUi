/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { activateBundledOfficecliAsync } from '@process/startup/bundledCliPath';
import { hydrateProcessEnvironmentAsync } from '@process/startup/processEnvironment';
import { configService } from '@/common/config/configService';

const tempDirs: string[] = [];

afterEach(() => {
  configService.reset();
  vi.restoreAllMocks();
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('startupPerformance — async CLI & environment hydration', () => {
  it('activateBundledOfficecliAsync verifies SHA-256 asynchronously and updates PATH', async () => {
    const root = mkdtempSync(path.join(os.tmpdir(), 'wm-officecli-'));
    tempDirs.push(root);
    const runtimeKey = `${process.platform}-${process.arch}`;
    const cliDir = path.join(root, 'bundled-officecli', runtimeKey);
    mkdirSync(cliDir, { recursive: true });
    const binName = process.platform === 'win32' ? 'officecli.exe' : 'officecli';
    const binPath = path.join(cliDir, binName);
    const payload = Buffer.from('fake-officecli-binary-bytes');
    writeFileSync(binPath, payload);
    const sha256 = createHash('sha256').update(payload).digest('hex');
    writeFileSync(
      path.join(cliDir, 'manifest.json'),
      JSON.stringify({
        name: 'suoak/OfficeCLI',
        version: '1.2.3',
        platform: process.platform,
        arch: process.arch,
        binarySha256: sha256,
      })
    );

    const env: NodeJS.ProcessEnv = { PATH: '/usr/bin' };
    const result = await activateBundledOfficecliAsync({
      isPackaged: true,
      resourcesPath: root,
      cwd: root,
      platform: process.platform,
      arch: process.arch,
      env,
    });

    expect(result).toEqual({
      active: true,
      directory: cliDir,
      binaryPath: binPath,
      version: '1.2.3',
    });
    expect(env.PATH?.startsWith(cliDir)).toBe(true);
  });

  it('hydrateProcessEnvironmentAsync prepends E2E PATH overrides after shell hydration', async () => {
    const root = mkdtempSync(path.join(os.tmpdir(), 'wm-env-'));
    tempDirs.push(root);
    const env: NodeJS.ProcessEnv = {
      PATH: '/usr/bin',
      SHELL: '/bin/sh',
      CSBU_WORKMATE_E2E_TEST: '1',
      CSBU_WORKMATE_E2E_PATH_PREPEND: '/tmp/fake-e2e-bin',
    };

    await hydrateProcessEnvironmentAsync({
      platform: 'linux',
      arch: process.arch,
      isPackaged: false,
      resourcesPath: root,
      cwd: root,
      userDataPath: root,
      env,
    });

    expect(env.PATH?.split(path.delimiter)[0]).toBe('/tmp/fake-e2e-bin');
  });
});

describe('startupPerformance — ConfigService live backend port bridge', () => {
  it('waits for whenPortReady() when Electron window opens before backend reports its port', async () => {
    let livePort = 0;
    let resolvePort: ((port: number) => void) | undefined;

    const fakeWindow = {
      electronAPI: { emit: vi.fn(), on: vi.fn() },
      __backendPort: 0,
      __backendStartupBridge: {
        getState: () => ({ reason: 'backend_startup_pending_slow' as const }),
        subscribe: () => () => {},
        getBackendPort: () => livePort,
        whenPortReady: () =>
          new Promise<number>((resolve) => {
            resolvePort = resolve;
          }),
      },
    };

    vi.stubGlobal('window', fakeWindow);
    vi.stubGlobal('document', {});
    const fetchMock = vi.fn(async () => ({
      ok: true,
      headers: { get: () => 'application/json' },
      json: async () => ({ data: { language: 'zh-CN' } }),
    }));
    vi.stubGlobal('fetch', fetchMock);

    const initPromise = configService.initialize();

    // Before backend reports port, no fetch should have fired.
    await Promise.resolve();
    expect(fetchMock).not.toHaveBeenCalled();

    // Simulate backend becoming ready on port 18999.
    livePort = 18999;
    resolvePort?.(18999);
    await initPromise;

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:18999/api/settings/client');
    expect(configService.get('language')).toBe('zh-CN');

    vi.unstubAllGlobals();
  });
});
