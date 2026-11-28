/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { ipcBridge } from '@/common';
import type { TaskBoardItem } from '@/common/types/agent/taskSession';
import { laneForItem, needsYouReasonForItem } from '@/renderer/pages/tasks/laneModel';
import type { NeedsYouReason } from '@/renderer/hooks/system/needsYou/needsYouModel';
import { getNeedsYouState, refreshNeedsYou } from '@/renderer/hooks/system/needsYou/needsYouStore';
import { NEEDS_YOU_LIMIT, type PaletteCommand } from './commandRegistry';

/**
 * Dynamic palette entries (Sessions, Work items, Files, Agents, plugin commands).
 *
 * In-app only (D11-k3): every loader goes through an existing renderer bridge
 * the pages already use, never a new route, and never a shell. Sessions / work
 * items / agents still open a `path`. Files open the in-app preview; plugin
 * commands POST `/api/extensions/commands/invoke` and may open a panel.
 * Loaders fail soft: a rejected or malformed response yields `[]` so the
 * static commands stay usable.
 */

const taskSubtitleKey = (item: TaskBoardItem): string => {
  const reason = needsYouReasonForItem(item);
  return reason ? `conversation.taskBoard.needsYou.${reason}` : `conversation.taskBoard.lanes.${laneForItem(item)}`;
};

/** How many rows each source keeps in memory (display caps are smaller). */
export const DYNAMIC_SOURCE_CAP = 50;
const SESSIONS_FETCH_LIMIT = 100;

export type DynamicSourceKey = 'needsYou' | 'sessions' | 'workItems' | 'files' | 'agents' | 'commands';

export type DynamicLoaderContext = { workspace?: string };

const byRecencyDesc = (a: PaletteCommand, b: PaletteCommand) => (b.recency ?? 0) - (a.recency ?? 0);

const clean = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

export async function loadSessionCommands(): Promise<PaletteCommand[]> {
  const page = await ipcBridge.database.getUserConversations.invoke({ limit: SESSIONS_FETCH_LIMIT });
  const items = Array.isArray(page?.items) ? page.items : [];
  return items
    .filter((conv) => {
      if (!conv || typeof conv.id !== 'string' || !conv.id) return false;
      // Same visibility rule as the sider history: hide health-check and team rows.
      const extra = conv.extra as { is_health_check?: boolean; team_id?: string; teamId?: string } | undefined;
      return extra?.is_health_check !== true && !extra?.team_id && !extra?.teamId;
    })
    .map(
      (conv): PaletteCommand => ({
        id: `session.${conv.id}`,
        title: clean(conv.name),
        group: 'sessions',
        path: `/conversation/${encodeURIComponent(conv.id)}`,
        keywords: [clean(conv.desc), 'session', 'conversation', 'chat'].filter(Boolean),
        recency: typeof conv.modified_at === 'number' ? conv.modified_at : conv.created_at,
      })
    )
    .toSorted(byRecencyDesc)
    .slice(0, DYNAMIC_SOURCE_CAP);
}

export async function loadWorkItemCommands(): Promise<PaletteCommand[]> {
  const [boardResult, cronResult] = await Promise.allSettled([
    ipcBridge.taskSession.board.get.invoke({}),
    ipcBridge.cron.listJobs.invoke(),
  ]);

  const tasks: PaletteCommand[] = [];
  if (boardResult.status === 'fulfilled' && Array.isArray(boardResult.value?.columns)) {
    for (const column of boardResult.value.columns) {
      if (column.board_status === 'cancelled' || !Array.isArray(column.items)) continue;
      for (const item of column.items) {
        if (!item || typeof item.id !== 'string' || !item.id) continue;
        tasks.push({
          id: `workItem.task.${item.id}`,
          title: clean(item.title),
          group: 'workItems',
          path: `/tasks?task=${encodeURIComponent(item.id)}`,
          // Same words as the task card: the reason when it needs you, else its lane
          // (a failed run sits in an in-progress column but is not "in progress").
          subtitleKey: taskSubtitleKey({ ...item, board_status: item.board_status ?? column.board_status }),
          keywords: [...(Array.isArray(item.labels) ? item.labels : []), 'task', 'board', 'work item'],
          recency: item.updated_at,
        });
      }
    }
  } else if (boardResult.status === 'rejected') {
    console.warn('[command-palette] task board unavailable', boardResult.reason);
  }

  const jobs: PaletteCommand[] = [];
  if (cronResult.status === 'fulfilled' && Array.isArray(cronResult.value)) {
    for (const job of cronResult.value) {
      if (!job || typeof job.id !== 'string' || !job.id) continue;
      jobs.push({
        id: `workItem.scheduled.${job.id}`,
        title: clean(job.name),
        group: 'workItems',
        path: `/scheduled/${encodeURIComponent(job.id)}`,
        subtitleKey: job.enabled
          ? 'common.commandPalette.badge.scheduled'
          : 'common.commandPalette.badge.scheduledPaused',
        keywords: [clean(job.description), 'scheduled', 'cron', 'timer'].filter(Boolean),
        recency: job.metadata?.updated_at ?? job.metadata?.created_at,
      });
    }
  } else if (cronResult.status === 'rejected') {
    console.warn('[command-palette] scheduled jobs unavailable', cronResult.reason);
  }

  if (boardResult.status === 'rejected' && cronResult.status === 'rejected') {
    throw boardResult.reason;
  }
  return [...tasks, ...jobs].toSorted(byRecencyDesc).slice(0, DYNAMIC_SOURCE_CAP);
}

