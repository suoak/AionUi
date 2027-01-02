/**
 * HTTP/WS bridge factory — drop-in replacement for bridge.buildProvider / bridge.buildEmitter
 * that routes calls to aioncore via REST API and WebSocket.
 *
 * Exported helpers produce objects with the same shape as the local IPC bridge,
 * so existing renderer code works without changes.
 */

import { getBackendAuthHeaders } from './backendAuth';
import {
  applyResumeComplete,
  buildResumeMessage,
  createSessionCursorStore,
  cursorFromEnvelope,
  type EventCursorStore,
} from './eventResumeCursor';
import { refreshSession, WS_CLOSE_POLICY_VIOLATION } from './sessionRefresh';

// ---------------------------------------------------------------------------
// Base URL
// ---------------------------------------------------------------------------

declare global {
  interface Window {
    __backendPort?: number;
  }
}

/**
 * Resolve the backend port, honoring both renderer and main-process contexts.
 *
 * - Renderer (Electron): the preload bridge writes `window.__backendPort` before
 *   the first HTTP call, so reading from window is authoritative.
 * - Renderer (WebUI browser): no preload, so `window.__backendPort` is missing.
 *   Requests must go to the same origin that served the page; web-host's
 *   static-server reverse-proxies `/api/*` and upgrades `/ws` to the backend
 *   port. See getBaseUrl / getWsUrl below for the WebUI branch.
 * - Main process: `window` is undefined. `src/index.ts` writes the port to
 *   `globalThis.__backendPort` immediately after `backendManager.start()`
 *   resolves, so any main-process ipcBridge caller (e.g. the one-shot
 *   assistant migration hook) hits the correct port.
 * - Fallback `13400` only applies when neither is initialized — the request
 *   will still fail cleanly with ECONNREFUSED rather than masking the bug.
 */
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

function getBackendPort(): number {
  const rendererPort = resolveRendererBackendPort();
  if (rendererPort > 0) {
    return rendererPort;
  }
  const g = globalThis as typeof globalThis & { __backendPort?: number };
  return g.__backendPort ?? 13400;
}

/**
 * WebUI (browser) mode: no Electron preload, so neither
 * `window.__backendStartupBridge` nor `window.__backendPort` is injected. Use same-origin URLs; web-host's
 * static-server handles the reverse proxy / WS upgrade to the backend.
 */
function isWebUiBrowserMode(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof document !== 'undefined' &&
    !isElectronDesktopRenderer() &&
    !resolveRendererBackendPort()
  );
}

export function getBaseUrl(): string {
  if (isWebUiBrowserMode()) {
    // Same-origin: calls like fetch(`${baseUrl}/api/foo`) resolve to `/api/foo`
    // on whatever host the page was served from.
    return '';
  }
  return `http://127.0.0.1:${getBackendPort()}`;
}

function getWsUrl(): string {
  if (isWebUiBrowserMode()) {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }
  return `ws://127.0.0.1:${getBackendPort()}/ws`;
}

/**
 * Desktop startup opens the window before aioncore reports its port, and the
 * contextBridge snapshot `window.__backendPort` stays 0 for the page lifetime.
 * Early callers (e.g. the i18n languageChanged subscription opens the realtime
 * socket at module load) must wait for the live port instead of dialing
 * 127.0.0.1:0. Resolves immediately outside Electron desktop mode, once the
 * port is known, or when startup has already failed for a fatal reason.
 */
