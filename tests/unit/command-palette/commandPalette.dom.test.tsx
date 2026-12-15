/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  conversations: vi.fn(),
  board: vi.fn(),
  cron: vi.fn(),
  agents: vi.fn(),
  listFiles: vi.fn(),
  getCommands: vi.fn(),
  invokeCommand: vi.fn(),
  launchPreview: vi.fn(),
  openPanel: vi.fn(),
  conversation: vi.fn(() => null as { workspace?: string } | null),
  inbox: vi.fn(),
  searchMessages: vi.fn(),
}));

vi.mock('@/common', () => ({
  ipcBridge: {
    database: {
      getUserConversations: { invoke: mocks.conversations },
      searchConversationMessages: { invoke: mocks.searchMessages },
    },
    inbox: { list: { invoke: mocks.inbox } },
    taskSession: { board: { get: { invoke: mocks.board } } },
    cron: { listJobs: { invoke: mocks.cron } },
    agentCenter: { list: { invoke: mocks.agents } },
    fs: { listWorkspaceFiles: { invoke: mocks.listFiles } },
    extensions: {
      getCommands: { invoke: mocks.getCommands },
      invokeCommand: { invoke: mocks.invokeCommand },
    },
  },
}));

vi.mock('@/renderer/hooks/file/usePreviewLauncher', () => ({
  usePreviewLauncher: () => ({ launchPreview: mocks.launchPreview, loading: false, errorKind: null }),
}));

vi.mock('@/renderer/hooks/context/ConversationContext', () => ({
  useConversationContextSafe: () => mocks.conversation(),
}));

vi.mock('@/renderer/hooks/system/ExtensionPanelSessionContext', () => ({
  useExtensionPanelSession: () => ({ openPanel: mocks.openPanel }),
}));

vi.mock('react-router-dom', () => ({ useNavigate: () => mocks.navigate }));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { defaultValue?: string }) => opts?.defaultValue || key,
    i18n: { language: 'en-US' },
  }),
}));

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

import CommandPalette from '@/renderer/components/command-palette/CommandPalette';
import {
  PALETTE_DYNAMIC_TTL_MS,
  resetPaletteDynamicCache,
} from '@/renderer/components/command-palette/usePaletteDynamicCommands';

const conversationsPage = (...names: string[]) => ({
  items: names.map((name, i) => ({ id: `c${i}`, name, created_at: i, modified_at: 100 - i, extra: {} })),
  total: names.length,
  has_more: false,
});

const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

const input = () =>
  screen.getByTestId('command-palette-input').querySelector('input') ?? screen.getByTestId('command-palette-input');
const type = (value: string) => fireEvent.change(input(), { target: { value } });
const key = (k: string) => fireEvent.keyDown(input(), { key: k });
const groups = () =>
  Array.from(document.querySelectorAll('[data-testid^="command-palette-group-"]')).map((n) =>
    (n as HTMLElement).dataset.testid!.replace('command-palette-group-', '')
  );
const selectedId = () =>
  (document.querySelector('[role="option"][aria-selected="true"]') as HTMLElement | null)?.dataset.testid;

const seedDefaults = () => {
  mocks.conversations.mockResolvedValue(conversationsPage('Quarterly report', 'Budget review'));
  mocks.board.mockResolvedValue({
    columns: [{ board_status: 'todo', items: [{ id: 't1', title: 'Ship palette', labels: [], updated_at: 5 }] }],
  });
  mocks.cron.mockResolvedValue([{ id: 'j1', name: 'Daily digest', enabled: true, metadata: { updated_at: 1 } }]);
  mocks.agents.mockImplementation(({ scope }: { scope: string }) =>
    Promise.resolve(
      scope === 'mine' ? [{ assistant: { id: 'a1', name: 'Writer', name_i18n: {}, enabled: true }, meta: {} }] : []
    )
  );
  mocks.listFiles.mockResolvedValue([]);
  mocks.getCommands.mockResolvedValue([]);
  mocks.invokeCommand.mockResolvedValue({ status: 'accepted' });
  mocks.launchPreview.mockResolvedValue(undefined);
  mocks.conversation.mockReturnValue(null);
  mocks.inbox.mockResolvedValue({ items: [], unread_count: 0 });
  mocks.searchMessages.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 8, has_more: false });
};