/**
 * Agents come from the Agent Center catalog, which the backend already filters
 * by E12 `agent_run_permissions`; the palette only opens the detail page, where
 * running stays behind the existing run-plan gate.
 */
export async function loadAgentCommands(): Promise<PaletteCommand[]> {
  const scopes = ['mine', 'team', 'enterprise'] as const;
  const results = await Promise.allSettled(scopes.map((scope) => ipcBridge.agentCenter.list.invoke({ scope })));
  if (results.every((r) => r.status === 'rejected')) {
    throw (results[0] as PromiseRejectedResult).reason;
  }
  const seen = new Set<string>();
  const out: PaletteCommand[] = [];
  for (const result of results) {
    if (result.status !== 'fulfilled' || !Array.isArray(result.value)) continue;
    for (const entry of result.value) {
      const assistant = entry?.assistant;
      if (!assistant || typeof assistant.id !== 'string' || !assistant.id || seen.has(assistant.id)) continue;
      if (assistant.enabled === false) continue;
      seen.add(assistant.id);
      out.push({
        id: `agent.${assistant.id}`,
        title: clean(assistant.name) || assistant.id,
        group: 'agents',
        path: `/agents/${encodeURIComponent(assistant.id)}`,
        subtitleKey: 'common.commandPalette.badge.agent',
        keywords: [
          clean(assistant.description),
          ...Object.values(assistant.name_i18n ?? {}),
          'agent',
          'assistant',
        ].filter((k): k is string => typeof k === 'string' && k.length > 0),
        recency: assistant.last_used_at,
      });
    }
  }
  return out.toSorted(byRecencyDesc).slice(0, DYNAMIC_SOURCE_CAP);
}

/**
 * Workspace files for the current conversation. Empty when no workspace is
 * bound (palette on the board / settings / home). Opens via in-app preview.
 */
export async function loadFileCommands(workspace?: string): Promise<PaletteCommand[]> {
  const root = clean(workspace);
  if (!root) return [];
  const files = await ipcBridge.fs.listWorkspaceFiles.invoke({ root });
  if (!Array.isArray(files)) return [];
  return files
    .filter((file) => file && clean(file.relativePath) && clean(file.name))
    .map((file): PaletteCommand => {
      const relativePath = clean(file.relativePath);
      return {
        id: `file.${relativePath}`,
        title: clean(file.name),
        group: 'files',
        action: 'open-file',
        file: {
          name: clean(file.name),
          relativePath,
          fullPath: clean(file.fullPath),
        },
        subtitle: relativePath,
        keywords: [relativePath, 'file', 'preview'],
      };
    })
    .slice(0, DYNAMIC_SOURCE_CAP);
}

/**
 * Curated plugin commands from GET /api/extensions/commands (Host already
 * applies listing authorization). Invoke is a Host ack and may hint a panel.
 */
export async function loadPluginCommands(): Promise<PaletteCommand[]> {
  const items = await ipcBridge.extensions.getCommands.invoke();
  if (!Array.isArray(items)) return [];
  return items
    .filter((item) => item && clean(item.id) && clean(item.extensionName))
    .map((item): PaletteCommand => {
      const id = clean(item.id);
      const extensionName = clean(item.extensionName);
      const title = clean(item.title) || id;
      const keybinding = clean(item.keybinding);
      return {
        id: `command.${extensionName}.${id}`,
        title,
        group: 'commands',
        action: 'invoke-command',
        pluginCommand: { id, extensionName },
        subtitle: [extensionName, keybinding].filter(Boolean).join(' · '),
        keywords: [extensionName, keybinding, id, 'plugin', 'command', 'extension'].filter(Boolean),
      };
    })
    .slice(0, DYNAMIC_SOURCE_CAP);
}

/**
 * 3.0 V9 "Needs you": the shared needs-you list (Needs-you lane tasks, open
 * approvals / blocked turns, waiting conversations), refreshed on open so
 * the rows match the sider, bell, status bar and Dock count. At most six
 * (number keys 1–6).
 */
export async function loadNeedsYouCommands(): Promise<PaletteCommand[]> {
  await refreshNeedsYou();
  return getNeedsYouState()
    .entries.slice(0, NEEDS_YOU_LIMIT)
    .map(
      (entry): PaletteCommand => ({
        id: `needsYou.${entry.key}`,
        title: clean(entry.title),
        group: 'needsYou',
        path: entry.path,
        subtitleKey: NEEDS_YOU_SUBTITLE[entry.reason],
        keywords: ['needs you', 'inbox'],
        recency: entry.at,
      })
    );
}

const NEEDS_YOU_SUBTITLE: Record<NeedsYouReason, string> = {
  approval: 'common.commandPalette.needsYou.approval',
  blocked: 'common.commandPalette.needsYou.blocked',
  waiting: 'common.commandPalette.needsYou.waiting',
  plan_approval: 'conversation.taskBoard.needsYou.plan_approval',
  tool_permission: 'conversation.taskBoard.needsYou.tool_permission',
  review: 'conversation.taskBoard.needsYou.review',
  failed: 'conversation.taskBoard.needsYou.failed',
  merge_conflict: 'conversation.taskBoard.needsYou.merge_conflict',
  input: 'conversation.taskBoard.needsYou.input',
};

export const DYNAMIC_LOADERS: Record<DynamicSourceKey, (ctx?: DynamicLoaderContext) => Promise<PaletteCommand[]>> = {
  needsYou: () => loadNeedsYouCommands(),
  sessions: () => loadSessionCommands(),
  workItems: () => loadWorkItemCommands(),
  agents: () => loadAgentCommands(),
  files: (ctx) => loadFileCommands(ctx?.workspace),
  commands: () => loadPluginCommands(),
};
