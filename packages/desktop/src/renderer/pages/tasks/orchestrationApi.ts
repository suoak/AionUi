/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Typed HTTP and SSE client for orchestration runs.
 *
 * Core does not expose these orchestration routes yet. The default contract
 * addresses runs by run id under /api/orchestration-runs/{run_id}; the
 * 'task-session' scope follows the task-domain routes described in
 * docs/plans/workmate-orchestration-and-perf-roadmap.md. Responses are either
 * a bare OrchestrationRunState or Core's { success, data } envelope.
 */

import { getBackendAuthHeaders } from '@/common/adapter/backendAuth';
import { getBaseUrl } from '@/common/adapter/httpBridge';
import { refreshSession } from '@/common/adapter/sessionRefresh';
import {
  ORCHESTRATION_EVENT_TYPES,
  isOrchestrationEvent,
  isOrchestrationStreamRunState,
  type OrchestrationEvent,
  type OrchestrationStreamRunState,
} from './orchestrationEvents.types';

export class OrchestrationApiError extends Error {
  /** HTTP status, or 0 when no HTTP response was received. */
  readonly status: number;
  readonly code?: string;
  readonly details?: unknown;

  constructor(params: { status: number; message: string; code?: string; details?: unknown; cause?: unknown }) {
    super(params.message);
    this.name = 'OrchestrationApiError';
    this.status = params.status;
    this.code = params.code;
    this.details = params.details;
    if (params.cause !== undefined) {
      Object.defineProperty(this, 'cause', { value: params.cause, configurable: true, writable: true });
    }
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export type OrchestrationApiTransport = (url: string, init: RequestInit) => Promise<Response>;

export type OrchestrationEventFrame = { readonly data?: unknown };
export type OrchestrationEventFrameListener = (frame: OrchestrationEventFrame) => void;

/** EventSource-compatible interface used by custom event stream factories. */
export type OrchestrationEventSource = {
  addEventListener(type: string, listener: OrchestrationEventFrameListener): void;
  removeEventListener(type: string, listener: OrchestrationEventFrameListener): void;
  close(): void;
};

export type OrchestrationEventSourceInit = {
  withCredentials?: boolean;
};

export type OrchestrationEventSourceFactory = (
  url: string,
  init?: OrchestrationEventSourceInit
) => OrchestrationEventSource | EventSource;

export type OrchestrationEventSubscriber = (onEvent: (event: OrchestrationEvent) => void) => () => void;

/** 'run' addresses /api/orchestration-runs/{id}; 'task-session' addresses /api/task-sessions/{id}/orchestration. */
export type OrchestrationRouteScope = 'run' | 'task-session';

export type OrchestrationApiClientOptions = {
  /** Full request transport. Takes precedence over fetchImpl. */
  transport?: OrchestrationApiTransport;
  /** Fixed backend base URL; defaults to the app's current Core URL, resolved per request. */
  baseUrl?: string;
  fetchImpl?: (url: string, init: RequestInit) => Promise<Response>;
  eventSourceFactory?: OrchestrationEventSourceFactory;
  /** Additional headers, evaluated for every request when supplied as a function. */
  headers?: Record<string, string> | (() => Record<string, string> | Promise<Record<string, string>>);
  routeScope?: OrchestrationRouteScope;
  /** Send cookies with cross-origin SSE connections. */
  withCredentials?: boolean;
  /** Notified of SSE connection errors. The browser keeps its normal reconnection behavior. */
  onEventSourceError?: (error: OrchestrationApiError) => void;
};

export type OrchestrationApiClient = {
  fetchSnapshot(runId: string, signal?: AbortSignal): Promise<OrchestrationStreamRunState>;
  approvePlan(runId: string, signal?: AbortSignal): Promise<OrchestrationStreamRunState>;
  approveDecisionGate(
    runId: string,
    stepId: string,
    note?: string,
    signal?: AbortSignal
  ): Promise<OrchestrationStreamRunState>;
  rejectDecisionGate(
    runId: string,
    stepId: string,
    reason?: string,
    signal?: AbortSignal
  ): Promise<OrchestrationStreamRunState>;
  cancelRun(runId: string, signal?: AbortSignal): Promise<OrchestrationStreamRunState>;
  createEventSubscriber(runId: string): OrchestrationEventSubscriber;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function encodeId(id: string, label: string): string {
  // URL parsers normalize dot segments, which would change the target resource.
  if (!id || id === '.' || id === '..') {
    throw new OrchestrationApiError({
      status: 0,
      code: 'INVALID_ID',
      message: 'Invalid orchestration ' + label,
    });
  }
  try {
    return encodeURIComponent(id);
  } catch (cause) {
    throw new OrchestrationApiError({
      status: 0,
      code: 'INVALID_ID',
      message: 'Invalid orchestration ' + label,
      cause,
    });
  }
}

const trimBase = (base: string): string => base.replace(/\/+$/, '');

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'AbortError'
  );
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    if (signal.reason !== undefined) {
      throw signal.reason;
    }
    throw new DOMException('The operation was aborted.', 'AbortError');
  }
}