async function waitForDesktopBackendPort(): Promise<void> {
  if (typeof window === 'undefined' || !isElectronDesktopRenderer()) return;
  if (resolveRendererBackendPort() > 0) return;
  const bridge = window.__backendStartupBridge;
  if (!bridge?.whenPortReady) return;
  const state = bridge.getState?.();
  if (state && state.reason !== 'backend_startup_pending_slow') return;
  await new Promise<void>((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let unsubscribe: (() => void) | undefined;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      unsubscribe?.();
      resolve();
    };
    timer = setTimeout(finish, DESKTOP_PORT_WAIT_TIMEOUT_MS);
    unsubscribe = bridge.subscribe?.((next) => {
      // Fatal startup failure: stop waiting so the request fails honestly.
      if (next && next.reason !== 'backend_startup_pending_slow') finish();
    });
    if (settled) unsubscribe?.();
    bridge.whenPortReady!().then(finish, finish);
  });
}

const DESKTOP_PORT_WAIT_TIMEOUT_MS = 60_000;

// ---------------------------------------------------------------------------
// Structured backend error
// ---------------------------------------------------------------------------

/**
 * Error thrown by `httpRequest` when the backend returns a non-2xx response.
 * Carries the structured error envelope (`success: false, error, code`) so
 * callers can branch on `code` without parsing the stringified message.
 *
 * @example
 *   try { await ipcBridge.conversation.sendMessage.invoke(...); }
 *   catch (e) {
 *     if (isBackendHttpError(e) && e.code === 'CONVERSATION_ARCHIVED') { ... }
 *   }
 */
export class BackendHttpError extends Error {
  readonly status: number;
  /** Machine-readable error code from the backend `ErrorResponse.code`, or `''` when parse failed. */
  readonly code: string;
  /** Backend-provided human message from `ErrorResponse.error`, or the raw body when parse failed. */
  readonly backendMessage: string;
  /** Structured backend metadata from `ErrorResponse.details`, when present. */
  readonly details: unknown;
  /** Raw parsed body (object on JSON response, string on text/non-JSON). */
  readonly body: unknown;

  constructor(params: { method: string; path: string; status: number; body: unknown }) {
    const { method, path, status, body } = params;
    let code = '';
    let backendMessage = '';
    let details: unknown;
    if (body && typeof body === 'object') {
      const b = body as { code?: unknown; error?: unknown; details?: unknown };
      if (typeof b.code === 'string') code = b.code;
      if (typeof b.error === 'string') backendMessage = b.error;
      details = b.details;
    } else if (typeof body === 'string') {
      backendMessage = body;
    }
    super(`Backend ${method} ${path} failed (${status}): ${JSON.stringify(body)}`);
    this.name = 'BackendHttpError';
    this.status = status;
    this.code = code;
    this.backendMessage = backendMessage;
    this.details = details;
    this.body = body;
  }
}

export function isBackendHttpError(error: unknown): error is BackendHttpError {
  // Prefer instanceof — fast path in production/bundled contexts.
  if (error instanceof BackendHttpError) return true;
  // Fallback: vite-dev HMR can split the module across chunks, breaking
  // instanceof. Detect by duck-typing on the shape produced by our
  // constructor.
  if (
    error &&
    typeof error === 'object' &&
    'name' in error &&
    (error as { name: unknown }).name === 'BackendHttpError' &&
    'status' in error &&
    typeof (error as { status: unknown }).status === 'number' &&
    'code' in error &&
    typeof (error as { code: unknown }).code === 'string'
  ) {
    return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// HTTP request helper
// ---------------------------------------------------------------------------

/**
 * Per-request overrides for `httpRequest`.
 *
 * `silentStatuses` lets known-soft failures (e.g. a runtime-scoped lookup
 * returning 404 before the agent has attached) skip the noisy `console.error`
 * and the Sentry breadcrumb that comes with it. The error is still thrown so
 * the caller's existing try/catch keeps working.
 */
export type HttpRequestOptions = {
  silentStatuses?: number[];
  /** Extra request headers merged on top of the default `Content-Type`. */
  headers?: Record<string, string>;
  /** `text`: resolve with the raw response body (e.g. a CSV export) instead of unwrapped JSON. */
  responseType?: 'json' | 'text';
};

const SENSITIVE_LOG_KEY_PATTERN = /api[_-]?key|authorization|auth[_-]?token|access[_-]?token|refresh[_-]?token|secret/i;

function redactForLog(value: unknown, depth = 0): unknown {
  if (depth > 8 || value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactForLog(item, depth + 1));
  }

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, entry]) => [
      key,
      SENSITIVE_LOG_KEY_PATTERN.test(key) ? '[REDACTED]' : redactForLog(entry, depth + 1),
    ])
  );
}

