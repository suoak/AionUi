/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  OrchestrationApiError,
  createOrchestrationApiClient,
  type OrchestrationApiClient,
  type OrchestrationEventFrameListener,
  type OrchestrationEventSourceInit,
} from '@/renderer/pages/tasks/orchestrationApi';
import {
  ORCHESTRATION_EVENT_TYPES,
  type OrchestrationEvent,
  type OrchestrationStreamRunState,
} from '@/renderer/pages/tasks/orchestrationEvents.types';
import { useOrchestrationStream } from '@/renderer/pages/tasks/useOrchestrationStream';

const auth = vi.hoisted(() => ({
  headers: {} as Record<string, string>,
  refresh: vi.fn<() => Promise<boolean>>(),
}));

vi.mock('@/common/adapter/backendAuth', () => ({
  getBackendAuthHeaders: () => ({ ...auth.headers }),
}));
vi.mock('@/common/adapter/sessionRefresh', () => ({
  refreshSession: () => auth.refresh(),
}));

const BASE = 'http://core.test';
const RUN = 'run/1 ?#中文';
const STEP = 'step/2?&=%';
const RUN_PATH = BASE + '/api/orchestration-runs/' + encodeURIComponent(RUN);
const GATE_PATH = RUN_PATH + '/steps/' + encodeURIComponent(STEP) + '/gate';

function makeState(overrides: Partial<OrchestrationStreamRunState> = {}): OrchestrationStreamRunState {
  return {
    plan: {
      goal: 'Ship the report',
      summary: '',
      steps: [
        {
          id: 'a',
          title: 'Draft',
          description: '',
          depends_on: [],
          risk_level: 'low',
          requires_decision_gate: false,
          estimated_kind: 'work',
          workspace: 'read_only',
          acceptance: [],
        },
      ],
      waves: [{ wave_index: 0, step_ids: ['a'] }],
      gates: [],
      max_parallel: 2,
      risks: [],
      requires_plan_review: true,
      high_risk_step_ids: [],
    },
    status: 'awaiting_plan_approval',
    plan_approved: false,
    steps: { a: { step_id: 'a', status: 'pending', gate_approved: false, attempt: 0 } },
    replan_count: 0,
    max_replans: 2,
    ...overrides,
  };
}

const events: Record<OrchestrationEvent['type'], OrchestrationEvent> = {
  plan_approved: { type: 'plan_approved', replan_count: 0 },
  run_status_changed: { type: 'run_status_changed', from: 'awaiting_plan_approval', to: 'running' },
  step_status_changed: { type: 'step_status_changed', step_id: 'a', from: 'pending', to: 'running', attempt: 1 },
  decision_gate_opened: { type: 'decision_gate_opened', step_id: 'a', title: 'Draft' },
  decision_gate_resolved: { type: 'decision_gate_resolved', step_id: 'a', approved: true },
  replan_applied: {
    type: 'replan_applied',
    replan_count: 1,
    remaining_replans: 1,
    preserved_step_ids: [],
    reset_or_added_step_ids: ['a'],
    removed_step_ids: [],
    requires_plan_approval: false,
  },
  run_finished: { type: 'run_finished', status: 'completed', succeeded_step_ids: ['a'], failed_step_ids: [] },
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

class FakeEventSource {
  static instances: FakeEventSource[] = [];
  readonly listeners = new Map<string, Set<OrchestrationEventFrameListener>>();
  readonly retained = new Map<string, OrchestrationEventFrameListener[]>();
  closed = false;
  closeCount = 0;

  constructor(
    readonly url: string,
    readonly init?: OrchestrationEventSourceInit
  ) {
    FakeEventSource.instances.push(this);
  }

  addEventListener(type: string, listener: OrchestrationEventFrameListener): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener);
    this.retained.set(type, [...(this.retained.get(type) ?? []), listener]);
  }

  removeEventListener(type: string, listener: OrchestrationEventFrameListener): void {
    this.listeners.get(type)?.delete(listener);
  }

  close(): void {
    this.closed = true;
    this.closeCount += 1;
  }

  emit(data: unknown, type = 'message'): void {
    for (const listener of this.listeners.get(type) ?? []) listener({ data });
  }

  listenerCount(): number {
    let count = 0;
    for (const set of this.listeners.values()) count += set.size;
    return count;
  }
}

const factory = (url: string, init?: OrchestrationEventSourceInit): FakeEventSource => new FakeEventSource(url, init);

