/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * React hook that keeps a client-side orchestration run state in sync with the
 * Core `OrchestrationEvent` stream.
 *
 * Transport-agnostic: the caller passes an optional `subscribe(onEvent)` that
 * wires WS/SSE/IPC and returns an unsubscribe function, and an optional
 * `fetchSnapshot()` that loads the authoritative `OrchestrationRunState` on
 * mount and on demand (for example after a reconnect). Incoming payloads are
 * validated with `isOrchestrationEvent` before being applied.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { applyOrchestrationEvent, applyOrchestrationEvents } from './orchestrationEvents.reducer';
import {
  isOrchestrationEvent,
  isOrchestrationStreamRunState,
  type OrchestrationEvent,
  type OrchestrationStreamRunState,
} from './orchestrationEvents.types';

/** Default capacity of the recent-event ring buffer. */
export const ORCHESTRATION_EVENT_LOG_LIMIT = 100;

export type OrchestrationStreamUnsubscribe = () => void;

export type OrchestrationStreamListener = (payload: unknown) => void;

export interface UseOrchestrationStreamOptions {
  /** Initial run state (for example the snapshot loaded with the task). */
  initialState: OrchestrationStreamRunState;
  /**
   * Subscribes to live events. Receives a listener that accepts raw payloads
   * (objects or JSON strings) and returns an unsubscribe cleanup function.
   */
  subscribe?: (onEvent: OrchestrationStreamListener) => OrchestrationStreamUnsubscribe;
  /** Loads the authoritative run snapshot; called once on mount when provided. */
  fetchSnapshot?: () => Promise<unknown>;
  /** Maximum number of recent events kept in `eventLog` (default 100). */
  eventLogLimit?: number;
}

export interface UseOrchestrationStreamResult {
  state: OrchestrationStreamRunState;
  /** Most recent accepted events, oldest first, capped at `eventLogLimit`. */
  eventLog: readonly OrchestrationEvent[];
  isConnected: boolean;
  lastError: Error | null;
  /** Validates and applies one payload; returns `true` when it was applied. */
  applyEvent: (payload: unknown) => boolean;
  /** Validates and applies a batch; invalid entries are skipped. Returns the applied count. */
  applyEvents: (payloads: readonly unknown[]) => number;
  /** Replaces local state with an authoritative snapshot and clears the event log. */
  replaceSnapshot: (snapshot: unknown) => boolean;
  /** Re-fetches the snapshot through `fetchSnapshot` (no-op returning `false` when absent). */
  refreshSnapshot: () => Promise<boolean>;
  /** Restores `initialState` and clears the event log and last error. */
  reset: () => void;
}

function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

function parsePayload(payload: unknown): unknown {
  if (typeof payload !== 'string') {
    return payload;
  }
  try {
    return JSON.parse(payload) as unknown;
  } catch {
    return undefined;
  }
}

function normalizeLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) {
    return ORCHESTRATION_EVENT_LOG_LIMIT;
  }
  return Math.max(0, Math.floor(limit));
}

function appendBounded(
  log: readonly OrchestrationEvent[],
  events: readonly OrchestrationEvent[],
  limit: number
): OrchestrationEvent[] {
  if (limit === 0) {
    return [];
  }
  const next = [...log, ...events];
  return next.length > limit ? next.slice(next.length - limit) : next;
}

export function useOrchestrationStream(options: UseOrchestrationStreamOptions): UseOrchestrationStreamResult {
  const { initialState, subscribe, fetchSnapshot } = options;
  const limit = normalizeLimit(options.eventLogLimit);

  const initialStateRef = useRef(initialState);
  const [state, setState] = useState<OrchestrationStreamRunState>(initialState);
  const [eventLog, setEventLog] = useState<readonly OrchestrationEvent[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const [lastError, setLastError] = useState<Error | null>(null);

  // Mirrors let event handlers update state synchronously without stale closures.
  const stateRef = useRef(state);
  const logRef = useRef(eventLog);
  const limitRef = useRef(limit);
  limitRef.current = limit;
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const commit = useCallback((nextState: OrchestrationStreamRunState, nextLog: readonly OrchestrationEvent[]) => {
    stateRef.current = nextState;
    logRef.current = nextLog;
    setState(nextState);
    setEventLog(nextLog);
  }, []);

  const applyEvents = useCallback(
    (payloads: readonly unknown[]): number => {
      const accepted: OrchestrationEvent[] = [];
      let rejected = 0;
      for (const payload of payloads) {
        const parsed = parsePayload(payload);
        if (isOrchestrationEvent(parsed)) {
          accepted.push(parsed);
        } else {
          rejected += 1;
        }
      }
      if (accepted.length > 0) {
        commit(
          applyOrchestrationEvents(stateRef.current, accepted),
          appendBounded(logRef.current, accepted, limitRef.current)
        );
      }
      if (rejected > 0) {
        setLastError(new Error(`Ignored ${rejected} invalid orchestration event payload(s)`));
      } else if (accepted.length > 0) {
        setLastError(null);
      }
      return accepted.length;
    },
    [commit]
  );

  const applyEvent = useCallback((payload: unknown): boolean => applyEvents([payload]) === 1, [applyEvents]);

  const replaceSnapshot = useCallback(
    (snapshot: unknown): boolean => {
      const parsed = parsePayload(snapshot);
      if (!isOrchestrationStreamRunState(parsed)) {
        setLastError(new Error('Invalid orchestration run snapshot'));
        return false;
      }
      commit(parsed, []);
      setLastError(null);
      return true;
    },
    [commit]
  );

  const fetchSnapshotRef = useRef(fetchSnapshot);
  fetchSnapshotRef.current = fetchSnapshot;

  const refreshSnapshot = useCallback(async (): Promise<boolean> => {
    const fetcher = fetchSnapshotRef.current;
    if (!fetcher) {
      return false;
    }
    try {
      const snapshot = await fetcher();
      if (!mountedRef.current) {
        return false;
      }
      return replaceSnapshot(snapshot);
    } catch (error) {
      if (mountedRef.current) {
        setLastError(toError(error));
      }
      return false;
    }
  }, [replaceSnapshot]);

  const reset = useCallback(() => {
    commit(initialStateRef.current, []);
    setLastError(null);
  }, [commit]);

  // Live subscription; rebinds when `subscribe` changes and always unsubscribes on cleanup.
  useEffect(() => {
    if (!subscribe) {
      setIsConnected(false);
      return undefined;
    }
    let active = true;
    let unsubscribe: OrchestrationStreamUnsubscribe | undefined;
    try {
      unsubscribe = subscribe((payload) => {
        if (active) {
          applyEvents([payload]);
        }
      });
      setIsConnected(true);
    } catch (error) {
      setIsConnected(false);
      setLastError(toError(error));
    }
    return () => {
      active = false;
      setIsConnected(false);
      if (unsubscribe) {
        try {
          unsubscribe();
        } catch {
          // Cleanup failures must not break unmount.
        }
      }
    };
  }, [subscribe, applyEvents]);

  // Authoritative snapshot on mount when a fetcher is provided.
  const hasFetcher = Boolean(fetchSnapshot);
  useEffect(() => {
    if (hasFetcher) {
      void refreshSnapshot();
    }
  }, [hasFetcher, refreshSnapshot]);

  return {
    state,
    eventLog,
    isConnected,
    lastError,
    applyEvent,
    applyEvents,
    replaceSnapshot,
    refreshSnapshot,
    reset,
  };
}

export { applyOrchestrationEvent };