function transportError(error: unknown, signal?: AbortSignal): unknown {
  if (error instanceof OrchestrationApiError) return error;
  if (isAbortError(error)) return error;
  if (signal?.aborted) return signal.reason !== undefined ? signal.reason : error;
  return new OrchestrationApiError({
    status: 0,
    code: 'NETWORK_ERROR',
    message: error instanceof Error ? error.message : 'Orchestration request failed',
    cause: error,
  });
}

function responseError(status: number, statusText: string, body: unknown): OrchestrationApiError {
  let code: string | undefined;
  let message = '';
  let details: unknown;
  if (isRecord(body)) {
    if (typeof body.code === 'string' && body.code) code = body.code;
    if (typeof body.error === 'string') {
      message = body.error;
    } else if (isRecord(body.error)) {
      if (!code && typeof body.error.code === 'string') code = body.error.code;
      if (typeof body.error.message === 'string') message = body.error.message;
    }
    if (!message && typeof body.message === 'string') message = body.message;
    details = body.details;
  } else if (typeof body === 'string') {
    message = body.trim();
  }
  return new OrchestrationApiError({
    status,
    code,
    message: message || statusText || 'Orchestration request failed (' + status + ')',
    details,
  });
}

function setHeader(headers: Record<string, string>, name: string, value: string): void {
  const lower = name.toLowerCase();
  for (const existing of Object.keys(headers)) {
    if (existing.toLowerCase() === lower) delete headers[existing];
  }
  headers[name] = value;
}

function defaultEventSourceFactory(url: string, init?: OrchestrationEventSourceInit): EventSource {
  if (typeof globalThis.EventSource !== 'function') {
    throw new OrchestrationApiError({
      status: 0,
      code: 'SSE_UNAVAILABLE',
      message: 'EventSource is not available in this environment',
    });
  }
  return init ? new globalThis.EventSource(url, init) : new globalThis.EventSource(url);
}

/** Adapts both native EventSource instances and custom implementations. */
function adaptEventSource(source: OrchestrationEventSource | EventSource): OrchestrationEventSource {
  if (typeof globalThis.EventSource === 'function' && source instanceof globalThis.EventSource) {
    const native = source;
    const wrappers = new Map<OrchestrationEventFrameListener, Map<string, EventListener>>();
    return {
      addEventListener: (type, listener) => {
        const wrapper: EventListener = (event) => {
          listener(event as MessageEvent);
        };
        let byType = wrappers.get(listener);
        if (!byType) {
          byType = new Map();
          wrappers.set(listener, byType);
        }
        byType.set(type, wrapper);
        native.addEventListener(type, wrapper);
      },
      removeEventListener: (type, listener) => {
        const wrapper = wrappers.get(listener)?.get(type);
        if (wrapper) {
          native.removeEventListener(type, wrapper);
          wrappers.get(listener)?.delete(type);
        }
      },
      close: () => {
        native.close();
      },
    };
  }
  return source as OrchestrationEventSource;
}

const defaultFetch: OrchestrationApiTransport = (url, init) => globalThis.fetch(url, init);