const endpoints: Array<{
  name: string;
  call: (client: OrchestrationApiClient, signal?: AbortSignal) => Promise<OrchestrationStreamRunState>;
  method: 'GET' | 'POST';
  url: string;
  body?: Record<string, string>;
}> = [
  {
    name: 'fetchSnapshot',
    call: (client, signal) => client.fetchSnapshot(RUN, signal),
    method: 'GET',
    url: RUN_PATH,
  },
  {
    name: 'approvePlan',
    call: (client, signal) => client.approvePlan(RUN, signal),
    method: 'POST',
    url: RUN_PATH + '/approve',
    body: {},
  },
  {
    name: 'approveDecisionGate',
    call: (client, signal) => client.approveDecisionGate(RUN, STEP, 'Looks good', signal),
    method: 'POST',
    url: GATE_PATH + '/approve',
    body: { note: 'Looks good' },
  },
  {
    name: 'rejectDecisionGate',
    call: (client, signal) => client.rejectDecisionGate(RUN, STEP, 'Needs changes', signal),
    method: 'POST',
    url: GATE_PATH + '/reject',
    body: { reason: 'Needs changes' },
  },
  {
    name: 'cancelRun',
    call: (client, signal) => client.cancelRun(RUN, signal),
    method: 'POST',
    url: RUN_PATH + '/cancel',
    body: {},
  },
];

beforeEach(() => {
  FakeEventSource.instances = [];
  auth.headers = {};
  auth.refresh.mockReset();
  auth.refresh.mockResolvedValue(false);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete window.__backendPort;
});

describe.each(endpoints)('$name', (endpoint) => {
  it('sends the expected request and returns a validated snapshot', async () => {
    const snapshot = makeState({ status: 'running', plan_approved: true });
    const fetchImpl = vi.fn(async (_url: string, _init: RequestInit) => json({ success: true, data: snapshot }));
    const client = createOrchestrationApiClient({
      baseUrl: BASE + '/',
      fetchImpl,
      headers: { 'X-Test-Auth': 'caller-provided' },
    });
    const controller = new AbortController();

    await expect(endpoint.call(client, controller.signal)).resolves.toEqual(snapshot);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledWith(endpoint.url, {
      method: endpoint.method,
      headers:
        endpoint.method === 'GET'
          ? { Accept: 'application/json', 'X-Test-Auth': 'caller-provided' }
          : { Accept: 'application/json', 'Content-Type': 'application/json', 'X-Test-Auth': 'caller-provided' },
      ...(endpoint.body !== undefined ? { body: JSON.stringify(endpoint.body) } : {}),
      signal: controller.signal,
    });
  });

  it('accepts a bare snapshot', async () => {
    const snapshot = makeState();
    const client = createOrchestrationApiClient({ transport: async () => json(snapshot) });
    await expect(endpoint.call(client)).resolves.toEqual(snapshot);
  });

  it('converts HTTP errors into OrchestrationApiError', async () => {
    const client = createOrchestrationApiClient({
      baseUrl: BASE,
      transport: async () =>
        json({ success: false, code: 'RUN_CONFLICT', error: 'Run state conflict', details: { revision: 3 } }, 409),
    });
    const result = endpoint.call(client);
    await expect(result).rejects.toBeInstanceOf(OrchestrationApiError);
    await expect(result).rejects.toMatchObject({
      name: 'OrchestrationApiError',
      status: 409,
      code: 'RUN_CONFLICT',
      message: 'Run state conflict',
      details: { revision: 3 },
    });
  });

  it.each([
    ['empty object', '{}'],
    ['invalid JSON', '<html>not json</html>'],
    ['empty body', ''],
    ['null', 'null'],
    ['array', '[]'],
    ['invalid envelope', '{"success":true,"data":{"status":"running"}}'],
  ])('rejects a malformed snapshot: %s', async (_label, body) => {
    const client = createOrchestrationApiClient({
      transport: async () => new Response(body, { status: 200 }),
    });
    await expect(endpoint.call(client)).rejects.toMatchObject({
      name: 'OrchestrationApiError',
      status: 200,
      code: 'INVALID_RESPONSE',
    });
  });
});

