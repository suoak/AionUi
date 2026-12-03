/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import type { TMessage } from '@/common/chat/chatLib';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const loadAllConversationMessagesPaged = vi.fn();

vi.mock('@/renderer/utils/chat/messagePagination', () => ({
  loadAllConversationMessagesPaged: (...args: unknown[]) => loadAllConversationMessagesPaged(...args),
}));

const { ANCHOR_HISTORY_DEFER_MS, useConversationAnchors } =
  await import('@/renderer/pages/conversation/Messages/anchorRail/useConversationAnchors');

/** Builds one user/assistant turn pair. */
const turn = (n: number): TMessage[] =>
  [
    {
      id: `u-${n}`,
      msg_id: `u-${n}`,
      conversation_id: 'c1',
      type: 'text',
      position: 'right',
      created_at: n * 2,
      content: { content: `question ${n}` },
    },
    {
      id: `a-${n}`,
      msg_id: `a-${n}`,
      conversation_id: 'c1',
      type: 'text',
      position: 'left',
      created_at: n * 2 + 1,
      content: { content: `answer ${n}` },
    },
  ] as unknown as TMessage[];

const history = (count: number) => Array.from({ length: count }, (_, i) => turn(i + 1)).flat();

const advance = async (ms = ANCHOR_HISTORY_DEFER_MS) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

describe('useConversationAnchors', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    loadAllConversationMessagesPaged.mockReset();
  });

  afterEach(() => vi.useRealTimers());

  it('uses present turns first, then fills missing history without full bodies', async () => {
    loadAllConversationMessagesPaged.mockResolvedValue(history(40));
    const { result } = renderHook(() => useConversationAnchors('c1', history(40).slice(-4), true));
    expect(result.current.map((a) => a.question)).toEqual(['question 39', 'question 40']);
    await advance(ANCHOR_HISTORY_DEFER_MS - 1);
    expect(loadAllConversationMessagesPaged).not.toHaveBeenCalled();
    await advance(1);
    expect(loadAllConversationMessagesPaged).toHaveBeenCalledExactlyOnceWith('c1', {
      contentMode: 'compact',
      signal: expect.any(AbortSignal),
    });
    expect(result.current).toHaveLength(40);
    expect(result.current[0]?.question).toBe('question 1');
  });

  it('does not fetch if the timeline is complete or the rail is hidden', async () => {
    loadAllConversationMessagesPaged.mockResolvedValue(history(5));
    const { result, rerender } = renderHook(({ read }) => useConversationAnchors('c1', history(2), read), {
      initialProps: { read: false },
    });
    await advance();
    expect(result.current).toHaveLength(2);
    expect(loadAllConversationMessagesPaged).not.toHaveBeenCalled();

    rerender({ read: true });
    await advance(ANCHOR_HISTORY_DEFER_MS - 1);
    rerender({ read: false });
    await advance();
    expect(loadAllConversationMessagesPaged).not.toHaveBeenCalled();
  });

  it('appends new live turns even if the timeline only holds the newest page', async () => {
    loadAllConversationMessagesPaged.mockResolvedValue(history(5));
    const { result, rerender } = renderHook(({ live }) => useConversationAnchors('c1', live, true), {
      initialProps: { live: history(5).slice(-4) },
    });
    await advance();
    expect(result.current).toHaveLength(5);
    rerender({ live: history(6).slice(-4) });
    expect(result.current.map((a) => a.index)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(result.current[5]?.question).toBe('question 6');
    expect(loadAllConversationMessagesPaged).toHaveBeenCalledTimes(1);
  });

  it('never shows cached or live messages from the previous conversation', async () => {
    loadAllConversationMessagesPaged.mockResolvedValue(history(30));
    const { result, rerender } = renderHook(({ id }) => useConversationAnchors(id, history(2), true), {
      initialProps: { id: 'c1' },
    });
    await advance();
    expect(result.current).toHaveLength(30);
    rerender({ id: 'c2' });
    expect(result.current).toEqual([]);
  });

  it('cancels the read when switching and ignores its late response', async () => {
    let resolveFirst: ((messages: TMessage[]) => void) | undefined;
    let signal: AbortSignal | undefined;
    loadAllConversationMessagesPaged.mockImplementation((id: string, options: { signal: AbortSignal }) => {
      if (id === 'c1') {
        signal = options.signal;
        return new Promise<TMessage[]>((resolve) => (resolveFirst = resolve));
      }
      return Promise.resolve(history(3));
    });
    const { result, rerender } = renderHook(({ id }) => useConversationAnchors(id, [], true), {
      initialProps: { id: 'c1' },
    });
    await advance();
    expect(signal?.aborted).toBe(false);
    rerender({ id: 'c2' });
    expect(signal?.aborted).toBe(true);
    await advance();
    await act(async () => {
      resolveFirst?.(history(30));
    });
    expect(result.current).toHaveLength(3);
  });

  it('keeps the timeline anchors if the deferred read fails', async () => {
    loadAllConversationMessagesPaged.mockRejectedValue(new Error('offline'));
    const { result } = renderHook(() => useConversationAnchors('c1', history(2), true));
    await advance();
    expect(loadAllConversationMessagesPaged).toHaveBeenCalledTimes(1);
    expect(result.current).toHaveLength(2);
  });

  it('renders no ticks without a conversation', async () => {
    const { result } = renderHook(() => useConversationAnchors(undefined, history(2), true));
    await advance();
    expect(result.current).toEqual([]);
    expect(loadAllConversationMessagesPaged).not.toHaveBeenCalled();
  });
});
