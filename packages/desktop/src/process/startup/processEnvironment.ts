/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { execFile } from 'node:child_process';
import { promises as fsPromises } from 'node:fs';
import path from 'node:path';
import {
  activateBundledOfficecliAsync,
  prependPreferredLarkCliToPath,
  type ActiveLarkCli,
  type BundledOfficecliActivation,
} from './bundledCliPath';
import { hydrateWindowsProcessPathAsync } from './windowsPath';

const SHELL_PATH_MARKER = '__CSBU_WORKMATE_PATH__';
const LOGIN_SHELL_TIMEOUT_MS = 3_000;

export type ProcessEnvironmentHydrationOptions = {
  platform: NodeJS.Platform;
  arch: string;
  isPackaged: boolean;
  resourcesPath: string;
  cwd: string;
  userDataPath: string;
  env: NodeJS.ProcessEnv;
  logInfo?: (message: string) => void;
  logWarn?: (message: string) => void;
};

export type ProcessEnvironmentHydrationResult = {
  activeLarkCli: ActiveLarkCli | null;
  activeOfficecli: BundledOfficecliActivation | null;
};

function resolveUnixLoginShell(env: NodeJS.ProcessEnv, platform: NodeJS.Platform): string {
  if (env.SHELL && env.SHELL.trim().length > 0) {
    return env.SHELL;
  }
  return platform === 'darwin' ? '/bin/zsh' : '/bin/sh';
}

function parseShellPathOutput(stdout: string): string | null {
  const start = stdout.indexOf(SHELL_PATH_MARKER);
  if (start === -1) return null;
  const afterStart = start + SHELL_PATH_MARKER.length;
  const end = stdout.indexOf(SHELL_PATH_MARKER, afterStart);
  if (end === -1) return null;
  const extracted = stdout.slice(afterStart, end).trim();
  return extracted.length > 0 ? extracted : null;
}

/**
 * Non-blocking equivalent of fix-path for macOS/Linux: queries the user's login
 * shell asynchronously with a bounded timeout so slow shell profiles never block
 * Electron module load or first window creation.
 */
export async function resolveUnixLoginShellPathAsync(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
  timeoutMs = LOGIN_SHELL_TIMEOUT_MS
): Promise<string | null> {
  const shell = resolveUnixLoginShell(env, platform);
  const cmd = `printf '%s%s%s' '${SHELL_PATH_MARKER}' "$PATH" '${SHELL_PATH_MARKER}'`;
  return await new Promise((resolve) => {
    try {
      execFile(
        shell,
        ['-ilc', cmd],
        {
          env: { ...env, DISABLE_AUTO_UPDATE: 'true' },
          encoding: 'utf8',
          timeout: timeoutMs,
          maxBuffer: 1024 * 1024,
        },
        (_error, stdout) => {
          resolve(stdout ? parseShellPathOutput(stdout) : null);
        }
      );
    } catch {
      resolve(null);
    }
  });
}

async function supplementNvmPathsAsync(env: NodeJS.ProcessEnv): Promise<void> {
  const nvmDir = env.NVM_DIR || path.join(env.HOME || '', '.nvm');
  const nvmVersionsDir = path.join(nvmDir, 'versions', 'node');
  try {
    const versions = await fsPromises.readdir(nvmVersionsDir);
    const binChecks = await Promise.all(
      versions.map(async (version) => {
        const binDir = path.join(nvmVersionsDir, version, 'bin');
        try {
          await fsPromises.access(binDir);
          return binDir;
        } catch {
          return null;
        }
      })
    );
    const nvmPaths = binChecks.filter((p): p is string => Boolean(p));
    if (nvmPaths.length > 0) {
      const currentPath = env.PATH || '';
      const missingPaths = nvmPaths.filter((p) => !currentPath.includes(p));
      if (missingPaths.length > 0) {
        env.PATH = [...missingPaths, currentPath].join(path.delimiter);
      }
    }
  } catch {
    // nvm directory absent or unreadable — ignore
  }
}

/**
 * Hydrate PATH and bundled CLI entries asynchronously before spawning aioncore.
 * Runs in parallel with main-process storage init and window creation so GUI
 * cold start never blocks on login shells, Windows reg.exe, or binary hashing.
 */
export async function hydrateProcessEnvironmentAsync(
  options: ProcessEnvironmentHydrationOptions
): Promise<ProcessEnvironmentHydrationResult> {
  const { platform, arch, isPackaged, resourcesPath, cwd, userDataPath, env } = options;

  if (platform === 'darwin' || platform === 'linux') {
    const shellPath = await resolveUnixLoginShellPathAsync(env, platform);
    if (shellPath) {
      env.PATH = shellPath;
    }
    await supplementNvmPathsAsync(env);
  } else if (platform === 'win32') {
    await hydrateWindowsProcessPathAsync(env);
  }

  const activeLarkCli = prependPreferredLarkCliToPath({
    isPackaged,
    resourcesPath,
    cwd,
    userDataPath,
    platform,
    arch,
    env,
  });
  if (activeLarkCli) {
    options.logInfo?.(`[CSBU WorkMate] ${activeLarkCli.source} Lark CLI added to PATH`);
  } else if (isPackaged) {
    options.logWarn?.('[CSBU WorkMate] Bundled Lark CLI is missing for this runtime');
  }

  const activeOfficecli = await activateBundledOfficecliAsync({
    isPackaged,
    resourcesPath,
    cwd,
    platform,
    arch,
    env,
  });
  if (activeOfficecli?.active) {
    options.logInfo?.(`[CSBU WorkMate] Bundled OfficeCLI ${activeOfficecli.version} activated`);
  } else if (activeOfficecli && 'reason' in activeOfficecli && isPackaged) {
    options.logWarn?.(`[CSBU WorkMate] Bundled OfficeCLI is unavailable (${activeOfficecli.reason})`);
  }

  // E2E only: login-shell PATH resolution above replaces the launcher's PATH, so
  // tests that stand in fake host CLIs (gh/glab) for Core prepend them here.
  if (env.CSBU_WORKMATE_E2E_TEST === '1' && env.CSBU_WORKMATE_E2E_PATH_PREPEND) {
    env.PATH = [env.CSBU_WORKMATE_E2E_PATH_PREPEND, env.PATH || ''].join(path.delimiter);
  }

  return { activeLarkCli, activeOfficecli };
}