describe('orchestration API configuration and failures', () => {
  it('omits notes and reasons when they are not provided', async () => {
    const transport = vi.fn(async (_url: string, _init: RequestInit) => json(makeState()));
    const client = createOrchestrationApiClient({ baseUrl: BASE, transport });
    await client.approveDecisionGate('r', 's');
    await client.rejectDecisionGate('r', 's');
    expect(transport.mock.calls.map((call) => call[1].body)).toEqual(['{}', '{}']);
  });

  it('uses the current app backend and its authentication headers by default', async () => {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => json(makeState()));
    vi.stubGlobal('fetch', fetchMock);
    auth.headers = { Authorization: 'Bearer test-only' };
    window.__backendPort = 14567;
    const client = createOrchestrationApiClient();

    await client.fetchSnapshot('r');
    expect(fetchMock).toHaveBeenLastCalledWith('http://127.0.0.1:14567/api/orchestration-runs/r', {
      method: 'GET',
      headers: { Accept: 'application/json', Authorization: 'Bearer test-only' },
    });

    window.__backendPort = 14568;
    await client.fetchSnapshot('r');
    expect(fetchMock.mock.calls[1][0]).toBe('http://127.0.0.1:14568/api/orchestration-runs/r');

    delete window.__backendPort;
    await client.fetchSnapshot('r');
    expect(fetchMock.mock.calls[2][0]).toBe('/api/orchestration-runs/r');
  });

  it('does not forward app backend credentials to a different base URL', async () => {
    window.__backendPort = 14567;
    auth.headers = { Authorization: 'Bearer test-only' };
    const transport = vi.fn(async (_url: string, _init: RequestInit) => json(makeState()));
    const ignored = vi.fn(async (_url: string, _init: RequestInit) => json(makeState()));
    let token = 0;
    const client = createOrchestrationApiClient({
      baseUrl: BASE,
      transport,
      fetchImpl: ignored,
      headers: async () => {
        token += 1;
        return { accept: 'application/json', 'X-Request': String(token) };
      },
    });

    await client.fetchSnapshot('r');
    await client.fetchSnapshot('r');
    expect(ignored).not.toHaveBeenCalled();
    expect(transport.mock.calls[0][1].headers).toEqual({ accept: 'application/json', 'X-Request': '1' });
    expect(transport.mock.calls[1][1].headers).toEqual({ accept: 'application/json', 'X-Request': '2' });
  });

  it('refreshes an expired default session once and replays the request', async () => {
    const fetchMock = vi
      .fn<(url: string, init: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(json({ success: false, error: 'Expired' }, 401))
      .mockResolvedValueOnce(json(makeState()));
    vi.stubGlobal('fetch', fetchMock);
    auth.refresh.mockResolvedValue(true);

    await expect(createOrchestrationApiClient().fetchSnapshot('r')).resolves.toEqual(makeState());
    expect(auth.refresh).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('supports the task-session routes from the orchestration roadmap', async () => {
    const transport = vi.fn(async (_url: string, _init: RequestInit) => json(makeState()));
    const client = createOrchestrationApiClient({
      baseUrl: BASE,
      transport,
      eventSourceFactory: factory,
      routeScope: 'task-session',
    });
    await client.fetchSnapshot(RUN);
    await client.cancelRun(RUN);
    await client.approveDecisionGate(RUN, STEP);
    const unsubscribe = client.createEventSubscriber(RUN)(() => {});
    const base = BASE + '/api/task-sessions/' + encodeURIComponent(RUN) + '/orchestration';
    expect(transport.mock.calls.map((call) => call[0])).toEqual([
      base,
      base + '/cancel',
      base + '/steps/' + encodeURIComponent(STEP) + '/gate/approve',
    ]);
    expect(FakeEventSource.instances[0].url).toBe(base + '/events');
    unsubscribe();
  });

  it('handles plain-text, nested and application-level errors', async () => {
    const responses = [
      new Response('Service unavailable', { status: 503 }),
      new Response(null, { status: 500, statusText: 'Internal Server Error' }),
      json({ error: { code: 'NOT_FOUND', message: 'Missing run' } }, 404),
      json({ success: false, code: 'DENIED', error: 'Not allowed' }, 200),
    ];
    const client = createOrchestrationApiClient({
      transport: async () => {
        const next = responses.shift();
        if (!next) throw new Error('No response');
        return next;
      },
    });
    await expect(client.fetchSnapshot('r')).rejects.toMatchObject({ status: 503, message: 'Service unavailable' });
    await expect(client.fetchSnapshot('r')).rejects.toMatchObject({ status: 500, message: 'Internal Server Error' });
    await expect(client.fetchSnapshot('r')).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
      message: 'Missing run',
    });
    await expect(client.fetchSnapshot('r')).rejects.toMatchObject({
      status: 200,
      code: 'DENIED',
      message: 'Not allowed',
    });
  });

  it('wraps network failures and preserves abort errors', async () => {
    const failure = new TypeError('Failed to fetch');
    const transport = vi.fn(async (_url: string, init: RequestInit): Promise<Response> => {
      if (init.signal) {
        return new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        });
      }
      throw failure;
    });
    const client = createOrchestrationApiClient({ transport });
    await expect(client.fetchSnapshot('r')).rejects.toMatchObject({
      name: 'OrchestrationApiError',
      status: 0,
      code: 'NETWORK_ERROR',
      message: 'Failed to fetch',
    });

    const controller = new AbortController();
    const pending = client.cancelRun('r', controller.signal);
    await waitFor(() => {
      expect(transport).toHaveBeenCalledTimes(2);
    });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });

    await expect(client.fetchSnapshot('r', controller.signal)).rejects.toBeDefined();
    expect(transport).toHaveBeenCalledTimes(2);
  });

  it('rejects invalid identifiers without sending requests', async () => {
    const transport = vi.fn(async () => json(makeState()));
    const client = createOrchestrationApiClient({ transport, eventSourceFactory: factory });
    const ids = ['', '.', '..', '\uD800'];
    await Promise.all(
      ids.flatMap((id) => [
        expect(client.fetchSnapshot(id)).rejects.toMatchObject({ code: 'INVALID_ID' }),
        expect(client.approveDecisionGate('r', id)).rejects.toMatchObject({ code: 'INVALID_ID' }),
      ])
    );
    for (const id of ids) {
      expect(() => client.createEventSubscriber(id)).toThrow(OrchestrationApiError);
    }
    expect(transport).not.toHaveBeenCalled();
    expect(FakeEventSource.instances).toHaveLength(0);
  });
});

