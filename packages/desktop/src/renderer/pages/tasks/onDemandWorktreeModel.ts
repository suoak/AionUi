/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { isBackendHttpError } from '@/common/adapter/httpBridge';
import {
  TASK_WORKTREE_ERROR_CODES,
  TASK_WORKTREE_MODES,
  type TaskBoardItem,
  type TaskSession,
  type TaskWorktreeErrorCode,
  type TaskWorktreeMode,
} from '@/common/types/agent/taskSession';
import type { WorktreeInfo } from '@/common/types/worktree';

/** Same live set Core uses for "the task already has a worktree" (creating, ready, unbound). */
const LIVE_STATUSES: ReadonlySet<string> = new Set(['creating', 'ready', 'unbound']);

export const isTaskWorktreeMode = (value: unknown): value is TaskWorktreeMode =>
  typeof value === 'string' && (TASK_WORKTREE_MODES as readonly string[]).includes(value);

const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : null);

/**
 * The task's repo_path, from the board item or the session when a Core build
 * sends it. Core #344 stores repo_path but does not return it on reads.
 */
export const taskRepoPath = (
  task: Pick<TaskBoardItem, 'repo_path'> | null | undefined,
  session: Pick<TaskSession, 'repo_path'> | null | undefined
): string | null => text(task?.repo_path) ?? text(session?.repo_path);

/** Stored mode when exposed; `null` when Core does not report it (then treated as the default). */
export const taskWorktreeMode = (
  task: Pick<TaskBoardItem, 'worktree_mode'> | null | undefined,
  session: Pick<TaskSession, 'worktree_mode'> | null | undefined
): TaskWorktreeMode | null => {
  if (isTaskWorktreeMode(task?.worktree_mode)) return task.worktree_mode;
  if (isTaskWorktreeMode(session?.worktree_mode)) return session.worktree_mode;
  return null;
};

/**
 * Folder a started task runs in, from its conversation (`extra.workspace`).
 * Core writes repo_path there when the run has no worktree (on_demand / none /
 * non-git folder). A temporary workspace is not a repository.
 */
export const conversationWorkspace = (conversation: unknown): string | null => {
  if (!conversation || typeof conversation !== 'object') return null;
  const extra = (conversation as { extra?: unknown }).extra;
  if (!extra || typeof extra !== 'object') return null;
  const record = extra as { workspace?: unknown; is_temporary_workspace?: unknown };
  if (record.is_temporary_workspace === true) return null;
  return text(record.workspace);
};

/** Worktree id bound to the conversation, if Core recorded one. */
export const conversationWorktreeId = (conversation: unknown): string | null => {
  if (!conversation || typeof conversation !== 'object') return null;
  const direct = text((conversation as { worktree_id?: unknown }).worktree_id);
  if (direct) return direct;
  const extra = (conversation as { extra?: unknown }).extra;
  if (extra && typeof extra === 'object') return text((extra as { worktree_id?: unknown }).worktree_id);
  return null;
};

/** Any live worktree recorded for the task, fan-out slots included (Core answers 409 for those too). */
export const hasLiveTaskWorktree = (rows: readonly WorktreeInfo[] | null | undefined, taskId: string): boolean =>
  Array.isArray(rows) &&
  rows.some((row) => row && row.task_session_id === taskId && !row.removed_at && LIVE_STATUSES.has(row.status));

export type CreateWorktreeVisibility = {
  repoPath: string | null;
  mode: TaskWorktreeMode | null;
  hasLiveWorktree: boolean;
  /** Board column; closed tasks do not get a new worktree from here. */
  boardStatus?: string | null;
};

/** Show "Create worktree" only for an open task with a known repository, no live worktree and mode other than none. */
export const canOfferCreateWorktree = (input: CreateWorktreeVisibility): boolean =>
  Boolean(input.repoPath) &&
  !input.hasLiveWorktree &&
  input.mode !== 'none' &&
  input.boardStatus !== 'done' &&
  input.boardStatus !== 'cancelled';

export type ProvisionFailure =
  | { kind: 'code'; code: TaskWorktreeErrorCode; status: number }
  | { kind: 'unsupported'; status: number }
  | { kind: 'not_found'; status: number }
  | { kind: 'other'; status: number | null; message: string };

/** Map a failed provision to Core #344's structured reason (prefix of the message) or the HTTP status. */
export const classifyProvisionError = (error: unknown): ProvisionFailure => {
  if (isBackendHttpError(error)) {
    const haystack = [error.code, error.backendMessage, typeof error.details === 'string' ? error.details : ''].join(
      ' '
    );
    const code = TASK_WORKTREE_ERROR_CODES.find((candidate) => haystack.includes(candidate));
    if (code) return { kind: 'code', code, status: error.status };
    if (error.status === 405 || error.status === 501) return { kind: 'unsupported', status: error.status };
    if (error.status === 404) {
      // Core #344 answers 404 for an unknown task; a Core without the route answers a bare 404.
      return /task session/i.test(error.backendMessage)
        ? { kind: 'not_found', status: 404 }
        : { kind: 'unsupported', status: 404 };
    }
    return { kind: 'other', status: error.status, message: error.backendMessage || error.message };
  }
  return { kind: 'other', status: null, message: error instanceof Error ? error.message : String(error) };
};

export const provisionErrorKey = (failure: ProvisionFailure): string => {
  switch (failure.kind) {
    case 'code':
      return `conversation.taskBoard.worktree.create.errors.${failure.code}`;
    case 'unsupported':
      return 'conversation.taskBoard.worktree.create.errors.unsupported';
    case 'not_found':
      return 'conversation.taskBoard.worktree.create.errors.notFound';
    default:
      return 'conversation.taskBoard.worktree.create.errors.failed';
  }
};
