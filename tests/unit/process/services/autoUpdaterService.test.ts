/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import path from 'path';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { createRequire } from 'node:module';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const autoUpdaterMock = vi.hoisted(() => ({
  logger: null as unknown,
  autoDownload: true,
  autoInstallOnAppQuit: false,
  forceDevUpdateConfig: false,
  allowPrerelease: false,
  allowDowngrade: false,
  channel: undefined as string | undefined,
  currentVersion: { version: '2.1.13' },
  installDirectory: undefined as string | undefined,
  installerPath: null as string | null,
  setFeedURL: vi.fn(),
  on: vi.fn(),
  removeListener: vi.fn(),
  checkForUpdates: vi.fn(),
  downloadUpdate: vi.fn(),
  getOrCreateDownloadHelper: vi.fn(),
  quitAndInstall: vi.fn(),
  checkForUpdatesAndNotify: vi.fn(),
}));

const nativeAutoUpdaterMock = vi.hoisted(() => ({
  on: vi.fn(),
  removeListener: vi.fn(),
}));

const appMock = vi.hoisted(() => ({
  isPackaged: false,
  getVersion: vi.fn(() => '2.1.13'),
  getPath: vi.fn(() => '/tmp/csbu-workmate-test'),
  exit: vi.fn(),
}));

vi.mock('electron-updater', () => ({
  autoUpdater: autoUpdaterMock,
}));

vi.mock('electron', () => ({
  app: appMock,
  autoUpdater: nativeAutoUpdaterMock,
}));

vi.mock('@/process/services/i18n', () => ({
  default: {
    t: (key: string) => key,
  },
  i18nReady: Promise.resolve(),
}));