describe('createEventSubscriber', () => {
  it('opens lazily and dispatches every valid event type', () => {
    const client = createOrchestrationApiClient({
      baseUrl: BASE,
      eventSourceFactory: factory,
      withCredentials: true,
    });
    const subscribe = client.createEventSubscriber(RUN);
    const onEvent = vi.fn<(event: OrchestrationEvent) => void>();
    expect(FakeEventSource.instances).toHaveLength(0);

    const unsubscribe = subscribe(onEvent);
    const source = FakeEventSource.instances[0];
    expect(source.url).toBe(RUN_PATH + '/events');
    expect(source.init).toEqual({ withCredentials: true });

    for (const type of ORCHESTRATION_EVENT_TYPES) source.emit(JSON.stringify(events[type]));
    for (const type of ORCHESTRATION_EVENT_TYPES) source.emit(JSON.stringify(events[type]), type);
    const expected = ORCHESTRATION_EVENT_TYPES.map((type) => events[type]);
    expect(onEvent.mock.calls.map((call) => call[0])).toEqual([...expected, ...expected]);
    unsubscribe();
  });

  it('ignores heartbeats, invalid JSON and unknown or invalid events', () => {
    const onError = vi.fn();
    const client = createOrchestrationApiClient({ eventSourceFactory: factory, onEventSourceError: onError });
    const onEvent = vi.fn();
    const unsubscribe = client.createEventSubscriber('r')(onEvent);
    const source = FakeEventSource.instances[0];

    source.emit('', 'message');
    source.emit('keepalive', 'message');
    source.emit(JSON.stringify({ type: 'heartbeat' }));
    source.emit(JSON.stringify(events.plan_approved), 'heartbeat');
    source.emit(JSON.stringify(events.plan_approved), 'ping');
    source.emit('{broken');
    source.emit('null');
    source.emit('[]');
    source.emit(JSON.stringify({ type: 'unknown_event' }));
    source.emit(JSON.stringify({ type: 'plan_approved', replan_count: 'bad' }));
    source.emit(JSON.stringify(events.plan_approved), 'run_finished');
    source.emit({ type: 'plan_approved', replan_count: 0 });
    expect(onEvent).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();

    source.emit(undefined, 'error');
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ code: 'SSE_ERROR', status: 0 }));
    expect(source.closed).toBe(false);

    source.emit(JSON.stringify(events.plan_approved));
    expect(onEvent).toHaveBeenCalledExactlyOnceWith(events.plan_approved);
    unsubscribe();
  });

  it('closes once on unsubscribe and ignores late frames', () => {
    const client = createOrchestrationApiClient({ eventSourceFactory: factory });
    const subscribe = client.createEventSubscriber('r');
    const first = vi.fn();
    const second = vi.fn();
    const unsubscribeFirst = subscribe(first);
    const unsubscribeSecond = subscribe(second);
    const [a, b] = FakeEventSource.instances;

    unsubscribeFirst();
    unsubscribeFirst();
    expect(a.closed).toBe(true);
    expect(a.closeCount).toBe(1);
    expect(a.listenerCount()).toBe(0);
    for (const listener of a.retained.get('message') ?? []) {
      listener({ data: JSON.stringify(events.plan_approved) });
    }
    a.emit(JSON.stringify(events.plan_approved));
    b.emit(JSON.stringify(events.plan_approved));
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledExactlyOnceWith(events.plan_approved);
    expect(b.closed).toBe(false);
    unsubscribeSecond();
  });

  it('uses the browser EventSource by default and cleans up native listeners', () => {
    class NativeLikeEventSource extends EventTarget {
      static last: NativeLikeEventSource | undefined;
      close = vi.fn();
      constructor(readonly url: string) {
        super();
        NativeLikeEventSource.last = this;
      }
    }
    vi.stubGlobal('EventSource', NativeLikeEventSource);
    window.__backendPort = 14567;
    const onEvent = vi.fn();
    const unsubscribe = createOrchestrationApiClient().createEventSubscriber('run 1')(onEvent);
    const source = NativeLikeEventSource.last;
    expect(source?.url).toBe('http://127.0.0.1:14567/api/orchestration-runs/run%201/events');

    source?.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(events.plan_approved) }));
    source?.dispatchEvent(new MessageEvent('run_finished', { data: JSON.stringify(events.run_finished) }));
    expect(onEvent.mock.calls).toEqual([[events.plan_approved], [events.run_finished]]);

    unsubscribe();
    expect(source?.close).toHaveBeenCalledTimes(1);
    source?.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(events.plan_approved) }));
    expect(onEvent).toHaveBeenCalledTimes(2);
  });

  it('reports unavailable EventSource and closes partially initialized subscriptions', () => {
    vi.stubGlobal('EventSource', undefined);
    expect(() => createOrchestrationApiClient().createEventSubscriber('r')(() => {})).toThrow(
      expect.objectContaining({ code: 'SSE_UNAVAILABLE' })
    );

    const broken = new FakeEventSource('broken');
    vi.spyOn(broken, 'addEventListener').mockImplementation(() => {
      throw new Error('Cannot listen');
    });
    const client = createOrchestrationApiClient({ eventSourceFactory: () => broken });
    expect(() => client.createEventSubscriber('r')(() => {})).toThrow('Cannot listen');
    expect(broken.closed).toBe(true);
  });

  it('integrates with useOrchestrationStream', async () => {
    const initial = makeState();
    const authoritative = makeState({ last_replan_reason: 'from server' });
    const transport = vi.fn(async (_url: string, init: RequestInit) =>
      init.method === 'POST' ? json(makeState({ status: 'canceled' })) : json(authoritative)
    );
    const client = createOrchestrationApiClient({ baseUrl: BASE, transport, eventSourceFactory: factory });
    const subscribe = client.createEventSubscriber('r');
    const fetchSnapshot = (): Promise<OrchestrationStreamRunState> => client.fetchSnapshot('r');

    const { result, unmount } = renderHook(() =>
      useOrchestrationStream({ initialState: initial, subscribe, fetchSnapshot })
    );
    await waitFor(() => {
      expect(result.current.state.last_replan_reason).toBe('from server');
    });
    expect(result.current.isConnected).toBe(true);
    const source = FakeEventSource.instances[0];

    act(() => {
      source.emit(JSON.stringify({ type: 'heartbeat' }));
      source.emit('invalid');
      source.emit(JSON.stringify(events.plan_approved));
      source.emit(JSON.stringify(events.step_status_changed), 'step_status_changed');
    });
    expect(result.current.state.status).toBe('running');
    expect(result.current.state.steps.a.status).toBe('running');
    expect(result.current.eventLog).toEqual([events.plan_approved, events.step_status_changed]);
    expect(result.current.lastError).toBeNull();

    await act(async () => {
      const canceled = await client.cancelRun('r');
      result.current.replaceSnapshot(canceled);
    });
    expect(result.current.state.status).toBe('canceled');

    unmount();
    expect(source.closed).toBe(true);
    expect(source.listenerCount()).toBe(0);
  });
});
