/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import type { NavigateFunction } from 'react-router-dom';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const testState = vi.hoisted(() => ({ desktop: true, mac: true }));

vi.mock('react-router-dom', () => ({
  useLocation: () => ({ pathname: '/conversation/c1', search: '', hash: '' }),
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('@/renderer/pages/conversation/GroupedHistory/hooks/useVisibleConversationIds', () => ({
  useVisibleConversationIds: () => [],
}));
vi.mock('@/renderer/utils/platform', () => ({
  isElectronDesktop: () => testState.desktop,
  isMacOS: () => testState.mac,
}));
vi.mock('@/renderer/components/worktree-terminal', () => ({
  WorktreeTerminalPanel: ({ cwd, onClose }: { cwd?: string; onClose?: () => void }) => (
    <div data-testid='panel'>
      <span data-testid='panel-cwd'>{cwd ?? ''}</span>
      <div className='xterm'>
        <textarea data-testid='xterm-input' />
      </div>
      <button type='button' data-testid='panel-close' onClick={onClose} />
    </div>
  ),
}));

import { TerminalDrawer } from '@/renderer/components/layout/TerminalDrawer';
import {
  TERMINAL_DRAWER_DEFAULT_PX,
  TERMINAL_DRAWER_MIN_PX,
  getTerminalDrawerState,
  publishTerminalCwd,
  resetTerminalDrawerForTests,
  setTerminalDrawerHeight,
  setTerminalDrawerOpen,
  toggleTerminalDrawer,
} from '@/renderer/components/worktree-terminal/terminalDrawerStore';
import { useConversationShortcuts } from '@/renderer/hooks/ui/useConversationShortcuts';
import { WORKSPACE_TOGGLE_EVENT } from '@/renderer/utils/workspace/workspaceEvents';

const press = (target: EventTarget, init: KeyboardEventInit): KeyboardEvent => {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
};

beforeEach(() => {
  localStorage.clear();
  resetTerminalDrawerForTests();
  testState.desktop = true;
  testState.mac = true;
});
afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

describe('terminal drawer store', () => {
  it('remembers open state and height, and keeps the last cwd', () => {
    expect(getTerminalDrawerState()).toEqual({ open: false, heightPx: TERMINAL_DRAWER_DEFAULT_PX, cwd: null });
    toggleTerminalDrawer();
    setTerminalDrawerHeight(20);
    publishTerminalCwd('/repo/wt-1');
    publishTerminalCwd(undefined);
    expect(getTerminalDrawerState()).toEqual({ open: true, heightPx: TERMINAL_DRAWER_MIN_PX, cwd: '/repo/wt-1' });
    resetTerminalDrawerForTests();
    expect(getTerminalDrawerState()).toEqual({ open: true, heightPx: TERMINAL_DRAWER_MIN_PX, cwd: null });
  });
});

describe('V4 shortcuts', () => {
  const renderShortcuts = () =>
    renderHook(() =>
      useConversationShortcuts({ navigate: vi.fn() as unknown as NavigateFunction, toggleSider: vi.fn() })
    );

  it('Cmd+J toggles the terminal drawer; Ctrl+J is left alone on macOS', () => {
    renderShortcuts();
    const cmd = press(window, { key: 'j', metaKey: true });
    expect(cmd.defaultPrevented).toBe(true);
    expect(getTerminalDrawerState().open).toBe(true);
    const ctrl = press(window, { key: 'j', ctrlKey: true });
    expect(ctrl.defaultPrevented).toBe(false);
    expect(getTerminalDrawerState().open).toBe(true);
  });

  it('Cmd+J closes the drawer while the shell has focus', () => {
    setTerminalDrawerOpen(true);
    publishTerminalCwd('/repo');
    renderShortcuts();
    render(<TerminalDrawer visible />);
    press(screen.getByTestId('xterm-input'), { key: 'j', metaKey: true });
    expect(getTerminalDrawerState().open).toBe(false);
  });

  it('Cmd+E toggles the workspace panel like Cmd+L', () => {
    const onToggle = vi.fn((event: Event) => event.preventDefault());
    window.addEventListener(WORKSPACE_TOGGLE_EVENT, onToggle);
    renderShortcuts();
    expect(press(window, { key: 'e', metaKey: true }).defaultPrevented).toBe(true);
    expect(press(window, { key: 'l', metaKey: true }).defaultPrevented).toBe(true);
    expect(onToggle).toHaveBeenCalledTimes(2);
    window.removeEventListener(WORKSPACE_TOGGLE_EVENT, onToggle);
  });

  it('does nothing in the WebUI (no PTY there)', () => {
    testState.desktop = false;
    renderShortcuts();
    expect(press(window, { key: 'j', metaKey: true }).defaultPrevented).toBe(false);
    expect(getTerminalDrawerState().open).toBe(false);
  });
});

describe('TerminalDrawer', () => {
  it('mounts on first open, follows the cwd and keeps the shell mounted when closed', () => {
    publishTerminalCwd('/repo/wt-1');
    const { rerender } = render(<TerminalDrawer visible />);
    expect(screen.queryByTestId('terminal-drawer')).not.toBeInTheDocument();

    act(() => setTerminalDrawerOpen(true));
    expect(screen.getByTestId('terminal-drawer')).toBeVisible();
    expect(screen.getByTestId('panel-cwd')).toHaveTextContent('/repo/wt-1');
    expect(screen.getByTestId('terminal-drawer').style.height).toBe(`${TERMINAL_DRAWER_DEFAULT_PX}px`);

    fireEvent.click(screen.getByTestId('panel-close'));
    expect(getTerminalDrawerState().open).toBe(false);
    expect(screen.getByTestId('terminal-drawer').style.display).toBe('none');
    expect(screen.getByTestId('panel')).toBeInTheDocument();

    act(() => setTerminalDrawerOpen(true));
    rerender(<TerminalDrawer visible={false} />);
    expect(screen.getByTestId('terminal-drawer').style.display).toBe('none');
  });
});
