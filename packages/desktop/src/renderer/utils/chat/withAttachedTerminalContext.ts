/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { worktreePty } from '@/common/adapter/ipcBridge';
import { collectAttachedTerminalContext } from '@/common/worktreeTerminal/attachedTerminalContext';
import { isElectronDesktop, isWindows } from '@/renderer/utils/platform';

/**
 * If the user attached the worktree terminal for this conversation's
 * workspace, append a recent snapshot so the agent can read it. Fail-soft.
 *
 * The worktree terminal only exists in the desktop app. In WebUI nothing answers
 * the terminal bridge, so asking it would leave the send waiting forever.
 */
export async function withAttachedTerminalContext(input: string, workspacePath: string | undefined): Promise<string> {
  if (!isElectronDesktop()) return input;
  return collectAttachedTerminalContext(input, workspacePath, {
    list: () => worktreePty.list.invoke(),
    readForAgent: async (id) => (await worktreePty.readForAgent.invoke({ id })).data,
    caseInsensitiveCwd: isWindows(),
  });
}
