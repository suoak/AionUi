/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { WorktreeTerminalPanel } from '@/renderer/components/worktree-terminal';
import {
  TERMINAL_DRAWER_MIN_PX,
  setTerminalDrawerHeight,
  setTerminalDrawerOpen,
  useTerminalDrawer,
} from '@/renderer/components/worktree-terminal/terminalDrawerStore';

/** Leave at least this much of the window (titlebar, main row, status bar) above and around the drawer. */
const WINDOW_RESERVE_PX = 280;

const useWindowHeight = (): number => {
  const [height, setHeight] = useState(() => (typeof window === 'undefined' ? 800 : window.innerHeight));
  useEffect(() => {
    const onResize = () => setHeight(window.innerHeight);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return height;
};

export type TerminalDrawerProps = {
  /** Shown on conversation / team routes only; elsewhere it is hidden but kept mounted. */
  visible: boolean;
};

/**
 * 3.0 V4: bottom terminal drawer (Cmd/Ctrl+J), desktop app only (the PTY lives in
 * the Electron main process). The shell follows the current conversation's
 * worktree or workspace folder and keeps running while the drawer is closed;
 * open state and height are remembered.
 */
export const TerminalDrawer: React.FC<TerminalDrawerProps> = ({ visible }) => {
  const { t } = useTranslation();
  const { open, heightPx, cwd } = useTerminalDrawer();
  // Mount the terminal on first open only; afterwards keep it so the shell survives closing.
  const [mounted, setMounted] = useState(open);
  useEffect(() => {
    if (open) setMounted(true);
  }, [open]);
  const [dragHeight, setDragHeight] = useState<number | null>(null);
  const dragRef = useRef<{ startY: number; startHeight: number } | null>(null);

  const windowHeight = useWindowHeight();
  const maxPx = Math.max(TERMINAL_DRAWER_MIN_PX, windowHeight - WINDOW_RESERVE_PX);
  const clamp = (value: number) => Math.min(maxPx, Math.max(TERMINAL_DRAWER_MIN_PX, value));
  const height = clamp(dragHeight ?? heightPx);
  const shown = open && visible;

  if (!mounted) return null;

  return (
    <section
      data-terminal-drawer
      data-testid='terminal-drawer'
      aria-label={t('conversation.worktreeTerminal.title')}
      className='relative flex-shrink-0 bg-1 border-0 border-t border-solid border-[var(--bg-3)]'
      style={{ height: `${height}px`, display: shown ? undefined : 'none' }}
    >
      <div
        role='separator'
        aria-orientation='horizontal'
        aria-label={t('conversation.worktreeTerminal.resize')}
        data-testid='terminal-drawer-resize'
        className='absolute inset-x-0 -top-3px h-6px cursor-row-resize z-10 hover:bg-[rgba(var(--primary-6),0.3)]'
        onPointerDown={(event) => {
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          dragRef.current = { startY: event.clientY, startHeight: height };
          setDragHeight(height);
        }}
        onPointerMove={(event) => {
          if (!dragRef.current) return;
          setDragHeight(clamp(dragRef.current.startHeight + dragRef.current.startY - event.clientY));
        }}
        onPointerUp={(event) => {
          if (!dragRef.current) return;
          dragRef.current = null;
          event.currentTarget.releasePointerCapture(event.pointerId);
          if (dragHeight !== null) setTerminalDrawerHeight(dragHeight);
          setDragHeight(null);
        }}
      />
      <WorktreeTerminalPanel
        key={cwd ?? 'no-cwd'}
        cwd={cwd ?? undefined}
        onClose={() => setTerminalDrawerOpen(false)}
      />
    </section>
  );
};

export default TerminalDrawer;