describe('CommandPalette dynamic groups (E11 PR2)', () => {
  beforeEach(() => {
    for (const m of Object.values(mocks)) m.mockReset();
    resetPaletteDynamicCache();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    seedDefaults();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('loads sessions, work items and agents when opened and renders groups in order', async () => {
    render(<CommandPalette open onClose={vi.fn()} />);
    await screen.findByTestId('command-palette-item-session.c0');
    await screen.findByTestId('command-palette-item-workItem.task.t1');
    await screen.findByTestId('command-palette-item-agent.a1');
    expect(groups()).toEqual(['navigation', 'sessions', 'workItems', 'actions', 'agents', 'settings']);
    const sessions = screen.getByTestId('command-palette-group-sessions');
    expect(within(sessions).getByText('Sessions')).toBeTruthy();
    expect(within(sessions).getByText('Quarterly report')).toBeTruthy();
    expect(
      within(screen.getByTestId('command-palette-group-workItems')).getByText('common.commandPalette.badge.scheduled')
    ).toBeTruthy();
  });

  it('does not touch any bridge while closed or when dynamic loading is disabled', () => {
    const { rerender } = render(<CommandPalette open={false} onClose={vi.fn()} />);
    rerender(<CommandPalette open dynamic={false} onClose={vi.fn()} />);
    expect(mocks.conversations).not.toHaveBeenCalled();
    expect(mocks.board).not.toHaveBeenCalled();
    expect(mocks.agents).not.toHaveBeenCalled();
    expect(groups()).toEqual(['navigation', 'actions', 'agents', 'settings']);
  });

  it('filters across groups and navigates to the session on Enter', async () => {
    const onClose = vi.fn();
    render(<CommandPalette open onClose={onClose} />);
    await screen.findByTestId('command-palette-item-session.c1');
    type('budget');
    expect(groups()).toEqual(['sessions']);
    expect(selectedId()).toBe('command-palette-item-session.c1');
    key('Enter');
    expect(mocks.navigate).toHaveBeenCalledWith('/conversation/c1');
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('arrow keys walk the flattened group order and click opens work items / agents', async () => {
    render(<CommandPalette open onClose={vi.fn()} />);
    await screen.findByTestId('command-palette-item-agent.a1');
    type('daily');
    expect(selectedId()).toBe('command-palette-item-workItem.scheduled.j1');
    type('i');
    const order = Array.from(document.querySelectorAll('[role="option"]')).map(
      (n) => (n as HTMLElement).dataset.testid
    );
    key('ArrowDown');
    expect(selectedId()).toBe(order[1]);
    key('ArrowUp');
    key('ArrowUp');
    expect(selectedId()).toBe(order[0]);

    fireEvent.click(screen.getByTestId('command-palette-item-workItem.task.t1'));
    expect(mocks.navigate).toHaveBeenLastCalledWith('/tasks?task=t1');
    fireEvent.click(screen.getByTestId('command-palette-item-agent.a1'));
    expect(mocks.navigate).toHaveBeenLastCalledWith('/settings/agent-library/a1');
  });

  it('stays usable when a source fails or returns empty', async () => {
    mocks.conversations.mockRejectedValue(new Error('offline'));
    mocks.board.mockRejectedValue(new Error('no board'));
    mocks.cron.mockRejectedValue(new Error('no cron'));
    mocks.agents.mockResolvedValue([]);
    render(<CommandPalette open onClose={vi.fn()} />);
    await waitFor(() => expect(mocks.agents).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(screen.queryByTestId(/command-palette-loading-/)).toBeNull());
    expect(groups()).toEqual(['navigation', 'actions', 'agents', 'settings']);
    type('settings');
    expect(screen.getByTestId('command-palette-item-nav.settings')).toBeTruthy();
    type('zzz-nothing');
    // No match: offer to start a task or a chat with the text instead of a dead end.
    expect(groups()).toEqual(['create']);
    expect(screen.getByTestId('command-palette-item-create.task')).toBeTruthy();
  });

  it('shows a per-group loading row until the slow source resolves', async () => {
    const slow = deferred<ReturnType<typeof conversationsPage>>();
    mocks.conversations.mockReturnValue(slow.promise);
    render(<CommandPalette open onClose={vi.fn()} />);
    await screen.findByTestId('command-palette-item-agent.a1');
    expect(screen.getByTestId('command-palette-loading-sessions')).toBeTruthy();
    await act(async () => {
      slow.resolve(conversationsPage('Late chat'));
      await slow.promise;
    });
    expect(screen.queryByTestId('command-palette-loading-sessions')).toBeNull();
    expect(screen.getByTestId('command-palette-item-session.c0')).toBeTruthy();
  });

  it('caps each dynamic group so the palette stays compact', async () => {
    mocks.conversations.mockResolvedValue(conversationsPage(...Array.from({ length: 30 }, (_, i) => `Chat ${i}`)));
    render(<CommandPalette open onClose={vi.fn()} />);
    await screen.findByTestId('command-palette-item-session.c0');
    const sessionRows = () =>
      within(screen.getByTestId('command-palette-group-sessions')).getAllByRole('option').length;
    expect(sessionRows()).toBe(5);
    type('chat');
    expect(sessionRows()).toBe(8);
  });

  it('reuses cached results within the TTL and refetches after it', async () => {
    const now = vi.spyOn(Date, 'now');
    now.mockReturnValue(1_000_000);
    const { rerender } = render(<CommandPalette open onClose={vi.fn()} />);
    await screen.findByTestId('command-palette-item-session.c0');
    expect(mocks.conversations).toHaveBeenCalledTimes(1);

    rerender(<CommandPalette open={false} onClose={vi.fn()} />);
    rerender(<CommandPalette open onClose={vi.fn()} />);
    expect(screen.getByTestId('command-palette-item-session.c0')).toBeTruthy();
    expect(mocks.conversations).toHaveBeenCalledTimes(1);

    rerender(<CommandPalette open={false} onClose={vi.fn()} />);
    now.mockReturnValue(1_000_000 + PALETTE_DYNAMIC_TTL_MS + 1);
    rerender(<CommandPalette open onClose={vi.fn()} />);
    await waitFor(() => expect(mocks.conversations).toHaveBeenCalledTimes(2));
  });
});

describe('CommandPalette files and plugin commands', () => {
  beforeEach(() => {
    for (const m of Object.values(mocks)) m.mockReset();
    resetPaletteDynamicCache();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    seedDefaults();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('does not list files when no conversation workspace is bound', async () => {
    render(<CommandPalette open onClose={vi.fn()} />);
    await screen.findByTestId('command-palette-item-session.c0');
    expect(mocks.listFiles).not.toHaveBeenCalled();
    expect(groups()).toEqual(['navigation', 'sessions', 'workItems', 'actions', 'agents', 'settings']);
  });

  it('lists workspace files and opens the in-app preview', async () => {
    mocks.conversation.mockReturnValue({ workspace: '/ws' });
    mocks.listFiles.mockResolvedValue([
      { name: 'notes.md', relativePath: 'docs/notes.md', fullPath: '/ws/docs/notes.md' },
    ]);
    const onClose = vi.fn();
    render(<CommandPalette open onClose={onClose} />);
    await screen.findByTestId('command-palette-item-file.docs/notes.md');
    expect(groups()).toContain('files');
    expect(mocks.listFiles).toHaveBeenCalledWith({ root: '/ws' });
    fireEvent.click(screen.getByTestId('command-palette-item-file.docs/notes.md'));
    await waitFor(() => expect(mocks.launchPreview).toHaveBeenCalledTimes(1));
    expect(mocks.launchPreview).toHaveBeenCalledWith(
      expect.objectContaining({
        relativePath: 'docs/notes.md',
        originalPath: '/ws/docs/notes.md',
        file_name: 'notes.md',
        contentType: 'markdown',
        editable: true,
      })
    );
    expect(mocks.navigate).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it('invokes a plugin command and opens the hinted panel', async () => {
    mocks.getCommands.mockResolvedValue([{ id: 'ext-notes-open', extensionName: 'notes', title: 'Open notes' }]);
    mocks.invokeCommand.mockResolvedValue({
      status: 'accepted',
      command: { id: 'ext-notes-open', extensionName: 'notes', title: 'Open notes' },
      openPanel: {
        id: 'ext-notes-panel',
        extensionName: 'notes',
        title: 'Notes',
        entryPoint: '/api/extensions/notes/assets/panel.html',
      },
    });
    const onClose = vi.fn();
    render(<CommandPalette open onClose={onClose} />);
    await screen.findByTestId('command-palette-item-command.notes.ext-notes-open');
    expect(groups()).toContain('commands');
    fireEvent.click(screen.getByTestId('command-palette-item-command.notes.ext-notes-open'));
    await waitFor(() =>
      expect(mocks.invokeCommand).toHaveBeenCalledWith({ id: 'ext-notes-open', extensionName: 'notes' })
    );
    expect(mocks.openPanel).toHaveBeenCalledWith('ext-notes-panel');
    expect(mocks.navigate).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });
});

describe('CommandPalette 2.0 (3.0 V9)', () => {
  beforeEach(() => {
    for (const m of Object.values(mocks)) m.mockReset();
    resetPaletteDynamicCache();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    seedDefaults();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('lists "Needs you" first and opens a row with its number key', async () => {
    mocks.inbox.mockResolvedValue({
      unread_count: 1,
      items: [
        {
          id: 'i1',
          kind: 'approval',
          source_kind: 'task',
          source_id: 't9',
          task_session_id: 't9',
          title: 'Approve plan',
          created_at: 2,
        },
        {
          id: 'i2',
          kind: 'completed',
          source_kind: 'task',
          source_id: 't8',
          task_session_id: 't8',
          title: 'Done',
          created_at: 3,
        },
      ],
    });
    const onClose = vi.fn();
    render(<CommandPalette open onClose={onClose} />);
    await screen.findByTestId('command-palette-item-needsYou.task:t9');
    expect(groups()[0]).toBe('needsYou');
    expect(screen.queryByTestId('command-palette-item-needsYou.task:t8')).toBeNull();
    key('1');
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/tasks?task=t9'));
  });

  it('merges full-text message hits and opens the conversation at the message', async () => {
    mocks.searchMessages.mockResolvedValue({
      items: [
        {
          conversation: { id: 'c7', name: 'Launch notes' },
          message_id: 'm42',
          message_type: 'text',
          message_created_at: 1,
          preview_text: 'the rollout checklist is ready',
        },
      ],
      total: 1,
      page: 1,
      page_size: 8,
      has_more: false,
    });
    render(<CommandPalette open onClose={vi.fn()} />);
    await screen.findByTestId('command-palette-item-session.c0');
    type('rollout');
    const row = await screen.findByTestId('command-palette-item-message.m42');
    expect(mocks.searchMessages).toHaveBeenCalledWith({ keyword: 'rollout', page: 1, page_size: 8 });
    expect(row.textContent).toContain('rollout checklist');
    fireEvent.click(row);
    expect(mocks.navigate).toHaveBeenCalledWith('/conversation/c7', {
      state: { targetMessageId: 'm42', fromConversationSearch: true },
    });
  });

  it('does not search messages for a single character', async () => {
    vi.useFakeTimers();
    render(<CommandPalette open onClose={vi.fn()} />);
    type('r');
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(mocks.searchMessages).not.toHaveBeenCalled();
  });

  it('starts a task with the typed text when nothing matches', async () => {
    render(<CommandPalette open onClose={vi.fn()} />);
    await screen.findByTestId('command-palette-item-session.c0');
    type('plan the offsite');
    await waitFor(() => expect(mocks.searchMessages).toHaveBeenCalled());
    fireEvent.click(await screen.findByTestId('command-palette-item-create.task'));
    expect(mocks.navigate).toHaveBeenCalledWith('/tasks?new=1&prompt=plan+the+offsite');
  });
});
