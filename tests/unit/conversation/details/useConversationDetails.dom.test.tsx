/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  tasks: [] as unknown[],
  latest: [] as unknown[],
  all: [] as unknown[],
  turnListeners: [] as Array<(event: { session_id: string }) => void>,
  listInvoke: vi.fn(),
  allLoads: 0,
}));

vi.mock('@/common', () => ({
  ipcBridge: {
    taskSession: { list: { invoke: (...args: unknown[]) => (h.listInvoke(...args), Promise.resolve(h.tasks)) } },
    conversation: {
      turnCompleted: {
        on: (listener: (event: { session_id: string }) => void) => {
          h.turnListeners.push(listener);
          return () => {
            h.turnListeners = h.turnListeners.filter((item) => item !== listener);
          };
        },
      },
    },
  },
}));
vi.mock('@/renderer/pages/conversation/components/ConversationTaskPill', () => ({ useTaskBoardItem: () => null }));
vi.mock('@/renderer/utils/chat/messagePagination', () => ({
  loadLatestConversationMessages: () => Promise.resolve({ items: h.latest }),
  loadAllConversationMessagesPaged: () => {
    h.allLoads += 1;
    return Promise.resolve(h.all);
  },
}));

import { useConversationDetails } from '@/renderer/pages/conversation/details/useConversationDetails';

const wrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{children}</SWRConfig>
);
const userText = { id: 'u1', msg_id: 'm1', type: 'text', position: 'right', content: { content: 'Hello' } };

beforeEach(() => {
  h.tasks = [];
  h.latest = [];
  h.all = [];
  h.turnListeners = [];
  h.listInvoke.mockReset();
  h.allLoads = 0;
});

describe('useConversationDetails', () => {
  it('is unavailable without a conversation', () => {
    const { result } = renderHook(() => useConversationDetails(null, true), { wrapper });
    expect(result.current.available).toBe(false);
    expect(h.listInvoke).not.toHaveBeenCalled();
  });

  it('is unavailable for an empty conversation with no task', async () => {
    const { result } = renderHook(() => useConversationDetails('c1', false), { wrapper });
    await waitFor(() => expect(h.listInvoke).toHaveBeenCalled());
    await act(async () => {});
    expect(result.current.available).toBe(false);
  });

  it('is available with a task, without loading the full history while closed', async () => {
    h.tasks = [{ id: 't1', title: 'T' }];
    const { result } = renderHook(() => useConversationDetails('c1', false), { wrapper });
    await waitFor(() => expect(result.current.task).toMatchObject({ id: 't1' }));
    expect(result.current.available).toBe(true);
    expect(h.allLoads).toBe(0);
  });

  it('loads the outline only while open and reloads it when a turn of this conversation ends', async () => {
    h.latest = [userText];
    h.all = [userText];
    const { result, rerender } = renderHook(({ active }) => useConversationDetails('c1', active), {
      wrapper,
      initialProps: { active: false },
    });
    await waitFor(() => expect(result.current.hasMessages).toBe(true));
    expect(result.current.available).toBe(true);
    expect(h.allLoads).toBe(0);

    rerender({ active: true });
    await waitFor(() => expect(result.current.outline.turns).toHaveLength(1));

    act(() => h.turnListeners.forEach((listener) => listener({ session_id: 'other' })));
    await act(async () => {});
    expect(h.allLoads).toBe(1);

    act(() => h.turnListeners.forEach((listener) => listener({ session_id: 'c1' })));
    await waitFor(() => expect(h.allLoads).toBe(2));
  });

  it('hides itself when the loaded history has nothing to navigate', async () => {
    h.latest = [{ id: 's1', type: 'tips', position: 'center', content: { content: 'x' } }];
    h.all = h.latest;
    const { result } = renderHook(() => useConversationDetails('c1', true), { wrapper });
    await waitFor(() => expect(h.allLoads).toBe(1));
    await waitFor(() => expect(result.current.available).toBe(false));
  });
});