vi.mock('electron-log', () => ({
  default: {
    transports: { file: { level: 'info' } },
    debug: vi.fn(),
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

const setPlatform = (platform: NodeJS.Platform): void => {
  Object.defineProperty(process, 'platform', {
    configurable: true,
    value: platform,
  });
};

describe('AutoUpdaterService', () => {
  const originalPlatform = process.platform;
  const originalCwd = process.cwd();
  const updaterTempDirs: string[] = [];

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    setPlatform(originalPlatform);
    autoUpdaterMock.logger = null;
    autoUpdaterMock.autoDownload = true;
    autoUpdaterMock.autoInstallOnAppQuit = false;
    autoUpdaterMock.forceDevUpdateConfig = false;
    autoUpdaterMock.allowPrerelease = false;
    autoUpdaterMock.allowDowngrade = false;
    autoUpdaterMock.channel = undefined;
    autoUpdaterMock.installDirectory = undefined;
    autoUpdaterMock.installerPath = null;
    appMock.getPath.mockImplementation(() => '/tmp/csbu-workmate-test');
    delete (autoUpdaterMock as { updateInfoAndProvider?: unknown }).updateInfoAndProvider;
    appMock.isPackaged = false;
    delete process.env.CSBU_WORKMATE_FORCE_DEV_AUTO_UPDATE;
    delete process.env.CSBU_WORKMATE_DEBUG_AUTO_UPDATE_CURRENT_VERSION;
    delete process.env.CSBU_WORKMATE_UPDATE_SOURCE;
    delete process.env.CSBU_WORKMATE_UPDATE_BASE_URL;
    delete process.env.CSBU_WORKMATE_UPDATE_MANIFEST_PUBLIC_KEY;
    process.env.CSBU_WORKMATE_UPDATE_MANIFEST_PUBLIC_KEY = 'public-key';
    nativeAutoUpdaterMock.on.mockReset();
    nativeAutoUpdaterMock.removeListener.mockReset();
    Object.defineProperty(autoUpdaterMock, 'currentVersion', {
      configurable: true,
      value: { version: '2.1.13' },
    });
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    setPlatform(originalPlatform);
    process.chdir(originalCwd);
    for (const directory of updaterTempDirs.splice(0)) rmSync(directory, { recursive: true, force: true });
  });

  it('resolves optional and required policies from signed update metadata', async () => {
    const { resolveUpdatePolicy } = await import('@/process/services/autoUpdaterService');
    const optionalInfo = { version: '2.1.56' };
    const requiredInfo = { version: '2.1.56', updateMode: 'required' };
    const minimumInfo = { version: '2.1.56', updateMode: 'optional', minimumSupportedVersion: '2.1.54' };

    expect(resolveUpdatePolicy(optionalInfo as never, '2.1.55')).toEqual({ mode: 'optional' });
    expect(resolveUpdatePolicy(requiredInfo as never, '2.1.55')).toEqual({ mode: 'required' });
    expect(resolveUpdatePolicy(minimumInfo as never, '2.1.53')).toEqual({
      mode: 'required',
      minimumSupportedVersion: '2.1.54',
    });
  });

  it('does not use the stable CDN updater when prerelease manual mode is enabled', async () => {
    autoUpdaterMock.checkForUpdates.mockResolvedValue({
      isUpdateAvailable: true,
      updateInfo: {
        version: '2.1.14',
        files: [{ url: 'CSBU-WorkMate-2.1.14-mac-arm64.dmg', sha512: 'sha512-value' }],
        path: 'CSBU-WorkMate-2.1.14-mac-arm64.dmg',
        sha512: 'sha512-value',
        releaseDate: '2026-06-08T00:00:00.000Z',
      },
    });

    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');

    autoUpdaterService.initialize();
    autoUpdaterService.setAllowPrerelease(true);

    const result = await autoUpdaterService.checkForUpdates();

    expect(result).toEqual({ success: true });
    expect(autoUpdaterMock.checkForUpdates).not.toHaveBeenCalled();
  });

  it('still performs the stable startup check when manual prerelease mode is enabled', async () => {
    autoUpdaterMock.checkForUpdates.mockResolvedValue({
      isUpdateAvailable: false,
      updateInfo: { version: '2.1.13' },
    });

    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');
    autoUpdaterService.initialize();
    autoUpdaterService.setAllowPrerelease(true);

    await autoUpdaterService.checkForUpdatesAndNotify();

    expect(autoUpdaterMock.checkForUpdates).toHaveBeenCalledTimes(1);
  });

  it('configures electron-updater to verify signed metadata from GitHub Releases', async () => {
    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');

    autoUpdaterService.resetForTest();

    expect(autoUpdaterMock.setFeedURL).toHaveBeenCalledWith({
      provider: 'custom',
      url: 'https://github.com/suoak/AionUi/releases/latest/download',
      sourceKind: 'github',
      artifactPathMode: 'release-root',
      manifestPublicKey: 'public-key',
      updateProvider: expect.any(Function),
    });
  });

  it('configures packaged builds to prefer the CSBU intranet update service', async () => {
    appMock.isPackaged = true;
    setPlatform('win32');

    await import('@/process/services/autoUpdaterService');

    expect(autoUpdaterMock.setFeedURL).toHaveBeenCalledWith({
      provider: 'custom',
      url: 'http://10.51.134.126/workmate-update',
      sourceKind: 'internal-http',
      artifactPathMode: 'version-directory',
      manifestPublicKey: 'public-key',
      updateProvider: expect.any(Function),
    });
  });

  it('falls back from an unavailable internal source to GitHub once', async () => {
    process.env.CSBU_WORKMATE_UPDATE_SOURCE = 'internal-http';
    process.env.CSBU_WORKMATE_UPDATE_BASE_URL = 'http://10.20.30.40/releases';
    process.env.CSBU_WORKMATE_UPDATE_MANIFEST_PUBLIC_KEY = 'public-key';
    autoUpdaterMock.checkForUpdates
      .mockRejectedValueOnce(Object.assign(new Error('connection refused'), { code: 'ECONNREFUSED' }))
      .mockResolvedValueOnce({ isUpdateAvailable: false, updateInfo: { version: '2.1.13' } });

    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');
    autoUpdaterService.initialize();

    await expect(autoUpdaterService.checkForUpdates()).resolves.toEqual({ success: true });
    expect(autoUpdaterMock.checkForUpdates).toHaveBeenCalledTimes(2);
    expect(autoUpdaterMock.setFeedURL).toHaveBeenLastCalledWith({
      provider: 'custom',
      url: 'https://github.com/suoak/AionUi/releases/latest/download',
      sourceKind: 'github',
      artifactPathMode: 'release-root',
      manifestPublicKey: 'public-key',
      updateProvider: expect.any(Function),
    });
  });

  it('does not fall back when the internal manifest signature is invalid', async () => {
    process.env.CSBU_WORKMATE_UPDATE_SOURCE = 'internal-http';
    process.env.CSBU_WORKMATE_UPDATE_BASE_URL = 'http://10.20.30.40/releases';
    process.env.CSBU_WORKMATE_UPDATE_MANIFEST_PUBLIC_KEY = 'public-key';
    autoUpdaterMock.checkForUpdates.mockRejectedValueOnce(
      Object.assign(new Error('Internal update manifest signature verification failed'), {
        code: 'ERR_UPDATER_MANIFEST_SIGNATURE_INVALID',
      })
    );

    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');
    autoUpdaterService.initialize();

    const result = await autoUpdaterService.checkForUpdates();
    expect(result.success).toBe(false);
    expect(autoUpdaterMock.checkForUpdates).toHaveBeenCalledTimes(1);
    expect(autoUpdaterMock.setFeedURL).toHaveBeenCalledTimes(1);
  });

  it('leaves the standard NSIS install directory under electron-updater control', async () => {
    setPlatform('win32');
    appMock.isPackaged = true;

    await import('@/process/services/autoUpdaterService');

    expect(autoUpdaterMock.installDirectory).toBeUndefined();
  });

  it('does not pin the NSIS install directory outside packaged Windows builds', async () => {
    setPlatform('linux');
    appMock.isPackaged = true;

    await import('@/process/services/autoUpdaterService');

    expect(autoUpdaterMock.installDirectory).toBeUndefined();
  });

  it('enables forced updater checks in unpacked dev builds when requested', async () => {
    process.env.CSBU_WORKMATE_FORCE_DEV_AUTO_UPDATE = '1';

    await import('@/process/services/autoUpdaterService');

    expect(autoUpdaterMock.forceDevUpdateConfig).toBe(true);
  });

  it('overrides the updater current version only for forced unpacked dev checks', async () => {
    process.env.CSBU_WORKMATE_FORCE_DEV_AUTO_UPDATE = '1';
    process.env.CSBU_WORKMATE_DEBUG_AUTO_UPDATE_CURRENT_VERSION = '2.1.12';

    await import('@/process/services/autoUpdaterService');

    expect(autoUpdaterMock.currentVersion.version).toBe('2.1.12');
  });

  it('ignores forced updater debug env in packaged builds', async () => {
    appMock.isPackaged = true;
    process.env.CSBU_WORKMATE_FORCE_DEV_AUTO_UPDATE = '1';
    process.env.CSBU_WORKMATE_DEBUG_AUTO_UPDATE_CURRENT_VERSION = '2.1.12';

    await import('@/process/services/autoUpdaterService');

    expect(autoUpdaterMock.forceDevUpdateConfig).toBe(false);
    expect(autoUpdaterMock.currentVersion.version).toBe('2.1.13');
  });

  const getErrorHandler = (): ((error: Error) => void) => {
    const entry = autoUpdaterMock.on.mock.calls.find(([event]) => event === 'error');
    if (!entry) throw new Error('error handler not registered');
    return entry[1] as (error: Error) => void;
  };

  const getUpdateDownloadedHandler = (): ((info: { version: string; downloadedFile?: string }) => void) => {
    const entry = autoUpdaterMock.on.mock.calls.find(([event]) => event === 'update-downloaded');
    if (!entry) throw new Error('update-downloaded handler not registered');
    return entry[1] as (info: { version: string; downloadedFile?: string }) => void;
  };

  const getNativeUpdateDownloadedHandler = (): (() => void) => {
    const entry = nativeAutoUpdaterMock.on.mock.calls.find(([event]) => event === 'update-downloaded');
    if (!entry) throw new Error('native update-downloaded handler not registered');
    return entry[1] as () => void;
  };

  const getNativeErrorHandler = (): ((error: Error) => void) => {
    const entry = nativeAutoUpdaterMock.on.mock.calls.find(([event]) => event === 'error');
    if (!entry) throw new Error('native error handler not registered');
    return entry[1] as (error: Error) => void;
  };

  const getCheckingForUpdateHandler = (): (() => void) => {
    const entry = autoUpdaterMock.on.mock.calls.find(([event]) => event === 'checking-for-update');
    if (!entry) throw new Error('checking-for-update handler not registered');
    return entry[1] as () => void;
  };

  const getUpdateAvailableHandler = (): ((info: { version: string; releaseDate?: string }) => void) => {
    const entry = autoUpdaterMock.on.mock.calls.find(([event]) => event === 'update-available');
    if (!entry) throw new Error('update-available handler not registered');
    return entry[1] as (info: { version: string; releaseDate?: string }) => void;
  };

  const getUpdateCancelledHandler = (): (() => void) => {
    const entry = autoUpdaterMock.on.mock.calls.find(([event]) => event === 'update-cancelled');
    if (!entry) throw new Error('update-cancelled handler not registered');
    return entry[1] as () => void;
  };

  const getDownloadProgressHandler = (): ((progress: {
    bytesPerSecond: number;
    percent: number;
    transferred: number;
    total: number;
  }) => void) => {
    const entry = autoUpdaterMock.on.mock.calls.find(([event]) => event === 'download-progress');
    if (!entry) throw new Error('download-progress handler not registered');
    return entry[1] as (progress: {
      bytesPerSecond: number;
      percent: number;
      transferred: number;
      total: number;
    }) => void;
  };

  it('clarifies the Squirrel bundle error in dev mode', async () => {
    appMock.isPackaged = false;
    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');
    autoUpdaterService.initialize();

    const statuses: Array<{ status: string; error?: string }> = [];
    autoUpdaterService.on('update-status', (s: { status: string; error?: string }) => statuses.push(s));

    getErrorHandler()(new Error('Could not locate update bundle for com.github.Electron within file:///tmp/x'));

    const errorStatus = statuses.find((s) => s.status === 'error');
    expect(errorStatus?.error).toContain('[dev]');
    expect(errorStatus?.error).toContain('Could not locate update bundle');
  });

  it('passes through unrelated auto-updater errors verbatim', async () => {
    appMock.isPackaged = false;
    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');
    autoUpdaterService.initialize();

    const statuses: Array<{ status: string; error?: string }> = [];
    autoUpdaterService.on('update-status', (s: { status: string; error?: string }) => statuses.push(s));

    getErrorHandler()(new Error('network timeout'));

    const errorStatus = statuses.find((s) => s.status === 'error');
    expect(errorStatus?.error).toBe('network timeout');
  });

  it('downloads an optional update in the background after the startup check', async () => {
    const updateInfo = {
      version: '2.1.14',
      releaseDate: '2026-08-26T00:00:00.000Z',
    };
    autoUpdaterMock.checkForUpdates.mockImplementation(async () => {
      getUpdateAvailableHandler()(updateInfo);
      return { isUpdateAvailable: true, updateInfo };
    });
    autoUpdaterMock.downloadUpdate.mockImplementation(async () => {
      getDownloadProgressHandler()({
        bytesPerSecond: 1024,
        percent: 50,
        transferred: 512,
        total: 1024,
      });
      getUpdateDownloadedHandler()({ version: updateInfo.version });
    });

    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');
    autoUpdaterService.initialize();
    const statuses: Array<{ status: string; backgroundDownload?: boolean }> = [];
    autoUpdaterService.on('update-status', (status) => statuses.push(status));

    await autoUpdaterService.checkForUpdatesAndNotify();

    expect(autoUpdaterMock.downloadUpdate).toHaveBeenCalledTimes(1);
    expect(statuses).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ status: 'available', backgroundDownload: true }),
        expect.objectContaining({ status: 'downloading', backgroundDownload: true, version: '2.1.14' }),
        expect.objectContaining({
          status: 'downloading',
          backgroundDownload: true,
          progress: expect.objectContaining({ percent: 50 }),
        }),
        expect.objectContaining({ status: 'downloaded', backgroundDownload: true, version: '2.1.14' }),
      ])
    );
  });

  it('keeps a required startup update in the foreground while downloading it automatically', async () => {
    const updateInfo = { version: '2.1.14', updateMode: 'required' };
    autoUpdaterMock.checkForUpdates.mockImplementation(async () => {
      getUpdateAvailableHandler()(updateInfo);
      return { isUpdateAvailable: true, updateInfo };
    });
    autoUpdaterMock.downloadUpdate.mockResolvedValue(undefined);

    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');
    autoUpdaterService.initialize();
    const statuses: Array<{ status: string; backgroundDownload?: boolean }> = [];
    autoUpdaterService.on('update-status', (status) => statuses.push(status));

    await autoUpdaterService.checkForUpdatesAndNotify();

    expect(autoUpdaterMock.downloadUpdate).toHaveBeenCalledTimes(1);
    expect(statuses).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ status: 'available', backgroundDownload: false }),
        expect.objectContaining({ status: 'downloading', backgroundDownload: false }),
      ])
    );
  });

  it('does not start a download when the startup check finds no update', async () => {
    autoUpdaterMock.checkForUpdates.mockResolvedValue({
      isUpdateAvailable: false,
      updateInfo: { version: '2.1.13' },
    });

    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');
    autoUpdaterService.initialize();

    await autoUpdaterService.checkForUpdatesAndNotify();

    expect(autoUpdaterMock.downloadUpdate).not.toHaveBeenCalled();
  });

  it('keeps a concurrent foreground check visible while the startup check is pending', async () => {
    const updateInfo = { version: '2.1.14' };
    let resolveCheck!: (result: { isUpdateAvailable: boolean; updateInfo: typeof updateInfo }) => void;
    const sharedCheck = new Promise<{ isUpdateAvailable: boolean; updateInfo: typeof updateInfo }>((resolve) => {
      resolveCheck = resolve;
    });
    autoUpdaterMock.checkForUpdates.mockReturnValue(sharedCheck);
    autoUpdaterMock.downloadUpdate.mockResolvedValue(undefined);

    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');
    autoUpdaterService.initialize();
    const statuses: Array<{ status: string; backgroundDownload?: boolean }> = [];
    autoUpdaterService.on('update-status', (status) => statuses.push(status));

    const startupCheck = autoUpdaterService.checkForUpdatesAndNotify();
    const foregroundCheck = autoUpdaterService.checkForUpdates();
    getUpdateAvailableHandler()(updateInfo);
    resolveCheck({ isUpdateAvailable: true, updateInfo });
    await Promise.all([startupCheck, foregroundCheck]);

    expect(statuses.find((status) => status.status === 'available')?.backgroundDownload).toBe(false);
  });

  it('reports a startup download failure only once', async () => {
    const updateInfo = { version: '2.1.14' };
    autoUpdaterMock.checkForUpdates.mockImplementation(async () => {
      getUpdateAvailableHandler()(updateInfo);
      return { isUpdateAvailable: true, updateInfo };
    });
    autoUpdaterMock.downloadUpdate.mockImplementation(async () => {
      const error = new Error('network timeout');
      getErrorHandler()(error);
      throw error;
    });

    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');
    autoUpdaterService.initialize();
    const statuses: Array<{ status: string; error?: string }> = [];
    autoUpdaterService.on('update-status', (status) => statuses.push(status));

    await autoUpdaterService.checkForUpdatesAndNotify();

    expect(statuses.filter((status) => status.status === 'error')).toEqual([
      expect.objectContaining({ error: 'network timeout' }),
    ]);
  });

  it('reuses the active auto-update download promise', async () => {
    let resolveDownload!: () => void;
    autoUpdaterMock.downloadUpdate.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveDownload = resolve;
        })
    );

    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');
    autoUpdaterService.initialize();

    const first = autoUpdaterService.downloadUpdate();
    const second = autoUpdaterService.downloadUpdate();

    expect(autoUpdaterMock.downloadUpdate).toHaveBeenCalledTimes(1);

    resolveDownload();
    await expect(first).resolves.toEqual({ success: true });
    await expect(second).resolves.toEqual({ success: true });
  });

  it('allows a new auto-update download after a terminal updater event', async () => {
    autoUpdaterMock.downloadUpdate.mockResolvedValue(undefined);

    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');
    autoUpdaterService.initialize();

    await expect(autoUpdaterService.downloadUpdate()).resolves.toEqual({ success: true });
    getUpdateDownloadedHandler()({ version: '2.2.0' });
    await expect(autoUpdaterService.downloadUpdate()).resolves.toEqual({ success: true });

    expect(autoUpdaterMock.downloadUpdate).toHaveBeenCalledTimes(2);
  });

  it('passes a cancellation token to auto-updater and cancels it on cancelDownload', async () => {
    let resolveDownload!: () => void;
    autoUpdaterMock.downloadUpdate.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveDownload = resolve;
        })
    );

    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');
    autoUpdaterService.initialize();

    const download = autoUpdaterService.downloadUpdate();

    const token = autoUpdaterMock.downloadUpdate.mock.calls[0]?.[0] as
      | { cancel: () => void; cancelled: boolean }
      | undefined;
    expect(token).toBeTruthy();
    expect(token?.cancelled).toBe(false);

    await expect(autoUpdaterService.cancelDownload()).resolves.toEqual({ success: true });

    expect(token?.cancelled).toBe(true);

    resolveDownload();
    await expect(download).resolves.toEqual({ success: true });
  });

  it('waits for a cancelled download to settle before starting a retry', async () => {
    const downloadResolvers: Array<() => void> = [];
    autoUpdaterMock.downloadUpdate.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          downloadResolvers.push(resolve);
        })
    );

    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');
    autoUpdaterService.initialize();

    const firstDownload = autoUpdaterService.downloadUpdate();
    await autoUpdaterService.cancelDownload();
    const retryDownload = autoUpdaterService.downloadUpdate();
    getUpdateCancelledHandler()();

    expect(autoUpdaterMock.downloadUpdate).toHaveBeenCalledTimes(1);

    downloadResolvers[0]?.();
    await firstDownload;
    await vi.waitFor(() => expect(autoUpdaterMock.downloadUpdate).toHaveBeenCalledTimes(2));
    downloadResolvers[1]?.();

    await expect(retryDownload).resolves.toEqual({ success: true });
  });

  it('does not start a queued retry when the user cancels it before the previous download settles', async () => {
    let resolveDownload!: () => void;
    autoUpdaterMock.downloadUpdate.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveDownload = resolve;
        })
    );

    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');
    autoUpdaterService.initialize();

    const firstDownload = autoUpdaterService.downloadUpdate();
    await autoUpdaterService.cancelDownload();
    const queuedRetry = autoUpdaterService.downloadUpdate();
    await autoUpdaterService.cancelDownload();
    resolveDownload();

    await Promise.all([firstDownload, queuedRetry]);

    expect(autoUpdaterMock.downloadUpdate).toHaveBeenCalledTimes(1);
  });

  it('restores a completed cached auto-update when the downloaded package validates', async () => {
    // A macOS package restore; Windows restores require the staged installer and are covered separately.
    setPlatform('darwin');
    const updateInfo = {
      version: '2.1.14',
      files: [{ url: 'CSBU-WorkMate-2.1.14-mac.zip', sha512: 'sha512-value' }],
      path: 'CSBU-WorkMate-2.1.14-mac.zip',
      sha512: 'sha512-value',
      releaseDate: '2026-06-08T00:00:00.000Z',
    };
    const fileInfo = {
      url: new URL('http://10.20.30.40/releases/2.1.14/CSBU-WorkMate-2.1.14-mac.zip'),
      info: { url: 'CSBU-WorkMate-2.1.14-mac.zip', sha512: 'sha512-value' },
    };
    const cachedUpdatePath = path.join('/cache/pending', 'CSBU-WorkMate-2.1.14-mac.zip');
    const validateDownloadedPath = vi.fn().mockResolvedValue(cachedUpdatePath);

    autoUpdaterMock.checkForUpdates.mockImplementation(async () => {
      (autoUpdaterMock as { updateInfoAndProvider?: unknown }).updateInfoAndProvider = {
        info: updateInfo,
        provider: { resolveFiles: vi.fn(() => [fileInfo]) },
      };
      return { isUpdateAvailable: true, updateInfo };
    });
    autoUpdaterMock.getOrCreateDownloadHelper.mockResolvedValue({
      cacheDirForPendingUpdate: '/cache/pending',
      validateDownloadedPath,
    });
    autoUpdaterMock.downloadUpdate.mockResolvedValue(undefined);

    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');
    autoUpdaterService.initialize();

    await expect(autoUpdaterService.restoreDownloadedUpdateIfAvailable()).resolves.toEqual({
      success: true,
      data: {
        ready: true,
        version: '2.1.14',
        currentVersion: '2.1.13',
        filePath: cachedUpdatePath,
        updatePolicy: { mode: 'optional' },
      },
    });
    expect(validateDownloadedPath).toHaveBeenCalledWith(cachedUpdatePath, updateInfo, fileInfo, expect.anything());
    expect(autoUpdaterMock.downloadUpdate).toHaveBeenCalledTimes(1);
  });

  it('does not restore a cached auto-update when the downloaded package is missing or invalid', async () => {
    const updateInfo = {
      version: '2.1.14',
      files: [{ url: 'CSBU-WorkMate-2.1.14-mac.zip', sha512: 'sha512-value' }],
      path: 'CSBU-WorkMate-2.1.14-mac.zip',
      sha512: 'sha512-value',
      releaseDate: '2026-06-08T00:00:00.000Z',
    };
    const fileInfo = {
      url: new URL('http://10.20.30.40/releases/2.1.14/CSBU-WorkMate-2.1.14-mac.zip'),
      info: { url: 'CSBU-WorkMate-2.1.14-mac.zip', sha512: 'sha512-value' },
    };
    const validateDownloadedPath = vi.fn().mockResolvedValue(null);

    autoUpdaterMock.checkForUpdates.mockImplementation(async () => {
      (autoUpdaterMock as { updateInfoAndProvider?: unknown }).updateInfoAndProvider = {
        info: updateInfo,
        provider: { resolveFiles: vi.fn(() => [fileInfo]) },
      };
      return { isUpdateAvailable: true, updateInfo };
    });
    autoUpdaterMock.getOrCreateDownloadHelper.mockResolvedValue({
      cacheDirForPendingUpdate: '/cache/pending',
      validateDownloadedPath,
    });

    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');
    autoUpdaterService.initialize();

    await expect(autoUpdaterService.restoreDownloadedUpdateIfAvailable()).resolves.toEqual({
      success: true,
      data: { ready: false },
    });
    expect(autoUpdaterMock.downloadUpdate).not.toHaveBeenCalled();
  });

  it('waits on macOS when service downloaded but native install readiness has not arrived', async () => {
    setPlatform('darwin');
    const cleanup = vi.fn();
    const statuses: Array<{ status: string; error?: string }> = [];
    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');

    autoUpdaterService.initialize();
    autoUpdaterService.setBeforeQuitAndInstall(cleanup);
    autoUpdaterService.on('update-status', (status: { status: string; error?: string }) => statuses.push(status));
    getUpdateDownloadedHandler()({ version: '2.2.0' });

    const installPromise = autoUpdaterService.quitAndInstall();
    await Promise.resolve();

    expect(statuses.some((status) => status.status === 'preparing-install')).toBe(true);
    expect(cleanup).not.toHaveBeenCalled();
    expect(autoUpdaterMock.quitAndInstall).not.toHaveBeenCalled();

    getNativeUpdateDownloadedHandler()();
    await installPromise;

    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(autoUpdaterMock.quitAndInstall).toHaveBeenCalledWith(false, true);
  });

  it('does not quit on macOS when native updater reports readiness error first', async () => {
    setPlatform('darwin');
    const statuses: Array<{ status: string; error?: string }> = [];
    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');

    autoUpdaterService.initialize();
    autoUpdaterService.on('update-status', (status: { status: string; error?: string }) => statuses.push(status));
    getUpdateDownloadedHandler()({ version: '2.2.0' });

    const installPromise = autoUpdaterService.quitAndInstall();
    await Promise.resolve();
    getNativeErrorHandler()(new Error('native failed'));

    await expect(installPromise).rejects.toThrow('update.errors.prepareInstallFailed');
    expect(autoUpdaterMock.quitAndInstall).not.toHaveBeenCalled();
    expect(statuses.at(-1)).toEqual({
      status: 'error',
      error: 'update.errors.prepareInstallFailed',
    });
  });

  it('does not quit on macOS when native updater readiness times out', async () => {
    setPlatform('darwin');
    vi.useFakeTimers();
    const statuses: Array<{ status: string; error?: string }> = [];
    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');

    autoUpdaterService.initialize();
    autoUpdaterService.on('update-status', (status: { status: string; error?: string }) => statuses.push(status));
    getUpdateDownloadedHandler()({ version: '2.2.0' });

    const installPromise = autoUpdaterService.quitAndInstall();
    await Promise.resolve();
    const installRejection = expect(installPromise).rejects.toThrow('update.errors.prepareInstallTimeout');
    await vi.advanceTimersByTimeAsync(60_000);

    await installRejection;
    expect(autoUpdaterMock.quitAndInstall).not.toHaveBeenCalled();
    expect(statuses.at(-1)).toEqual({
      status: 'error',
      error: 'update.errors.prepareInstallTimeout',
    });
  });

  it('resets macOS native readiness when a new update check starts', async () => {
    setPlatform('darwin');
    const cleanup = vi.fn();
    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');

    autoUpdaterService.initialize();
    autoUpdaterService.setBeforeQuitAndInstall(cleanup);
    getUpdateDownloadedHandler()({ version: '2.2.0' });
    getNativeUpdateDownloadedHandler()();
    getCheckingForUpdateHandler()();
    getUpdateDownloadedHandler()({ version: '2.3.0' });

    const installPromise = autoUpdaterService.quitAndInstall();
    await Promise.resolve();

    expect(cleanup).not.toHaveBeenCalled();
    expect(autoUpdaterMock.quitAndInstall).not.toHaveBeenCalled();

    getNativeUpdateDownloadedHandler()();
    await installPromise;

    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(autoUpdaterMock.quitAndInstall).toHaveBeenCalledWith(false, true);
  });

  it('rejects a pending macOS install wait when a new update check starts', async () => {
    setPlatform('darwin');
    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');

    autoUpdaterService.initialize();
    getUpdateDownloadedHandler()({ version: '2.2.0' });

    const installPromise = autoUpdaterService.quitAndInstall();
    await Promise.resolve();
    const installRejection = expect(installPromise).rejects.toThrow('update.errors.prepareInstallFailed');

    getCheckingForUpdateHandler()();

    await installRejection;
    expect(autoUpdaterMock.quitAndInstall).not.toHaveBeenCalled();
  });

  it('broadcasts an error when pre-install cleanup fails after macOS readiness', async () => {
    setPlatform('darwin');
    const cleanupError = new Error('cleanup failed');
    const statuses: Array<{ status: string; error?: string }> = [];
    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');

    autoUpdaterService.initialize();
    autoUpdaterService.setBeforeQuitAndInstall(async () => {
      throw cleanupError;
    });
    autoUpdaterService.on('update-status', (status: { status: string; error?: string }) => statuses.push(status));
    getUpdateDownloadedHandler()({ version: '2.2.0' });

    const installPromise = autoUpdaterService.quitAndInstall();
    await Promise.resolve();
    getNativeUpdateDownloadedHandler()();

    await expect(installPromise).rejects.toThrow('cleanup failed');
    expect(autoUpdaterMock.quitAndInstall).not.toHaveBeenCalled();
    expect(statuses.at(-1)).toEqual({
      status: 'error',
      error: 'update.errors.prepareInstallFailed',
    });
  });

  it('does not force exit when quitAndInstall handoff throws', async () => {
    setPlatform('darwin');
    const statuses: Array<{ status: string; error?: string }> = [];
    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');

    autoUpdaterMock.quitAndInstall.mockImplementationOnce(() => {
      throw new Error('handoff failed');
    });
    autoUpdaterService.initialize();
    autoUpdaterService.on('update-status', (status: { status: string; error?: string }) => statuses.push(status));
    getUpdateDownloadedHandler()({ version: '2.2.0' });
    getNativeUpdateDownloadedHandler()();

    await expect(autoUpdaterService.quitAndInstall()).rejects.toThrow('update.errors.prepareInstallFailed');

    expect(appMock.exit).not.toHaveBeenCalled();
    expect(statuses.at(-1)).toEqual({
      status: 'error',
      error: 'update.errors.prepareInstallFailed',
    });
  });

  const stageWindowsInstaller = (version = '2.1.14', announce = true) => {
    const directory = mkdtempSync(path.join(tmpdir(), 'workmate-test-installer-'));
    updaterTempDirs.push(directory);
    const installer = path.join(directory, 'candidate.exe');
    writeFileSync(installer, 'synthetic installer');
    autoUpdaterMock.installerPath = installer;
    if (announce) getUpdateDownloadedHandler()({ version, downloadedFile: installer });
    return installer;
  };

  it('keeps non-macOS quitAndInstall behavior immediate', async () => {
    setPlatform('win32');
    const cleanup = vi.fn();
    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');

    autoUpdaterService.initialize();
    autoUpdaterService.setBeforeQuitAndInstall(cleanup);
    stageWindowsInstaller();

    await autoUpdaterService.quitAndInstall();

    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(autoUpdaterMock.quitAndInstall).toHaveBeenCalledWith(false, true);
    expect(nativeAutoUpdaterMock.on).not.toHaveBeenCalled();
  });

  it('installs only from the explicit Windows handoff without enabling install on a later app quit', async () => {
    setPlatform('win32');
    const cleanup = vi.fn();
    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');

    autoUpdaterService.initialize();
    autoUpdaterService.setBeforeQuitAndInstall(cleanup);
    stageWindowsInstaller();

    await autoUpdaterService.quitAndInstall();

    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(autoUpdaterMock.autoInstallOnAppQuit).toBe(false);
    expect(autoUpdaterMock.quitAndInstall).toHaveBeenCalledWith(false, true);
  });

  it('does not stop Core or force exit when Windows has not staged an installer', async () => {
    setPlatform('win32');
    vi.useFakeTimers();
    const cleanup = vi.fn();
    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');
    autoUpdaterService.initialize();
    autoUpdaterService.setBeforeQuitAndInstall(cleanup);

    await expect(autoUpdaterService.quitAndInstall()).rejects.toThrow('update.errors.prepareInstallFailed');
    await vi.runAllTimersAsync();
    expect(cleanup).not.toHaveBeenCalled();
    expect(autoUpdaterMock.quitAndInstall).not.toHaveBeenCalled();
    expect(appMock.exit).not.toHaveBeenCalled();
  });

  it('blocks an installer removed after download before stopping Core', async () => {
    setPlatform('win32');
    const cleanup = vi.fn();
    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');
    autoUpdaterService.initialize();
    autoUpdaterService.setBeforeQuitAndInstall(cleanup);
    rmSync(stageWindowsInstaller());

    await expect(autoUpdaterService.quitAndInstall()).rejects.toThrow('update.errors.prepareInstallFailed');
    expect(cleanup).not.toHaveBeenCalled();
    expect(autoUpdaterMock.quitAndInstall).not.toHaveBeenCalled();
  });

  it('only hands off once when requests overlap and does not force exit on Windows', async () => {
    setPlatform('win32');
    vi.useFakeTimers();
    let finish!: () => void;
    const cleanup = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        })
    );
    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');
    autoUpdaterService.initialize();
    autoUpdaterService.setBeforeQuitAndInstall(cleanup);
    stageWindowsInstaller();
    const first = autoUpdaterService.quitAndInstall();
    const second = autoUpdaterService.quitAndInstall();
    expect(second).toBe(first);
    await vi.waitFor(() => expect(cleanup).toHaveBeenCalledTimes(1));
    expect(autoUpdaterMock.quitAndInstall).not.toHaveBeenCalled();
    finish();
    await Promise.all([first, second]);
    await autoUpdaterService.quitAndInstall();
    expect(autoUpdaterMock.quitAndInstall).toHaveBeenCalledExactlyOnceWith(false, true);
    await vi.runAllTimersAsync();
    expect(appMock.exit).not.toHaveBeenCalled();
    expect(autoUpdaterMock.autoInstallOnAppQuit).toBe(false);
  });

  it('rejects a Windows handoff that emits error instead of throwing, and permits retry', async () => {
    setPlatform('win32');
    vi.useFakeTimers();
    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');
    autoUpdaterService.initialize();
    stageWindowsInstaller();
    // Run the installed upstream BaseUpdater refusal branch without spawning NSIS.
    const requireUpdater = createRequire(require.resolve('electron-updater/package.json'));
    const { BaseUpdater } = requireUpdater('./out/BaseUpdater.js');
    autoUpdaterMock.quitAndInstall.mockImplementationOnce((silent, forceRun) => {
      const base = {
        _logger: { info: vi.fn(), warn: vi.fn() },
        quitAndInstallCalled: false,
        downloadedUpdateHelper: null,
        installerPath: null,
        dispatchError: getErrorHandler(),
        install: BaseUpdater.prototype.install,
      };
      BaseUpdater.prototype.quitAndInstall.call(base, silent, forceRun);
    });

    await expect(autoUpdaterService.quitAndInstall()).rejects.toThrow('update.errors.prepareInstallFailed');
    await vi.runAllTimersAsync();
    expect(appMock.exit).not.toHaveBeenCalled();
    await expect(autoUpdaterService.quitAndInstall()).resolves.toBeUndefined();
    expect(autoUpdaterMock.quitAndInstall).toHaveBeenCalledTimes(2);
  });

  it('restores a cached Windows installer without handing it off until explicit restart', async () => {
    setPlatform('win32');
    vi.useFakeTimers();
    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');
    autoUpdaterService.initialize();
    const installer = stageWindowsInstaller('2.1.14', false);
    const info = { version: '2.1.14' };
    const fileInfo = {
      url: new URL('https://fixture.invalid/candidate.exe'),
      info: { url: 'candidate.exe', sha512: 'fixture' },
    };
    autoUpdaterMock.checkForUpdates.mockImplementation(async () => {
      getUpdateAvailableHandler()(info);
      (autoUpdaterMock as { updateInfoAndProvider?: unknown }).updateInfoAndProvider = {
        info,
        provider: { resolveFiles: () => [fileInfo] },
      };
      return { isUpdateAvailable: true, updateInfo: info };
    });
    autoUpdaterMock.getOrCreateDownloadHelper.mockResolvedValue({
      cacheDirForPendingUpdate: path.dirname(installer),
      validateDownloadedPath: vi.fn().mockResolvedValue(installer),
    });
    autoUpdaterMock.downloadUpdate.mockImplementation(async () => {
      getUpdateDownloadedHandler()({ ...info, downloadedFile: installer });
    });

    await expect(autoUpdaterService.restoreDownloadedUpdateIfAvailable()).resolves.toMatchObject({
      success: true,
      data: { ready: true, version: info.version, filePath: installer },
    });
    expect(autoUpdaterMock.quitAndInstall).not.toHaveBeenCalled();
    expect(autoUpdaterMock.autoInstallOnAppQuit).toBe(false);
    await vi.runAllTimersAsync();
    expect(appMock.exit).not.toHaveBeenCalled();
    await autoUpdaterService.quitAndInstall();
    expect(autoUpdaterMock.quitAndInstall).toHaveBeenCalledExactlyOnceWith(false, true);
  });

  it('does not hand off a newer installer that replaced the chosen download during cleanup', async () => {
    setPlatform('win32');
    const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');
    autoUpdaterService.initialize();
    stageWindowsInstaller();
    autoUpdaterService.setBeforeQuitAndInstall(() => {
      stageWindowsInstaller('2.1.15');
    });
    await expect(autoUpdaterService.quitAndInstall()).rejects.toThrow('update.errors.prepareInstallFailed');
    expect(autoUpdaterMock.quitAndInstall).not.toHaveBeenCalled();
  });

  it('moves the process cwd to temp before the Windows updater handoff', async () => {
    setPlatform('win32');
    const tempRoot = path.join(process.env.TEMP || process.cwd(), `csbu-workmate-updater-cwd-test-${process.pid}`);
    const expectedCwd = path.join(tempRoot, 'csbu-workmate-updater-cwd');
    const chdir = vi.spyOn(process, 'chdir').mockImplementation(() => undefined);
    appMock.getPath.mockImplementation((name: string) => (name === 'temp' ? tempRoot : '/tmp/csbu-workmate-test'));

    try {
      const { autoUpdaterService } = await import('@/process/services/autoUpdaterService');
      autoUpdaterService.initialize();
      stageWindowsInstaller();

      await autoUpdaterService.quitAndInstall();

      expect(chdir).toHaveBeenCalledWith(expectedCwd);
      expect(autoUpdaterMock.quitAndInstall).toHaveBeenCalledWith(false, true);
    } finally {
      chdir.mockRestore();
      rmSync(tempRoot, { recursive: true, force: true });
    }
  });
});