/** Creates an orchestration API client. No request or subscription starts until a method is called. */
export function createOrchestrationApiClient(options: OrchestrationApiClientOptions = {}): OrchestrationApiClient {
  const routeScope = options.routeScope ?? 'run';
  const transport = options.transport ?? options.fetchImpl ?? defaultFetch;
  const usesDefaultTransport = !options.transport && !options.fetchImpl;
  const eventSourceFactory = options.eventSourceFactory ?? defaultEventSourceFactory;

  const currentBase = (): string => trimBase(options.baseUrl ?? getBaseUrl());
  const isAppBackend = (base: string): boolean => base === trimBase(getBaseUrl());

  function runPath(runId: string): string {
    const id = encodeId(runId, 'run id');
    return routeScope === 'task-session'
      ? '/api/task-sessions/' + id + '/orchestration'
      : '/api/orchestration-runs/' + id;
  }

  function gatePath(runId: string, stepId: string, action: 'approve' | 'reject'): string {
    return runPath(runId) + '/steps/' + encodeId(stepId, 'step id') + '/gate/' + action;
  }

  async function request(
    buildPath: () => string,
    method: 'GET' | 'POST',
    body: Record<string, string> | undefined,
    signal?: AbortSignal
  ): Promise<OrchestrationStreamRunState> {
    const path = buildPath();
    throwIfAborted(signal);
    const base = currentBase();
    const url = base + path;
    const appBackend = isAppBackend(base);

    const send = async (): Promise<Response> => {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      const extra = typeof options.headers === 'function' ? await options.headers() : options.headers;
      if (extra) {
        for (const [name, value] of Object.entries(extra)) setHeader(headers, name, value);
      }
      // Never forward the app's backend credentials to a different server.
      if (appBackend) {
        for (const [name, value] of Object.entries(getBackendAuthHeaders())) setHeader(headers, name, value);
      }
      throwIfAborted(signal);
      const init: RequestInit = { method, headers };
      if (body !== undefined) init.body = JSON.stringify(body);
      if (signal) init.signal = signal;
      return transport(url, init);
    };

    let response: Response;
    let raw: string;
    try {
      response = await send();
      if (response.status === 401 && usesDefaultTransport && options.baseUrl === undefined) {
        const refreshed = await refreshSession();
        if (refreshed) {
          throwIfAborted(signal);
          response = await send();
        }
      }
      raw = await response.text();
      throwIfAborted(signal);
    } catch (error) {
      throw transportError(error, signal);
    }

    let payload: unknown;
    let parsed = false;
    try {
      payload = JSON.parse(raw) as unknown;
      parsed = true;
    } catch {
      payload = raw;
    }

    if (!response.ok) {
      throw responseError(response.status, response.statusText, payload);
    }
    if (!parsed) {
      throw new OrchestrationApiError({
        status: response.status,
        code: 'INVALID_RESPONSE',
        message: 'Invalid orchestration run snapshot',
      });
    }

    if (isRecord(payload) && payload.success === false) {
      throw responseError(response.status, response.statusText, payload);
    }

    let snapshot = payload;
    if (!isOrchestrationStreamRunState(snapshot) && isRecord(payload) && 'data' in payload) {
      snapshot = payload.data;
    }
    if (!isOrchestrationStreamRunState(snapshot)) {
      throw new OrchestrationApiError({
        status: response.status,
        code: 'INVALID_RESPONSE',
        message: 'Invalid orchestration run snapshot',
      });
    }
    return snapshot;
  }

  return {
    fetchSnapshot: (runId, signal) => request(() => runPath(runId), 'GET', undefined, signal),
    approvePlan: (runId, signal) => request(() => runPath(runId) + '/approve', 'POST', {}, signal),
    approveDecisionGate: (runId, stepId, note, signal) =>
      request(() => gatePath(runId, stepId, 'approve'), 'POST', note === undefined ? {} : { note }, signal),
    rejectDecisionGate: (runId, stepId, reason, signal) =>
      request(() => gatePath(runId, stepId, 'reject'), 'POST', reason === undefined ? {} : { reason }, signal),
    cancelRun: (runId, signal) => request(() => runPath(runId) + '/cancel', 'POST', {}, signal),

    createEventSubscriber: (runId) => {
      const path = runPath(runId) + '/events';
      return (onEvent) => {
        const url = currentBase() + path;
        const source = adaptEventSource(
          eventSourceFactory(
            url,
            options.withCredentials === undefined ? undefined : { withCredentials: options.withCredentials }
          )
        );
        let closed = false;
        const registrations: Array<[string, OrchestrationEventFrameListener]> = [];

        const register = (type: string, listener: OrchestrationEventFrameListener): void => {
          registrations.push([type, listener]);
          source.addEventListener(type, listener);
        };

        const close = (): void => {
          if (closed) return;
          closed = true;
          for (const [type, listener] of registrations) {
            try {
              source.removeEventListener(type, listener);
            } catch {
              // Still close the connection if removing a listener fails.
            }
          }
          registrations.length = 0;
          source.close();
        };

        const handleFrame = (name: string, frame: OrchestrationEventFrame): void => {
          if (closed || typeof frame.data !== 'string') return;
          let payload: unknown;
          try {
            payload = JSON.parse(frame.data) as unknown;
          } catch {
            return;
          }
          if (!isOrchestrationEvent(payload)) return;
          if (name !== 'message' && payload.type !== name) return;
          onEvent(payload);
        };

        try {
          register('message', (frame) => handleFrame('message', frame));
          for (const type of ORCHESTRATION_EVENT_TYPES) {
            register(type, (frame) => handleFrame(type, frame));
          }
          const onError = options.onEventSourceError;
          if (onError) {
            register('error', () => {
              if (closed) return;
              onError(
                new OrchestrationApiError({
                  status: 0,
                  code: 'SSE_ERROR',
                  message: 'Orchestration event stream connection error',
                })
              );
            });
          }
        } catch (error) {
          close();
          throw error;
        }

        return close;
      };
    },
  };
}
