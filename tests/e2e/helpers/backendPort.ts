import type { Page } from '@playwright/test';

/**
 * Resolve the live aioncore port from the renderer.
 *
 * Since the desktop window opens before aioncore finishes booting,
 * window.__backendPort is a contextBridge snapshot that is 0 when the
 * preload ran early — and contextBridge values are read-only, so that snapshot
 * stays 0 for the lifetime of the page even after the backend is ready.
 * The live port is only observable through
 * window.__backendStartupBridge.getBackendPort(); if the backend is still
 * booting, wait (bounded) for whenPortReady().
 *
 * Pages without the Electron preload (no bridge, no __backendPort) keep the
 * historical 13400 fallback.
 */
export async function resolveBackendPort(page: Page, timeoutMs = 60_000): Promise<number> {
  return page.evaluate(async (timeout) => {
    type StartupBridge = {
      getBackendPort?: () => number;
      whenPortReady?: () => Promise<number>;
    };
    const win = window as unknown as { __backendPort?: number; __backendStartupBridge?: StartupBridge };
    const bridge = win.__backendStartupBridge;

    const live = bridge?.getBackendPort?.();
    if (typeof live === 'number' && live > 0) return live;

    const snapshot = win.__backendPort;
    if (typeof snapshot === 'number' && snapshot > 0) return snapshot;

    const isElectronDesktop = Boolean(bridge) || typeof snapshot === 'number';
    if (!isElectronDesktop) return 13400;

    if (bridge?.whenPortReady) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const port = await Promise.race([
          bridge.whenPortReady(),
          new Promise<number>((_, reject) => {
            timer = setTimeout(
              () => reject(new Error('Timed out after ' + timeout + 'ms waiting for the aioncore backend port')),
              timeout
            );
          }),
        ]);
        if (typeof port === 'number' && port > 0) return port;
      } finally {
        if (timer !== undefined) clearTimeout(timer);
      }
    }

    const latest = bridge?.getBackendPort?.();
    if (typeof latest === 'number' && latest > 0) return latest;
    throw new Error('aioncore backend port is not available in the renderer context');
  }, timeoutMs);
}
