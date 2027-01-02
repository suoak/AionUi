/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Message } from '@arco-design/web-react';
import { BackendHttpError } from '@/common/adapter/httpBridge';
import type { TaskBoardItem } from '@/common/types/agent/taskSession';

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  start: vi.fn(),
  assistants: vi.fn(),
  provision: vi.fn(),
  worktreeList: vi.fn(),
  conversationGet: vi.fn(),
}));

vi.mock('@/renderer/components/composer/composerSetting', () => ({
  useUnifiedComposerEnabled: () => [false, vi.fn()],
}));
vi.mock('@/renderer/pages/agent-center/useAgentPreflight', () => ({
  useAgentPreflight: () => ({ byAgentId: new Map(), reload: vi.fn(), loaded: true }),
}));
vi.mock('@/renderer/components/layout/StatusBar/useStatusBarSignals', () => ({
  useHostSignal: () => ({ mode: 'remote', host: 'build-box' }),
}));
vi.mock('@/common', () => ({
  ipcBridge: {
    assistants: { list: { invoke: mocks.assistants } },
    taskSession: {
      create: { invoke: mocks.create },
      board: { start: { invoke: mocks.start }, provisionWorktree: { invoke: mocks.provision } },
    },
    worktree: { list: { invoke: mocks.worktreeList } },
    conversation: { get: { invoke: mocks.conversationGet } },
  },
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en-US' } }),
}));

import NewTaskDialog, { buildCreateTaskInput } from '@/renderer/pages/tasks/NewTaskDialog';
import TaskOnDemandWorktree from '@/renderer/pages/tasks/TaskOnDemandWorktree';
import {
  canOfferCreateWorktree,
  classifyProvisionError,
  conversationWorkspace,
  hasLiveTaskWorktree,
} from '@/renderer/pages/tasks/onDemandWorktreeModel';

const httpError = (status: number, error: string, code = 'BAD_REQUEST') =>
  new BackendHttpError({
    method: 'POST',
    path: '/api/task-sessions/task_1/worktree',
    status,
    body: { success: false, error, code },
  });

const task = (overrides: Partial<TaskBoardItem> = {}): TaskBoardItem =>
  ({
    id: 'task_1',
    title: 'Fix login',
    project_id: null,
    conversation_id: 'conv_1',
    mode: 'agent',
    status: 'running',
    board_status: 'in_progress',
    assignee: null,
    priority: 0,
    labels: [],
    board_rank: null,
    external_ref: null,
    created_at: 1,
    updated_at: 1,
    ...overrides,
  }) as TaskBoardItem;