const REFRESH_ENDPOINT = '/api/auth/refresh';

/**
 * Paths where a 401 is a genuine credential decision rather than an expired
 * session — refreshing and replaying them would be recursive or nonsensical.
 */
function isAuthEndpoint(path: string): boolean {
  return path.startsWith(REFRESH_ENDPOINT) || path === '/login' || path === '/logout';
}

/**
 * Resolve the Core CSRF double-submit token for the current context.
 *
 * The open-source WebUI removed its CSRF layer with the legacy webserver (M6);
 * a double-submit scheme is slated to return in M7. Until then this is a stub
 * that reports "no token available", so the shared session-refresh primitive
 * (`sessionRefresh.ts`) attaches no `x-csrf-token` header and the backend —
 * which enforces no CSRF check here — accepts the request unchanged.
 *
 * It exists as the single seam every state-changing request would call for its
 * token, so restoring CSRF in M7 (and the aionpro superset, whose backend does
 * enforce the double-submit check) only swaps this body — no caller changes.
 *
 * Returns '' — always, for now.
 */
export function resolveCoreCsrfToken(): string {
  return '';
}

function sendHttpRequest(
  method: string,
  path: string,
  headers: Record<string, string>,
  body?: unknown
): Promise<Response> {
  const url = `${getBaseUrl()}${path}`;
  return fetch(url, {
    method,
    // Main-process calls carry the launcher's local secret; in the renderer
    // this is empty and the main process's webRequest hook authenticates.
    headers: { ...headers, ...getBackendAuthHeaders() },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

export async function httpRequest<T>(
  method: string,
  path: string,
  body?: unknown,
  options?: HttpRequestOptions
): Promise<T> {
  const headers: Record<string, string> = {};

  await waitForDesktopBackendPort();

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (options?.headers) {
    Object.assign(headers, options.headers);
  }

  console.debug(
    `[httpBridge] ${method} ${path}`,
    body !== undefined ? JSON.stringify(redactForLog(body)).slice(0, 500) : '(no body)'
  );

  let response = await sendHttpRequest(method, path, headers, body);

  // Expired access cookie → 401. Attempt one silent session refresh, then replay
  // the original request — the WebUI half of the #4124 fix. refreshSession() is a
  // no-op outside browser mode and single-flights concurrent 401s into one POST.
  // The auth endpoints themselves are skipped to avoid recursion.
  if (response.status === 401 && !isAuthEndpoint(path)) {
    console.debug(`[httpBridge] ${method} ${path} → 401, attempting session refresh`);
    const refreshed = await refreshSession();
    if (refreshed) {
      console.debug(`[httpBridge] session refreshed, replaying ${method} ${path}`);
      response = await sendHttpRequest(method, path, headers, body);
    }
  }

  if (!response.ok) {
    // Response body can only be consumed once — read as text, then try JSON
    const rawText = await response.text().catch(() => '');
    let errorBody: unknown;
    try {
      errorBody = JSON.parse(rawText);
    } catch {
      errorBody = rawText;
    }
    if (options?.silentStatuses?.includes(response.status)) {
      console.debug(`[httpBridge] ${method} ${path} → ${response.status} (silenced)`, errorBody);
    } else {
      console.error(`[httpBridge] ${method} ${path} → ${response.status}`, errorBody);
    }
    throw new BackendHttpError({ method, path, status: response.status, body: errorBody });
  }

  console.debug(`[httpBridge] ${method} ${path} → ${response.status} OK`);

  if (options?.responseType === 'text') {
    return (await response.text()) as T;
  }

  const contentType = response.headers.get('Content-Type');
  if (!contentType?.includes('application/json')) {
    return undefined as T;
  }

  const json = await response.json();
  // Backend wraps in { success, data, ... } — unwrap when present
  if (json && typeof json === 'object' && 'data' in json) {
    return json.data as T;
  }
  return json as T;
}

// ---------------------------------------------------------------------------
// Provider factories (same shape as bridge.buildProvider)
// ---------------------------------------------------------------------------

type ProviderLike<Data, Params> = {
  provider: (handler: (params: Params) => Promise<Data>) => void;
  invoke: Params extends undefined ? () => Promise<Data> : (params: Params) => Promise<Data>;
};

export function withResponseMap<Raw, Mapped, Params>(
  inner: ProviderLike<Raw, Params>,
  map: (data: Raw) => Mapped
): ProviderLike<Mapped, Params> {
  return {
    provider: () => {},
    invoke: (async (params?: Params) => {
      const raw = await (inner.invoke as (p?: Params) => Promise<Raw>)(params);
      return map(raw);
    }) as ProviderLike<Mapped, Params>['invoke'],
  };
}

export function httpGet<Data, Params = undefined>(
  path: string | ((params: Params) => string),
  options?: HttpRequestOptions
): ProviderLike<Data, Params> {
  return {
    provider: () => {},
    invoke: (async (params?: Params) => {
      const resolvedPath = typeof path === 'function' ? path(params!) : path;
      return httpRequest<Data>('GET', resolvedPath, undefined, options);
    }) as ProviderLike<Data, Params>['invoke'],
  };
}

export function httpPost<Data, Params = undefined>(
  path: string | ((params: Params) => string),
  mapBody?: (params: Params) => unknown
): ProviderLike<Data, Params> {
  return {
    provider: () => {},
    invoke: (async (params?: Params) => {
      const resolvedPath = typeof path === 'function' ? path(params!) : path;
      const body = mapBody ? mapBody(params!) : params;
      return httpRequest<Data>('POST', resolvedPath, body);
    }) as ProviderLike<Data, Params>['invoke'],
  };
}

export function httpPut<Data, Params = undefined>(
  path: string | ((params: Params) => string),
  mapBody?: (params: Params) => unknown,
  mapHeaders?: (params: Params) => Record<string, string> | undefined
): ProviderLike<Data, Params> {
  return {
    provider: () => {},
    invoke: (async (params?: Params) => {
      const resolvedPath = typeof path === 'function' ? path(params!) : path;
      const body = mapBody ? mapBody(params!) : params;
      const headers = mapHeaders ? mapHeaders(params!) : undefined;
      return httpRequest<Data>('PUT', resolvedPath, body, headers ? { headers } : undefined);
    }) as ProviderLike<Data, Params>['invoke'],
  };
}

export function httpPatch<Data, Params = undefined>(
  path: string | ((params: Params) => string),
  mapBody?: (params: Params) => unknown,
  options?: HttpRequestOptions
): ProviderLike<Data, Params> {
  return {
    provider: () => {},
    invoke: (async (params?: Params) => {
      const resolvedPath = typeof path === 'function' ? path(params!) : path;
      const body = mapBody ? mapBody(params!) : params;
      return httpRequest<Data>('PATCH', resolvedPath, body, options);
    }) as ProviderLike<Data, Params>['invoke'],
  };
}

export function httpDelete<Data, Params = undefined>(
  path: string | ((params: Params) => string)
): ProviderLike<Data, Params> {
  return {
    provider: () => {},
    invoke: (async (params?: Params) => {
      const resolvedPath = typeof path === 'function' ? path(params!) : path;
      return httpRequest<Data>('DELETE', resolvedPath);
    }) as ProviderLike<Data, Params>['invoke'],
  };
}

/**
 * Stub provider for features not yet implemented in the backend.
 * Returns a sensible default value and logs a warning.
 */
export function stubProvider<Data, Params = undefined>(name: string, defaultValue: Data): ProviderLike<Data, Params> {
  return {
    provider: () => {},
    invoke: (async (_params?: Params) => {
      console.warn(`[httpBridge] stub: ${name} not yet implemented in backend`);
      return defaultValue;
    }) as ProviderLike<Data, Params>['invoke'],
  };
}

// ---------------------------------------------------------------------------
// WebSocket singleton
// ---------------------------------------------------------------------------

type WsCallback = (data: unknown) => void;
const REALTIME_RECONNECTED_EVENT = 'realtime.reconnected';
const wsListeners = new Map<string, Set<WsCallback>>();
let ws: WebSocket | null = null;
let wsReconnectTimer: ReturnType<typeof setTimeout> | null = null;
let wsReconnectAttempt = 0;
let wsHasOpened = false;
/** E14: last Host EventCursor for reconnect resume (session-scoped). */
const eventCursorStore: EventCursorStore = createSessionCursorStore();

function dispatchWsEvent(eventName: string, payload: unknown): void {
  const handlers = wsListeners.get(eventName);
  if (!handlers) return;
  for (const handler of handlers) {
    try {
      handler(payload);
    } catch {
      /* never crash listener */
    }
  }
}

let wsPortWaitPending = false;

function ensureWs(): void {
  if (typeof window === 'undefined') {
    console.debug('[ensureWs] skipped: no window');
    return;
  }
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
    console.debug('[ensureWs] skipped: already open/connecting, readyState=', ws.readyState);
    return;
  }

  // The window can open before aioncore reports its port. Dialing
  // ws://127.0.0.1:0 would only fail and back off; wait for the live port once.
  if (
    isElectronDesktopRenderer() &&
    resolveRendererBackendPort() === 0 &&
    window.__backendStartupBridge?.whenPortReady
  ) {
    if (!wsPortWaitPending) {
      wsPortWaitPending = true;
      void waitForDesktopBackendPort().finally(() => {
        wsPortWaitPending = false;
        if (resolveRendererBackendPort() > 0) ensureWs();
      });
    }
    return;
  }

  const url = getWsUrl();
  console.debug('[ensureWs] connecting to', url);
  try {
    ws = new WebSocket(url);
  } catch (e) {
    console.error('[ensureWs] WebSocket constructor threw:', e);
    scheduleWsReconnect();
    return;
  }

  const current = ws;

  current.addEventListener('open', () => {
    console.debug('[ensureWs] CONNECTED');
    const isReconnect = wsHasOpened;
    wsHasOpened = true;
    wsReconnectAttempt = 0;
    // E14: ask Host to replay retained live events after our last cursor.
    try {
      current.send(JSON.stringify(buildResumeMessage(eventCursorStore.get())));
    } catch (e) {
      console.error('[ensureWs] resume send failed:', e);
    }
    if (isReconnect) {
      dispatchWsEvent(REALTIME_RECONNECTED_EVENT, { timestamp: Date.now() });
    }
  });

  current.addEventListener('close', (e) => {
    console.debug('[ensureWs] CLOSED code=' + e.code + ' reason=' + e.reason);
    if (ws === current) ws = null;
    if (e.code === WS_CLOSE_POLICY_VIOLATION) {
      // Auth policy violation (expired/missing session). Blindly reconnecting with
      // the same dead cookie is the #4124 loop — refresh once and only reconnect if
      // it succeeds. On failure the realtime stream stays down until re-auth;
      // browser.ts's bridge socket drives the /login redirect.
      void handleWsAuthClose();
      return;
    }
    scheduleWsReconnect();
  });

  current.addEventListener('error', (e) => {
    console.error('[ensureWs] ERROR', e);
    current.close();
  });

  current.addEventListener('message', (event: MessageEvent) => {
    try {
      const msg = JSON.parse(event.data as string) as {
        name?: string;
        event?: string;
        data?: unknown;
        payload?: unknown;
        cursor?: unknown;
      };
      const eventName = msg.name ?? msg.event;
      const payload = msg.data ?? msg.payload;
      const cursor = cursorFromEnvelope(msg);
      if (cursor) {
        eventCursorStore.note(cursor);
      }
      if (eventName === 'resume.complete') {
        applyResumeComplete(eventCursorStore, payload, cursor);
      }
      console.debug('[WS:msg]', eventName, JSON.stringify(payload).slice(0, 200));
      if (eventName) {
        dispatchWsEvent(eventName, payload);
      }
    } catch {
      // ignore non-JSON
    }
  });
}

function scheduleWsReconnect(): void {
  if (wsReconnectTimer) return;
  const delay = Math.min(1000 * Math.pow(2, wsReconnectAttempt), 30000);
  wsReconnectAttempt++;
  wsReconnectTimer = setTimeout(() => {
    wsReconnectTimer = null;
    ensureWs();
  }, delay);
}

/**
 * Handle a realtime socket closed for auth policy violation (code 1008): attempt
 * one shared session refresh, then reconnect only if the session was renewed.
 * A failed refresh means the session is truly dead — we stop rather than loop.
 */
async function handleWsAuthClose(): Promise<void> {
  const refreshed = await refreshSession();
  if (refreshed) {
    wsReconnectAttempt = 0;
    ensureWs();
  }
}

/**
 * Send an outbound frame over the shared WS singleton, wrapped in the realtime
 * envelope `{ name, data }` (backend routes by `name`; the fs monitor uses
 * `name === "fs"`, see stage-1 protocol.md v3).
 *
 * Ordered-stream semantics: if the socket is not OPEN the frame is **dropped**
 * (never buffered). The caller re-declares full state on reconnect (the monitor
 * client zeroes `current` and re-subscribes via `realtime.reconnected`), so a
 * dropped outbound never leaves an undetectable gap. Returns `true` when the
 * frame was handed to the socket.
 */
export function wsSend(name: string, data: unknown): boolean {
  ensureWs();
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    return false;
  }
  try {
    ws.send(JSON.stringify({ name, data }));
    return true;
  } catch (e) {
    console.error('[wsSend] send failed:', e);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Emitter factory (same shape as bridge.buildEmitter)
// ---------------------------------------------------------------------------

type EmitterLike<Params> = {
  on: (callback: Params extends undefined ? () => void : (params: Params) => void) => () => void;
  emit: Params extends undefined ? () => void : (params: Params) => void;
};

export function wsEmitter<Params = undefined>(eventName: string): EmitterLike<Params> {
  return {
    on: (callback: (params: Params) => void) => {
      ensureWs();
      if (!wsListeners.has(eventName)) {
        wsListeners.set(eventName, new Set());
      }
      const cb = callback as WsCallback;
      wsListeners.get(eventName)!.add(cb);
      return () => {
        wsListeners.get(eventName)?.delete(cb);
      };
    },
    emit: (() => {}) as EmitterLike<Params>['emit'],
  };
}

export function wsMappedEmitter<Params = undefined>(
  eventName: string,
  transform: (raw: unknown) => Params
): EmitterLike<Params> {
  const inner = wsEmitter<unknown>(eventName);
  return {
    on: (callback: (params: Params) => void) => {
      return inner.on((raw) => {
        callback(transform(raw));
      });
    },
    emit: (() => {}) as EmitterLike<Params>['emit'],
  };
}

/**
 * Stub emitter for events not yet implemented in the backend.
 */
export function stubEmitter<Params = undefined>(_name: string): EmitterLike<Params> {
  return {
    on: () => () => {},
    emit: (() => {}) as EmitterLike<Params>['emit'],
  };
}
