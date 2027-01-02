/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@arco-design/web-react';
import { ipcBridge } from '@/common';
import { isBackendHttpError } from '@/common/adapter/httpBridge';
import type { TaskBoardItem, TaskSession } from '@/common/types/agent/taskSession';
import type { WorktreeInfo } from '@/common/types/worktree';
import {
  canOfferCreateWorktree,
  classifyProvisionError,
  conversationWorkspace,
  conversationWorktreeId,
  hasLiveTaskWorktree,
  provisionErrorKey,
  taskRepoPath,
  taskWorktreeMode,
  type ProvisionFailure,
} from './onDemandWorktreeModel';

type Props = {
  task: TaskBoardItem;
  /** GET /api/task-sessions/{id} of this task, when loaded. */
  session: TaskSession | null;
  /** Shared worktree the board already shows for this item, if any. */
  worktree?: WorktreeInfo | null;
  refreshKey?: number;
  /** Reload the board and its worktrees after Core created one (or reported one already exists). */
  onChanged?: () => void;
};

type Probe = {
  repoPath: string | null;
  hasLiveWorktree: boolean;
  /** False while probing, or when the worktree API is missing (older Core). */
  ready: boolean;
};

const statusOf = (error: unknown): number | null => (isBackendHttpError(error) ? error.status : null);

/**
 * On-demand worktree (aioncore #344): create the task's isolated git worktree
 * with POST /api/task-sessions/{id}/worktree when the task has a repository
 * and no live worktree yet. Hidden when the repository cannot be known.
 */
const TaskOnDemandWorktree: React.FC<Props> = ({ task, session, worktree = null, refreshKey = 0, onChanged }) => {
  const { t } = useTranslation();
  const taskId = task.id;
  const conversationId = task.conversation_id ?? session?.conversation_id ?? null;
  const knownRepo = taskRepoPath(task, session);
  const mode = taskWorktreeMode(task, session);
  const [probe, setProbe] = useState<Probe>({ repoPath: null, hasLiveWorktree: false, ready: false });
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<{ taskId: string; path: string; branch: string } | null>(null);
  const [failure, setFailure] = useState<{ taskId: string; failure: ProvisionFailure } | null>(null);
  const [localRefresh, setLocalRefresh] = useState(0);

  useEffect(() => {
    setCreated((current) => (current?.taskId === taskId ? current : null));
    setFailure((current) => (current?.taskId === taskId ? current : null));
  }, [taskId]);

  useEffect(() => {
    let cancelled = false;
    setProbe((current) => ({ ...current, ready: false }));
    const run = async () => {
      const list = ipcBridge.worktree?.list;
      if (!list) {
        if (!cancelled) setProbe({ repoPath: null, hasLiveWorktree: false, ready: false });
        return;
      }
      let rows: WorktreeInfo[] = [];
      try {
        rows = await list.invoke({ task_session_id: taskId });
      } catch (error) {
        // Without the worktree list we cannot tell whether a worktree exists; offer nothing.
        console.warn('[TaskDetail] Worktree list unavailable:', statusOf(error));
        if (!cancelled) setProbe({ repoPath: null, hasLiveWorktree: false, ready: false });
        return;
      }
      let live = hasLiveTaskWorktree(rows, taskId);
      let repoPath = knownRepo;
      if (!live && conversationId && ipcBridge.conversation?.get) {
        try {
          const conversation = await ipcBridge.conversation.get.invoke({ id: conversationId });
          if (conversationWorktreeId(conversation)) live = true;
          repoPath = repoPath ?? conversationWorkspace(conversation);
        } catch (error) {
          console.warn('[TaskDetail] Conversation unavailable for worktree check:', statusOf(error));
        }
      }
      if (!cancelled) setProbe({ repoPath, hasLiveWorktree: live, ready: true });
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [taskId, conversationId, knownRepo, refreshKey, localRefresh]);

  const create = async () => {
    const provision = ipcBridge.taskSession.board.provisionWorktree;
    if (!provision || creating) return;
    setCreating(true);
    setFailure(null);
    try {
      const result = await provision.invoke({ id: taskId });
      setCreated({ taskId, path: result.worktree.path, branch: result.worktree.branch });
      setLocalRefresh((k) => k + 1);
      onChanged?.();
    } catch (error) {
      console.error('[TaskDetail] Failed to create task worktree:', error);
      const classified = classifyProvisionError(error);
      setFailure({ taskId, failure: classified });
      if (classified.kind === 'code' && classified.code === 'WORKTREE_ALREADY_EXISTS') {
        setLocalRefresh((k) => k + 1);
        onChanged?.();
      }
    } finally {
      setCreating(false);
    }
  };

  const justCreated = created?.taskId === taskId ? created : null;
  const error = failure?.taskId === taskId ? failure.failure : null;
  const visible =
    probe.ready &&
    !worktree &&
    !justCreated &&
    canOfferCreateWorktree({
      repoPath: probe.repoPath,
      mode,
      hasLiveWorktree: probe.hasLiveWorktree,
      boardStatus: task.board_status,
    });
  // Keep a failure visible after a 409 refresh hid the button, so the reason is not lost.
  const showError = Boolean(error) && !justCreated;

  if (!visible && !justCreated && !showError) return null;

  return (
    <section className='flex flex-col gap-6px min-w-0' data-testid='task-on-demand-worktree'>
      <div className='text-13px font-medium text-t-primary'>{t('conversation.taskBoard.worktree.title')}</div>
      {justCreated ? (
        <div className='text-12px text-t-secondary break-all' data-testid='task-on-demand-worktree-created'>
          {t('conversation.taskBoard.worktree.create.created', {
            branch: justCreated.branch,
            path: justCreated.path,
          })}
        </div>
      ) : null}
      {visible ? (
        <div className='flex flex-wrap items-center gap-x-12px gap-y-6px min-w-0'>
          <Button
            size='small'
            type='secondary'
            loading={creating}
            onClick={() => void create()}
            data-testid='task-on-demand-worktree-create'
          >
            {t('conversation.taskBoard.worktree.create.action')}
          </Button>
          <span className='text-12px text-t-tertiary break-all min-w-0' data-testid='task-on-demand-worktree-repo'>
            {t('conversation.taskBoard.worktree.create.hint', { path: probe.repoPath ?? '' })}
          </span>
        </div>
      ) : null}
      {showError && error ? (
        <div
          role='alert'
          className='text-12px text-[rgb(var(--danger-6))] break-words'
          data-testid='task-on-demand-worktree-error'
        >
          {error.kind === 'other'
            ? t(provisionErrorKey(error), { reason: error.message })
            : t(provisionErrorKey(error))}
        </div>
      ) : null}
    </section>
  );
};

export default TaskOnDemandWorktree;