beforeEach(() => {
  mocks.assistants.mockResolvedValue([
    { id: 'bare:1', name: 'WorkMate', enabled: true, sort_order: 0, agent: { type: 'aionrs' } },
  ]);
  mocks.create.mockResolvedValue({ id: 'task_1', title: 'Fix login', status: 'ready' });
  mocks.start.mockResolvedValue({ state: 'started', item: { id: 'task_1' } });
  mocks.worktreeList.mockResolvedValue([]);
  mocks.conversationGet.mockResolvedValue({ id: 'conv_1', extra: { workspace: '/repo' } });
  for (const kind of ['success', 'info', 'warning', 'error'] as const) {
    vi.spyOn(Message, kind).mockImplementation(() => () => {});
  }
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('task creation worktree_mode (Core #344)', () => {
  const form = { title: 'T', prompt: 'Do it', planFirst: false };

  it('omits the default eager mode and sends on_demand / none only with a repo path', () => {
    const prefill = { repoPath: '/repo' };
    expect(buildCreateTaskInput(form, null, prefill)).not.toHaveProperty('worktree_mode');
    expect(buildCreateTaskInput({ ...form, worktreeMode: 'eager' }, null, prefill)).not.toHaveProperty('worktree_mode');
    expect(buildCreateTaskInput({ ...form, worktreeMode: 'on_demand' }, null, prefill).worktree_mode).toBe('on_demand');
    expect(buildCreateTaskInput({ ...form, worktreeMode: 'none' }, null, prefill).worktree_mode).toBe('none');
    expect(buildCreateTaskInput({ ...form, worktreeMode: 'none' }, null)).not.toHaveProperty('worktree_mode');
  });

  it('hides the selector when the task has no repository path', async () => {
    render(<NewTaskDialog visible onClose={vi.fn()} />);
    await waitFor(() => expect(mocks.assistants).toHaveBeenCalled());
    expect(screen.queryByTestId('new-task-worktree-mode')).toBeNull();
  });

  it('shows the selector with a repository and omits eager on submit', async () => {
    render(<NewTaskDialog visible onClose={vi.fn()} prefill={{ repoPath: '/repo' }} />);
    await waitFor(() => expect(screen.getByTestId('new-task-worktree-mode')).toBeTruthy());
    fireEvent.change(screen.getByTestId('new-task-prompt'), { target: { value: 'Fix login' } });
    fireEvent.click(screen.getByTestId('new-task-submit'));
    await waitFor(() => expect(mocks.create).toHaveBeenCalled());
    const body = mocks.create.mock.calls[0][0];
    expect(body.repo_path).toBe('/repo');
    expect(body).not.toHaveProperty('worktree_mode');
  });

  it.each([
    ['new-task-worktree-on-demand', 'on_demand'],
    ['new-task-worktree-none', 'none'],
  ])('sends %s as worktree_mode', async (testId, mode) => {
    render(<NewTaskDialog visible onClose={vi.fn()} prefill={{ repoPath: '/repo' }} />);
    await waitFor(() => expect(screen.getByTestId('new-task-worktree-mode')).toBeTruthy());
    fireEvent.click(screen.getByTestId(testId));
    fireEvent.change(screen.getByTestId('new-task-prompt'), { target: { value: 'Fix login' } });
    fireEvent.click(screen.getByTestId('new-task-submit'));
    await waitFor(() => expect(mocks.create).toHaveBeenCalled());
    expect(mocks.create.mock.calls[0][0]).toMatchObject({ repo_path: '/repo', worktree_mode: mode });
  });
});

describe('task detail Create worktree (Core #344)', () => {
  it('shows the button for a started task running in its repository without a live worktree', async () => {
    render(<TaskOnDemandWorktree task={task()} session={null} />);
    await waitFor(() => expect(screen.getByTestId('task-on-demand-worktree-create')).toBeTruthy());
    expect(mocks.worktreeList).toHaveBeenCalledWith({ task_session_id: 'task_1' });
    expect(screen.getByTestId('task-on-demand-worktree-repo')).toBeTruthy();
  });

  it('hides the button when the task already has a live worktree, including a fan-out slot', async () => {
    mocks.worktreeList.mockResolvedValue([
      { id: 'wt1', task_session_id: 'task_1', fanout_group_id: 'fg1', status: 'ready', removed_at: null },
    ]);
    render(<TaskOnDemandWorktree task={task()} session={null} />);
    await waitFor(() => expect(mocks.worktreeList).toHaveBeenCalled());
    await waitFor(() => expect(mocks.conversationGet).not.toHaveBeenCalled());
    expect(screen.queryByTestId('task-on-demand-worktree')).toBeNull();
  });

  it('hides the button when the repository is unknown, the mode is none, or the task is closed', async () => {
    mocks.conversationGet.mockResolvedValue({ id: 'conv_1', extra: {} });
    const first = render(<TaskOnDemandWorktree task={task()} session={null} />);
    await waitFor(() => expect(mocks.conversationGet).toHaveBeenCalled());
    expect(screen.queryByTestId('task-on-demand-worktree-create')).toBeNull();
    first.unmount();

    render(<TaskOnDemandWorktree task={task({ worktree_mode: 'none', repo_path: '/repo' })} session={null} />);
    await waitFor(() => expect(mocks.worktreeList).toHaveBeenCalledTimes(2));
    expect(screen.queryByTestId('task-on-demand-worktree-create')).toBeNull();
    cleanup();

    render(<TaskOnDemandWorktree task={task({ board_status: 'done', repo_path: '/repo' })} session={null} />);
    await waitFor(() => expect(mocks.worktreeList).toHaveBeenCalledTimes(3));
    expect(screen.queryByTestId('task-on-demand-worktree-create')).toBeNull();
  });

  it('hides the button on an older Core without the worktree list (404)', async () => {
    mocks.worktreeList.mockRejectedValue(
      new BackendHttpError({ method: 'GET', path: '/api/worktrees', status: 404, body: 'not found' })
    );
    render(<TaskOnDemandWorktree task={task({ repo_path: '/repo' })} session={null} />);
    await waitFor(() => expect(mocks.worktreeList).toHaveBeenCalled());
    expect(screen.queryByTestId('task-on-demand-worktree')).toBeNull();
  });

  it('creates the worktree on 201 and refreshes the task state', async () => {
    const onChanged = vi.fn();
    mocks.provision.mockResolvedValue({
      task_session_id: 'task_1',
      worktree_mode: 'on_demand',
      worktree: { id: 'wt9', path: '/repo/.worktrees/t1', branch: 'task/t1', status: 'ready' },
      task: { id: 'task_1' },
    });
    render(<TaskOnDemandWorktree task={task()} session={null} onChanged={onChanged} />);
    fireEvent.click(await screen.findByTestId('task-on-demand-worktree-create'));
    await waitFor(() => expect(mocks.provision).toHaveBeenCalledWith({ id: 'task_1' }));
    await waitFor(() => expect(screen.getByTestId('task-on-demand-worktree-created')).toBeTruthy());
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('task-on-demand-worktree-create')).toBeNull();
  });

  it.each([
    [400, "NOT_A_REPOSITORY: '/repo' is not a git repository", 'BAD_REQUEST', 'NOT_A_REPOSITORY'],
    [
      400,
      'WORKTREE_NO_REPOSITORY: the task has no repo_path to create a worktree from',
      'BAD_REQUEST',
      'WORKTREE_NO_REPOSITORY',
    ],
    [400, 'WORKTREE_PATH_INVALID: repository path does not exist', 'BAD_REQUEST', 'WORKTREE_PATH_INVALID'],
    [409, 'WORKTREE_ALREADY_EXISTS: the task already has worktree wt1', 'CONFLICT', 'WORKTREE_ALREADY_EXISTS'],
  ])('shows the localized reason for %s %s', async (status, message, code, expected) => {
    mocks.provision.mockRejectedValue(httpError(status as number, message as string, code as string));
    render(<TaskOnDemandWorktree task={task()} session={null} />);
    fireEvent.click(await screen.findByTestId('task-on-demand-worktree-create'));
    const alert = await screen.findByTestId('task-on-demand-worktree-error');
    expect(alert.textContent).toBe('conversation.taskBoard.worktree.create.errors.' + expected);
  });

  it('reports an older Core (bare 404) and an unknown task (404) distinctly', async () => {
    mocks.provision.mockRejectedValueOnce(
      new BackendHttpError({ method: 'POST', path: '/api/task-sessions/task_1/worktree', status: 404, body: '' })
    );
    render(<TaskOnDemandWorktree task={task()} session={null} />);
    fireEvent.click(await screen.findByTestId('task-on-demand-worktree-create'));
    expect((await screen.findByTestId('task-on-demand-worktree-error')).textContent).toBe(
      'conversation.taskBoard.worktree.create.errors.unsupported'
    );
    mocks.provision.mockRejectedValueOnce(httpError(404, "Task session 'task_1' not found", 'NOT_FOUND'));
    fireEvent.click(screen.getByTestId('task-on-demand-worktree-create'));
    await waitFor(() =>
      expect(screen.getByTestId('task-on-demand-worktree-error').textContent).toBe(
        'conversation.taskBoard.worktree.create.errors.notFound'
      )
    );
  });
});

describe('on-demand worktree model', () => {
  it('counts only live worktrees of this task', () => {
    const rows = [
      { task_session_id: 'task_1', status: 'removed' },
      { task_session_id: 'task_2', status: 'ready' },
      { task_session_id: 'task_1', status: 'failed' },
    ] as never;
    expect(hasLiveTaskWorktree(rows, 'task_1')).toBe(false);
    expect(hasLiveTaskWorktree([{ task_session_id: 'task_1', status: 'unbound' }] as never, 'task_1')).toBe(true);
  });

  it('ignores temporary conversation workspaces', () => {
    expect(conversationWorkspace({ extra: { workspace: '/tmp/x', is_temporary_workspace: true } })).toBeNull();
    expect(conversationWorkspace({ extra: { workspace: '/repo' } })).toBe('/repo');
  });

  it('requires a repository, no live worktree and a mode other than none', () => {
    expect(canOfferCreateWorktree({ repoPath: '/repo', mode: null, hasLiveWorktree: false })).toBe(true);
    expect(canOfferCreateWorktree({ repoPath: null, mode: 'on_demand', hasLiveWorktree: false })).toBe(false);
    expect(canOfferCreateWorktree({ repoPath: '/repo', mode: 'none', hasLiveWorktree: false })).toBe(false);
    expect(canOfferCreateWorktree({ repoPath: '/repo', mode: 'eager', hasLiveWorktree: true })).toBe(false);
  });

  it('classifies 405 as unsupported', () => {
    expect(classifyProvisionError(httpError(405, 'method not allowed'))).toEqual({ kind: 'unsupported', status: 405 });
  });
});
