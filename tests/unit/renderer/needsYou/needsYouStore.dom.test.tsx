/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  boardGet: vi.fn(),
  inboxList: vi.fn(),
  boardListener: null as null | (() => void),
  offBoard: vi.fn(),
  offInbox: vi.fn(),
  reconnectListener: null as null | (() => void),
  setBadge: vi.fn(),
  desktop: true,
  badgeEnabled: undefined as boolean | undefined,
  configListener: null as null | ((value: unknown) => void),
}));

vi.mock('@/common', () => ({
  ipcBridge: {
    realtime: {
      reconnected: {
        on: (cb: () => void) => {
          mocks.reconnectListener = cb;
          return () => {
            mocks.reconnectListener = null;
          };
        },
      },
    },
    taskSession: {
      board: {
        get: { invoke: mocks.boardGet },
        updated: {
          on: (cb: () => void) => {
            mocks.boardListener = cb;
            return mocks.offBoard;
          },
        },
      },
    },
    inbox: { list: { invoke: mocks.inboxList }, changed: { on: () => mocks.offInbox } },
  },
}));
vi.mock('@/renderer/pages/conversation/GroupedHistory/hooks/useConversationListSync', () => ({
  getWaitingConfirmationConversationIds: () => [],
  getSnapshotConversationName: () => undefined,
  subscribeConversationListChanges: () => () => {},
}));
vi.mock('@/renderer/utils/platform', () => ({ isElectronDesktop: () => mocks.desktop }));
vi.mock('@/common/config/configService', () => ({
  configService: {
    get: () => mocks.badgeEnabled,
    subscribe: (_key: string, cb: (value: unknown) => void) => {
      mocks.configListener = cb;
      return () => {};
    },
  },
}));

import { resetNeedsYouStoreForTests, useNeedsYou } from '@/renderer/hooks/system/needsYou/needsYouStore';
import { useAppBadge } from '@/renderer/hooks/system/needsYou/useAppBadge';

const boardWith = (...ids: string[]) => ({
  columns: [
    {
      board_status: 'in_progress',
      items: ids.map((id) => ({
        id,
        title: id,
        board_status: 'in_progress',
        status: 'failed',
        board_rank: null,
        updated_at: 1,
      })),
    },
  ],
});

const Count: React.FC<{ id: string }> = ({ id }) => <span data-testid={id}>{useNeedsYou().count}</span>;
const Badge: React.FC = () => {
  useAppBadge();
  return null;
};

describe('needs-you store + Dock badge (3.0 V9)', () => {
  beforeEach(() => {
    resetNeedsYouStoreForTests();
    mocks.boardGet.mockReset().mockResolvedValue(boardWith('a', 'b'));
    mocks.inboxList.mockReset().mockResolvedValue({ items: [], unread_count: 0 });
    mocks.offBoard.mockReset();
    mocks.offInbox.mockReset();
    mocks.setBadge.mockReset();
    mocks.desktop = true;
    mocks.badgeEnabled = undefined;
    (window as unknown as { electronAPI?: unknown }).electronAPI = { setAppBadgeCount: mocks.setBadge };
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    delete (window as unknown as { electronAPI?: unknown }).electronAPI;
  });

  it('shares one feed between consumers and stops it when the last unmounts', async () => {
    const { unmount } = render(
      <>
        <Count id='one' />
        <Count id='two' />
      </>
    );
    await waitFor(() => expect(screen.getByTestId('one').textContent).toBe('2'));
    expect(screen.getByTestId('two').textContent).toBe('2');
    expect(mocks.boardGet).toHaveBeenCalledTimes(1);
    unmount();
    expect(mocks.offBoard).toHaveBeenCalledTimes(1);
    expect(mocks.offInbox).toHaveBeenCalledTimes(1);
  });

  it('refetches the board after a push (debounced)', async () => {
    render(<Count id='one' />);
    await waitFor(() => expect(screen.getByTestId('one').textContent).toBe('2'));
    vi.useFakeTimers();
    mocks.boardGet.mockResolvedValue(boardWith('a'));
    act(() => {
      mocks.boardListener?.();
      mocks.boardListener?.();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900);
    });
    expect(mocks.boardGet).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('one').textContent).toBe('1');
  });

  it('refreshes the shared board and inbox immediately on reconnect', async () => {
    const { unmount } = render(<Count id='one' />);
    await waitFor(() => expect(screen.getByTestId('one')).toHaveTextContent('2'));
    mocks.boardGet.mockResolvedValue(boardWith('a'));
    act(() => mocks.reconnectListener?.());
    await waitFor(() => expect(screen.getByTestId('one')).toHaveTextContent('1'));
    expect(mocks.inboxList).toHaveBeenCalledTimes(2);
    unmount();
    expect(mocks.reconnectListener).toBeNull();
  });

  it('mirrors the count on the app icon, clears it when turned off and on unmount', async () => {
    const { unmount } = render(<Badge />);
    await waitFor(() => expect(mocks.setBadge).toHaveBeenLastCalledWith(2));
    act(() => mocks.configListener?.(false));
    expect(mocks.setBadge).toHaveBeenLastCalledWith(0);
    act(() => mocks.configListener?.(true));
    await waitFor(() => expect(mocks.setBadge).toHaveBeenLastCalledWith(2));
    unmount();
    expect(mocks.setBadge).toHaveBeenLastCalledWith(0);
  });

  it('does nothing outside the desktop app', async () => {
    mocks.desktop = false;
    render(<Badge />);
    await act(async () => {});
    expect(mocks.setBadge).not.toHaveBeenCalled();
    expect(mocks.boardGet).not.toHaveBeenCalled();
  });
});
