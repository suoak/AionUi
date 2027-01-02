import type { ConfigKey, ConfigKeyMap } from './configKeys';

type Subscriber = (value: unknown) => void;

declare global {
  interface Window {
    __backendPort?: number;
  }
}

function resolveRendererBackendPort(): number {
  if (typeof window === 'undefined') return 0;
  const livePort = window.__backendStartupBridge?.getBackendPort?.();
  if (livePort && livePort > 0) return livePort;
  const staticPort = (window as Window).__backendPort;
  return staticPort && staticPort > 0 ? staticPort : 0;
}

/**
 * Electron desktop renderer detection.
 *
 * The desktop preload always exposes `window.__backendStartupBridge` and
 * `window.__backendPort` (0 while aioncore is still booting, then the live
 * port). `window.electronAPI` is deliberately NOT used: it is not a reliable
 * marker of the Electron preload (test environments stub it), and keying on it
 * made WebUI/jsdom fall back to `http://127.0.0.1:13400` instead of same-origin.
 */
function isElectronDesktopRenderer(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.__backendStartupBridge) return true;
  return typeof (window as Window).__backendPort === 'number';
}

function getBaseUrl(): string {
  // WebUI browser mode: no Electron preload, fetch same-origin so web-host's
  // static-server reverse-proxies /api/* to the backend.
  if (
    typeof window !== 'undefined' &&
    typeof document !== 'undefined' &&
    !isElectronDesktopRenderer() &&
    !resolveRendererBackendPort()
  ) {
    return '';
  }
  const port = resolveRendererBackendPort() || 13400;
  return `http://127.0.0.1:${port}`;
}

async function waitForDesktopBackendPort(): Promise<void> {
  // Desktop window may open before aioncore reports its port; the contextBridge
  // snapshot window.__backendPort then stays 0, so consult the live bridge.
  if (
    typeof window !== 'undefined' &&
    resolveRendererBackendPort() === 0 &&
    window.__backendStartupBridge?.whenPortReady
  ) {
    const state = window.__backendStartupBridge.getState?.();
    if (state && state.reason !== 'backend_startup_pending_slow') return;
    await window.__backendStartupBridge.whenPortReady();
  }
}

async function fetchJson<T>(method: string, path: string, body?: unknown): Promise<T> {
  await waitForDesktopBackendPort();
  const url = `${getBaseUrl()}${path}`;
  const headers: Record<string, string> = {};
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const response = await fetch(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`ConfigService ${method} ${path} failed (${response.status}): ${errorBody}`);
  }
  const contentType = response.headers.get('Content-Type');
  if (!contentType?.includes('application/json')) {
    return undefined as T;
  }
  const json = await response.json();
  if (json && typeof json === 'object' && 'data' in json) {
    return json.data as T;
  }
  return json as T;
}

class ConfigServiceImpl {
  private cache = new Map<string, unknown>();
  private subscribers = new Map<string, Set<Subscriber>>();
  private initialized = false;
  private initPromise: Promise<void> | null = null;

  // Idempotent: concurrent callers share the same in-flight promise, and a
  // resolved init returns immediately. Modules that need persisted settings on
  // module load (theme/language) await whenReady() before reading.
  initialize(): Promise<void> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = (async () => {
      // When the desktop window opens while aioncore is still booting, wait for
      // the backend port to be reported before fetching client settings.
      if (
        typeof window !== 'undefined' &&
        resolveRendererBackendPort() === 0 &&
        window.__backendStartupBridge?.whenPortReady
      ) {
        await window.__backendStartupBridge.whenPortReady();
      }
      const data = await fetchJson<Record<string, unknown>>('GET', '/api/settings/client');
      this.cache.clear();
      if (data) {
        for (const [key, value] of Object.entries(data)) {
          this.cache.set(key, value);
        }
      }
      this.initialized = true;
    })();
    this.initPromise.catch(() => {
      // Allow a future caller to retry after a transient failure
      this.initPromise = null;
    });
    return this.initPromise;
  }

  whenReady(): Promise<void> {
    return this.initialize();
  }

  get<K extends ConfigKey>(key: K): ConfigKeyMap[K] | undefined {
    return this.cache.get(key) as ConfigKeyMap[K] | undefined;
  }

  async set<K extends ConfigKey>(key: K, value: ConfigKeyMap[K]): Promise<void> {
    this.cache.set(key, value);
    this.notify(key, value);
    await fetchJson<void>('PUT', '/api/settings/client', { [key]: value });
  }

  setLocal<K extends ConfigKey>(key: K, value: ConfigKeyMap[K]): void {
    this.cache.set(key, value);
    this.notify(key, value);
  }

  async remove(key: ConfigKey): Promise<void> {
    this.cache.delete(key);
    this.notify(key, undefined);
    await fetchJson<void>('PUT', '/api/settings/client', { [key]: null });
  }

  async setBatch(entries: Partial<{ [K in ConfigKey]: ConfigKeyMap[K] }>): Promise<void> {
    for (const [key, value] of Object.entries(entries)) {
      this.cache.set(key, value);
      this.notify(key as ConfigKey, value);
    }
    await fetchJson<void>('PUT', '/api/settings/client', entries);
  }

  subscribe(key: ConfigKey, callback: Subscriber): () => void {
    if (!this.subscribers.has(key)) {
      this.subscribers.set(key, new Set());
    }
    this.subscribers.get(key)!.add(callback);
    return () => {
      this.subscribers.get(key)?.delete(callback);
    };
  }

  isInitialized(): boolean {
    return this.initialized;
  }

  reset(): void {
    this.cache.clear();
    this.subscribers.clear();
    this.initialized = false;
    this.initPromise = null;
  }

  private notify(key: ConfigKey, value: unknown): void {
    const subs = this.subscribers.get(key);
    if (subs) {
      for (const cb of subs) {
        cb(value);
      }
    }
  }
}

export const configService = new ConfigServiceImpl();
