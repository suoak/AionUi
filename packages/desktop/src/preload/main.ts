/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

// Hook Sentry IPC so the renderer SDK uses ipcRenderer.send instead of falling
// back to fetch('sentry-ipc://...'), which floods the DevTools Network panel.
// Bundled into this preload via `externalizeDepsPlugin({ exclude: [...] })` so
// Electron's sandbox-mode preload doesn't try to resolve it from node_modules.
import '@sentry/electron/preload';
import { contextBridge, ipcRenderer, webUtils } from 'electron';
import { ADAPTER_BRIDGE_EVENT_KEY } from '../common/adapter/constant';

/**
 * @description 注入到renderer进程中, 用于与main进程通信
 * */
contextBridge.exposeInMainWorld('electronAPI', {
  emit: (name: string, data: unknown) => {
    return ipcRenderer
      .invoke(
        ADAPTER_BRIDGE_EVENT_KEY,
        JSON.stringify({
          name: name,
          data: data,
        })
      )
      .catch((error) => {
        console.error('IPC invoke error:', error);
        throw error;
      });
  },
  on: (callback: (payload: { event: unknown; value: unknown }) => void) => {
    const handler = (event: unknown, value: unknown) => {
      callback({ event, value });
    };
    ipcRenderer.on(ADAPTER_BRIDGE_EVENT_KEY, handler);
    return () => {
      ipcRenderer.off(ADAPTER_BRIDGE_EVENT_KEY, handler);
    };
  },
  // 获取拖拽文件/目录的绝对路径 / Get absolute path for dragged file/directory
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
  // Feedback: collect and compress recent log files
  collectFeedbackLogs: () => ipcRenderer.invoke('feedback:collect-logs'),
  // Feedback: capture a screenshot of the current window
  captureFeedbackScreenshot: () => ipcRenderer.invoke('feedback:capture-screenshot'),
  // Feedback: forward diagnostics logs to the main process console
  logFeedbackEvent: (payload: { details?: unknown; level: 'info' | 'warn' | 'error'; message: string }) =>
    ipcRenderer.send('feedback:renderer-log', payload),
  recoverCorruptedDatabase: () => ipcRenderer.invoke('backend:recover-corrupted-database'),
  // 3.0 V9: Dock / launcher badge = what needs you (0 clears it)
  setAppBadgeCount: (count: number) => ipcRenderer.send('app:set-badge-count', count),
});

// Synchronously fetch the aioncore port and expose it to the renderer
// via contextBridge (direct window assignment is invisible under contextIsolation).
let currentBackendPort = ipcRenderer.sendSync('get-backend-port') as number;
const initialLanguage = ipcRenderer.sendSync('get-initial-language') as string | null;
const backendStartupFailed = ipcRenderer.sendSync('get-backend-startup-failed') as boolean;
const backendStartupFailure = ipcRenderer.sendSync('get-backend-startup-failure') as unknown;

const portWaiters = new Set<(port: number) => void>();
const updateBackendPort = (port: number): void => {
  if (typeof port === 'number' && port > 0) {
    currentBackendPort = port;
    for (const resolve of portWaiters) {
      resolve(port);
    }
    portWaiters.clear();
  }
};

const getLiveBackendPort = (): number => {
  if (currentBackendPort <= 0) {
    const latest = ipcRenderer.sendSync('get-backend-port') as number;
    updateBackendPort(latest);
  }
  return currentBackendPort > 0 ? currentBackendPort : 0;
};

ipcRenderer.on('backend-port-changed', (_event, port: unknown) => {
  if (typeof port === 'number') {
    updateBackendPort(port);
  }
});

ipcRenderer.on('backend-startup-state', (_event, state: unknown) => {
  if (state === null) {
    getLiveBackendPort();
  }
});

contextBridge.exposeInMainWorld('__backendPort', currentBackendPort > 0 ? currentBackendPort : 0);
contextBridge.exposeInMainWorld('__initialLanguage', initialLanguage ?? null);
contextBridge.exposeInMainWorld('__workMateE2ETest', process.env.CSBU_WORKMATE_E2E_TEST === '1');
contextBridge.exposeInMainWorld('__backendStartupFailed', backendStartupFailed === true);
contextBridge.exposeInMainWorld('__backendStartupFailure', backendStartupFailure ?? null);

// Backend startup state bridge: `getState` re-reads the current failure info on
// mount (resolves the "READY arrived before the renderer subscribed" race),
// `subscribe` receives subsequent ready/exit pushes on the backend-startup-state
// channel, and `getBackendPort`/`whenPortReady` let the renderer pick up the
// backend port dynamically when the main window opens while aioncore is booting.
contextBridge.exposeInMainWorld('__backendStartupBridge', {
  getState: () => ipcRenderer.sendSync('get-backend-startup-failure'),
  getBackendPort: () => getLiveBackendPort(),
  whenPortReady: () => {
    const existing = getLiveBackendPort();
    if (existing > 0) return Promise.resolve(existing);
    return new Promise<number>((resolve) => {
      portWaiters.add(resolve);
    });
  },
  subscribe: (callback: (state: unknown) => void) => {
    const handler = (_event: unknown, value: unknown) => {
      if (value === null) {
        getLiveBackendPort();
      }
      callback(value);
    };
    ipcRenderer.on('backend-startup-state', handler);
    return () => {
      ipcRenderer.off('backend-startup-state', handler);
    };
  },
});

// 托盘事件监听 - 将 IPC 事件转换为 DOM 事件
// Tray event listeners - convert IPC events to DOM events
const trayEvents = [
  'tray:navigate-to-guid',
  'tray:navigate-to-conversation',
  'tray:open-about',
  'tray:pause-all-tasks',
  'tray:check-update',
];

for (const channel of trayEvents) {
  ipcRenderer.on(channel, (_event, ...args) => {
    window.dispatchEvent(new CustomEvent(channel, { detail: args[0] }));
  });
}
