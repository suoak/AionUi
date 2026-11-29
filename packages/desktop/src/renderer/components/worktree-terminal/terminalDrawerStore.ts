/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * 3.0 V4: state of the bottom terminal drawer (Cmd/Ctrl+J).
 *
 * - `open` and `height` are remembered across reloads.
 * - `cwd` is published by the conversation route: the conversation's worktree
 *   when it has one, otherwise its workspace folder. It is kept when the user
 *   leaves the conversation routes, so a running shell survives a detour to
 *   Tasks or Settings; the drawer only remounts the shell when the cwd changes.
 */

import { useSyncExternalStore } from 'react';

import { isPlatformPrimaryModifier } from '@/renderer/utils/ui/keyboardShortcuts';

export const TERMINAL_DRAWER_MIN_PX = 140;
export const TERMINAL_DRAWER_DEFAULT_PX = 260;

const OPEN_KEY = 'terminal-drawer-open';
const HEIGHT_KEY = 'terminal-drawer-height-px';

/** Mod+J toggles the drawer even while the shell has focus, so xterm must not eat it. */
export const isTerminalDrawerChord = (event: KeyboardEvent): boolean =>
  isPlatformPrimaryModifier(event) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'j';

export type TerminalDrawerState = {
  open: boolean;
  heightPx: number;
  cwd: string | null;
};

const readOpen = (): boolean => {
  try {
    return localStorage.getItem(OPEN_KEY) === '1';
  } catch {
    return false;
  }
};

const readHeight = (): number => {
  try {
    const value = Number(localStorage.getItem(HEIGHT_KEY));
    return Number.isFinite(value) && value >= TERMINAL_DRAWER_MIN_PX ? value : TERMINAL_DRAWER_DEFAULT_PX;
  } catch {
    return TERMINAL_DRAWER_DEFAULT_PX;
  }
};

const write = (key: string, value: string): void => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore persistence errors
  }
};

let state: TerminalDrawerState | null = null;
const listeners = new Set<() => void>();

const current = (): TerminalDrawerState => {
  if (!state) state = { open: readOpen(), heightPx: readHeight(), cwd: null };
  return state;
};

const update = (patch: Partial<TerminalDrawerState>): void => {
  const prev = current();
  const next = { ...prev, ...patch };
  if (next.open === prev.open && next.heightPx === prev.heightPx && next.cwd === prev.cwd) return;
  state = next;
  for (const listener of listeners) listener();
};

export const getTerminalDrawerState = (): TerminalDrawerState => current();

export const setTerminalDrawerOpen = (open: boolean): void => {
  write(OPEN_KEY, open ? '1' : '0');
  update({ open });
};

export const toggleTerminalDrawer = (): void => setTerminalDrawerOpen(!current().open);

export const setTerminalDrawerHeight = (heightPx: number): void => {
  const value = Math.max(TERMINAL_DRAWER_MIN_PX, Math.round(heightPx));
  write(HEIGHT_KEY, String(value));
  update({ heightPx: value });
};

/** Called by the conversation route; `null`/empty is ignored so the last shell stays. */
export const publishTerminalCwd = (cwd: string | null | undefined): void => {
  if (cwd) update({ cwd });
};

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useTerminalDrawer = (): TerminalDrawerState =>
  useSyncExternalStore(subscribe, getTerminalDrawerState, getTerminalDrawerState);

/** Test hook: reset module state (re-reads storage on next access). */
export const resetTerminalDrawerForTests = (): void => {
  state = null;
  listeners.clear();
};
