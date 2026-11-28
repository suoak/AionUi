/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  inbox: vi.fn(),
  waiting: vi.fn((): string[] => []),
  name: vi.fn((_id: string): string | undefined => undefined),
}));

vi.mock('@/common', () => ({
  ipcBridge: { inbox: { list: { invoke: mocks.inbox } } },
}));

vi.mock('@/renderer/pages/conversation/GroupedHistory/hooks/useConversationListSync', () => ({
  getWaitingConfirmationConversationIds: () => mocks.waiting(),
  getSnapshotConversationName: (id: string) => mocks.name(id),
  subscribeConversationListChanges: () => () => {},
}));

import {
  NEEDS_YOU_LIMIT,
  buildCreateCommands,
  buildPaletteSections,
  type PaletteCommand,
} from '@/renderer/components/command-palette/commandRegistry';
import { loadNeedsYouCommands } from '@/renderer/components/command-palette/dynamicCommands';
import { runPaletteCommand } from '@/renderer/components/command-palette/runPaletteCommand';
import { resetNeedsYouStoreForTests } from '@/renderer/hooks/system/needsYou/needsYouStore';

const item = (id: string, kind: string, more: Record<string, unknown> = {}) => ({
  id,
  kind,
  source_kind: 'conversation',
  source_id: id,
  title: `Item ${id}`,
  created_at: Number(id.replace(/\D/g, '')) || 1,
  ...more,
});

const t = (key: string, opts?: Record<string, unknown>) => `${key}:${String(opts?.text ?? '')}`;

describe('Cmd+K "Needs you" (3.0 V9)', () => {
  beforeEach(() => {
    resetNeedsYouStoreForTests();
    mocks.inbox.mockReset();
    mocks.waiting.mockReset().mockReturnValue([]);
    mocks.name.mockReset().mockReturnValue(undefined);
  });

  it('lists open approvals and blocked items newest first, one row per place', async () => {
    mocks.inbox.mockResolvedValue({
      unread_count: 0,
      items: [
        item('i1', 'approval', { conversation_id: 'c1' }),
        item('i2', 'blocked', { task_session_id: 't2' }),
        item('i3', 'completed', { conversation_id: 'c3' }),
        item('i4', 'failed', { conversation_id: 'c4' }),
        item('i5', 'approval', { conversation_id: 'c5', resolved_at: 9 }),
        item('i6', 'approval', { conversation_id: 'c1' }),
        item('i7', 'approval'),
      ],
    });
    const rows = await loadNeedsYouCommands();
    expect(rows.map((r) => r.path)).toEqual(['/tasks?task=t2', '/conversation/c1']);
    expect(rows.every((r) => r.group === 'needsYou')).toBe(true);
    expect(rows[0].subtitleKey).toBe('common.commandPalette.needsYou.blocked');
  });

  it('adds conversations waiting on a confirmation and caps at six', async () => {
    mocks.inbox.mockResolvedValue({ unread_count: 0, items: [item('i1', 'approval', { conversation_id: 'c1' })] });
    mocks.waiting.mockReturnValue(['c1', 'w1', 'w2', 'w3', 'w4', 'w5', 'w6']);
    mocks.name.mockImplementation((id) => `Chat ${id}`);
    const rows = await loadNeedsYouCommands();
    expect(rows).toHaveLength(NEEDS_YOU_LIMIT);
    expect(rows.filter((r) => r.path === '/conversation/c1').length).toBeLessThanOrEqual(1);
    expect(rows.find((r) => r.id === 'needsYou.conversation:w1')?.title).toBe('Chat w1');
  });

  it('still lists waiting conversations when the inbox is unavailable', async () => {
    mocks.inbox.mockRejectedValue(new Error('404'));
    mocks.waiting.mockReturnValue(['w1']);
    expect((await loadNeedsYouCommands()).map((r) => r.id)).toEqual(['needsYou.conversation:w1']);
  });
});

describe('Cmd+K no-match create rows (3.0 V9)', () => {
  it('builds task and chat rows that carry the query', () => {
    expect(buildCreateCommands('   ', t)).toEqual([]);
    const [task, chat] = buildCreateCommands(' Draft Q3 plan ', t);
    expect(task.path).toBe('/tasks?new=1&prompt=Draft+Q3+plan');
    expect(task.title).toBe('common.commandPalette.create.task:Draft Q3 plan');
    expect(chat.path).toBe('/guid');
    expect(chat.pathState).toEqual({ prefillPrompt: 'Draft Q3 plan' });
  });

  it('shows create rows only when nothing else matches', () => {
    const session: PaletteCommand = { id: 's', group: 'sessions', title: 'Draft notes', path: '/s' };
    const withHit = buildPaletteSections([session, ...buildCreateCommands('draft', t)], 'draft');
    expect(withHit.map((s) => s.group)).toEqual(['sessions']);
    const none = buildPaletteSections([session, ...buildCreateCommands('zebra', t)], 'zebra');
    expect(none.map((s) => s.group)).toEqual(['create']);
  });

  it('passes router state through and toggles the theme', async () => {
    const navigate = vi.fn();
    const base = { navigate, launchPreview: vi.fn(), invokeCommand: vi.fn(), openPanel: vi.fn() };
    const [, chat] = buildCreateCommands('hello', t);
    expect(await runPaletteCommand(chat, base)).toBe('navigated');
    expect(navigate).toHaveBeenCalledWith('/guid', { state: { prefillPrompt: 'hello' } });

    const toggleTheme = vi.fn();
    const toggle: PaletteCommand = { id: 'action.toggle-theme', group: 'actions', title: 'x', action: 'toggle-theme' };
    expect(await runPaletteCommand(toggle, { ...base, toggleTheme })).toBe('toggled');
    expect(toggleTheme).toHaveBeenCalledTimes(1);
  });
});
