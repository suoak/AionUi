/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { worktreePty, type IWorktreePtySession } from '@/common/adapter/ipcBridge';
import { isElectronDesktop } from '@/renderer/utils/platform';
import { Button, Message, Space, Tooltip, Typography } from '@arco-design/web-react';
import { Close } from '@icon-park/react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  WORKTREE_TERMINAL_DEFAULT_AGENT_ATTACHED,
  WORKTREE_TERMINAL_DEFAULT_OPEN,
  nextAgentAttachState,
  nextTerminalOpenState,
  resolveWorktreeTerminalAvailability,
} from './worktreeTerminalState';
import { isTerminalDrawerChord } from './terminalDrawerStore';

const { Text, Title } = Typography;

export type WorktreeTerminalPanelProps = {
  /** Optional override for tests. */
  isDesktop?: boolean;
  /** Worktree / workspace cwd for the PTY. */
  cwd?: string;
  /**
   * Drawer mode (3.0 V4, Cmd/Ctrl+J): always open, fills its container, shows the
   * cwd and a close button instead of Show / Hide.
   */
  onClose?: () => void;
};

/**
 * E11 worktree terminal: xterm view + node-pty host (desktop).
 * Agent cannot read PTY output until the user attaches (explicit gate).
 */
const WorktreeTerminalPanel: React.FC<WorktreeTerminalPanelProps> = ({ isDesktop, cwd, onClose }) => {
  const drawer = Boolean(onClose);
  const { t } = useTranslation();
  const desktop = isDesktop ?? isElectronDesktop();
  const availability = resolveWorktreeTerminalAvailability(desktop);
  const [ownOpen, setOpen] = useState(WORKTREE_TERMINAL_DEFAULT_OPEN);
  const open = drawer || ownOpen;
  const [session, setSession] = useState<IWorktreePtySession | null>(null);
  const [agentAttached, setAgentAttached] = useState(WORKTREE_TERMINAL_DEFAULT_AGENT_ATTACHED);
  const [busy, setBusy] = useState(false);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const termRef = useRef<{
    cols: number;
    rows: number;
    write: (data: string) => void;
    dispose: () => void;
    focus: () => void;
    onData: (cb: (data: string) => void) => { dispose: () => void };
  } | null>(null);
  const fitRef = useRef<{ fit: () => void } | null>(null);

  const disposeTerminal = useCallback(() => {
    termRef.current?.dispose();
    termRef.current = null;
    fitRef.current = null;
  }, []);

  const ensureXterm = useCallback(async () => {
    if (!hostRef.current || termRef.current) return;
    const [{ Terminal }, { FitAddon }] = await Promise.all([import('@xterm/xterm'), import('@xterm/addon-fit')]);
    // CSS is side-effect; vite/electron-vite resolve package export.
    await import('@xterm/xterm/css/xterm.css');
    const term = new Terminal({
      convertEol: true,
      fontFamily: 'Menlo, Monaco, Consolas, monospace',
      fontSize: 12,
      theme: { background: '#1e1e1e' },
    });
    term.attachCustomKeyEventHandler((event) => !isTerminalDrawerChord(event));
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(hostRef.current);
    fit.fit();
    termRef.current = term;
    fitRef.current = fit;
  }, []);

  const startSession = useCallback(async () => {
    if (!desktop || !cwd) {
      Message.warning(t('conversation.worktreeTerminal.openWorkspaceWarning'));
      return;
    }
    setBusy(true);
    try {
      await ensureXterm();
      fitRef.current?.fit();
      const cols = termRef.current?.cols ?? 80;
      const rows = termRef.current?.rows ?? 24;
      const created = await worktreePty.create.invoke({ cwd, cols, rows });
      setSession(created);
      setAgentAttached(created.agentAttached);
      if (!created.available) {
        Message.warning(created.error ?? t('conversation.worktreeTerminal.ptyUnavailable'));
        termRef.current?.write(
          `\r\n[worktree-terminal] ${created.error ?? t('conversation.worktreeTerminal.ptyUnavailable')}\r\n`
        );
        return;
      }
      termRef.current?.focus();
    } catch (error) {
      Message.error(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }, [cwd, desktop, ensureXterm, t]);

  const stopSession = useCallback(async () => {
    if (!session) return;
    setBusy(true);
    try {
      await worktreePty.kill.invoke({ id: session.id });
    } catch {
      // ignore
    } finally {
      setSession(null);
      setAgentAttached(false);
      setBusy(false);
    }
  }, [session]);

  // Wire xterm input → PTY and PTY data → xterm
  useEffect(() => {
    if (!session?.available || !termRef.current) return;
    const term = termRef.current;
    const inputDisp = term.onData((data) => {
      void worktreePty.write.invoke({ id: session.id, data }).catch(() => {
        /* ignore write errors after kill */
      });
    });
    const offData = worktreePty.onData.on((event) => {
      if (event.id === session.id) term.write(event.data);
    });
    const offExit = worktreePty.onExit.on((event) => {
      if (event.id === session.id) {
        term.write(`\r\n[exit ${event.exitCode}]\r\n`);
        setSession(null);
        setAgentAttached(false);
      }
    });
    return () => {
      inputDisp.dispose();
      offData();
      offExit();
    };
  }, [session]);

  // Fit on open / resize
  useEffect(() => {
    if (!open) return;
    void ensureXterm().then(() => fitRef.current?.fit());
  }, [open, ensureXterm]);

  // Drawer mode: refit when the drawer is dragged taller / the window resizes,
  // and tell the PTY the new size so full-screen programs redraw correctly.
  const sessionId = session?.available ? session.id : null;
  useEffect(() => {
    const host = hostRef.current;
    if (!open || !host || typeof ResizeObserver === 'undefined') return;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const term = termRef.current;
        if (!term || !fitRef.current || host.clientHeight === 0) return;
        fitRef.current.fit();
        if (sessionId) {
          void worktreePty.resize.invoke({ id: sessionId, cols: term.cols, rows: term.rows }).catch(() => {
            /* session may have exited */
          });
        }
      });
    });
    observer.observe(host);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [open, sessionId]);

  useEffect(
    () => () => {
      void (async () => {
        if (session) {
          try {
            await worktreePty.kill.invoke({ id: session.id });
          } catch {
            // ignore
          }
        }
        disposeTerminal();
      })();
      // eslint-disable-next-line react-hooks/exhaustive-deps -- unmount cleanup only
    },
    []
  );

  const toggleAgentAttach = async () => {
    if (!session) return;
    const next = nextAgentAttachState(agentAttached);
    try {
      const updated = await worktreePty.setAgentAttached.invoke({ id: session.id, attached: next });
      setAgentAttached(updated.agentAttached);
      Message.info(
        updated.agentAttached
          ? t('conversation.worktreeTerminal.attachedHint')
          : t('conversation.worktreeTerminal.detachedHint')
      );
    } catch (error) {
      Message.error(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <div
      className={
        drawer
          ? 'worktree-terminal h-full min-h-0 flex flex-col'
          : 'worktree-terminal border-t border-[var(--color-border-2)]'
      }
      data-testid='worktree-terminal'
    >
      <div className='flex items-center justify-between px-12px py-8px gap-8px flex-shrink-0'>
        <div className='flex items-baseline gap-8px min-w-0'>
          <Title heading={6} className='!mb-0 shrink-0'>
            {t('conversation.worktreeTerminal.title')}
          </Title>
          {drawer && cwd ? (
            <Text type='secondary' className='text-12px truncate' title={cwd} data-testid='worktree-terminal-cwd'>
              {cwd}
            </Text>
          ) : null}
        </div>
        <Space size='mini' className='shrink-0'>
          {open && availability === 'desktop' ? (
            <>
              {!session ? (
                <Button size='mini' type='primary' loading={busy} onClick={() => void startSession()}>
                  {t('conversation.worktreeTerminal.start')}
                </Button>
              ) : (
                <>
                  <Button
                    size='mini'
                    status={agentAttached ? 'warning' : 'default'}
                    data-testid='worktree-terminal-agent-attach'
                    onClick={() => void toggleAgentAttach()}
                  >
                    {agentAttached
                      ? t('conversation.worktreeTerminal.detach')
                      : t('conversation.worktreeTerminal.attach')}
                  </Button>
                  <Button size='mini' loading={busy} onClick={() => void stopSession()}>
                    {t('conversation.worktreeTerminal.stop')}
                  </Button>
                </>
              )}
            </>
          ) : null}
          {onClose ? (
            <Tooltip content={t('common.close')} mini>
              <Button
                size='mini'
                type='text'
                aria-label={t('common.close')}
                data-testid='worktree-terminal-close'
                icon={<Close theme='outline' size='14' />}
                onClick={onClose}
              />
            </Tooltip>
          ) : (
            <Button
              size='mini'
              data-testid='worktree-terminal-toggle'
              onClick={() => setOpen((v) => nextTerminalOpenState(v))}
            >
              {open ? t('conversation.worktreeTerminal.hide') : t('conversation.worktreeTerminal.show')}
            </Button>
          )}
        </Space>
      </div>
      {open ? (
        <div
          className={drawer ? 'px-12px pb-8px flex-1 min-h-0 flex flex-col' : 'px-12px pb-12px'}
          data-testid='worktree-terminal-body'
        >
          {availability === 'webui-stub' ? (
            <Text type='secondary' data-testid='worktree-terminal-webui-stub'>
              {t('conversation.worktreeTerminal.desktopOnly')}
            </Text>
          ) : (
            <>
              <Text type='secondary' className={drawer ? 'block mb-6px text-12px truncate' : 'block mb-8px text-12px'}>
                {t('conversation.worktreeTerminal.attachHelp')}
              </Text>
              <div
                ref={hostRef}
                className={
                  drawer
                    ? 'xterm rounded-6px bg-[#1e1e1e] flex-1 min-h-0 overflow-hidden'
                    : 'xterm rounded-6px bg-[#1e1e1e] min-h-160px overflow-hidden'
                }
                data-testid='worktree-terminal-xterm'
              />
              {!cwd ? (
                <Text type='secondary' className='block mt-8px'>
                  {t('conversation.worktreeTerminal.selectWorkspace')}
                </Text>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
};

export default WorktreeTerminalPanel;
