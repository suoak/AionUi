/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect } from 'react';

import { ipcBridge } from '@/common';
import { conversationWorktreeId } from '@/renderer/pages/conversation/fanout/worktreeModel';
import { isElectronDesktop } from '@/renderer/utils/platform';
import { publishTerminalCwd } from './terminalDrawerStore';

/**
 * The terminal drawer follows the conversation on screen: its worktree when it
 * has one (resolved from Core), otherwise its workspace folder.
 */
export function usePublishConversationTerminalCwd(conversationId: string | undefined, extra: unknown): void {
  const worktreeId = conversationWorktreeId(extra);
  const workspace = (extra as { workspace?: unknown } | undefined)?.workspace;
  const workspacePath = typeof workspace === 'string' ? workspace : undefined;
  useEffect(() => {
    if (!conversationId || !isElectronDesktop()) return undefined;
    if (!worktreeId) {
      publishTerminalCwd(workspacePath);
      return undefined;
    }
    let cancelled = false;
    ipcBridge.worktree.get
      .invoke({ id: worktreeId })
      .then((info) => {
        if (!cancelled) publishTerminalCwd(info?.path || workspacePath);
      })
      .catch(() => {
        if (!cancelled) publishTerminalCwd(workspacePath);
      });
    return () => {
      cancelled = true;
    };
  }, [conversationId, worktreeId, workspacePath]);
}
