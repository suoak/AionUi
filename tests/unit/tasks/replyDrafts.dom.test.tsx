/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendHttpError } from '@/common/adapter/httpBridge';
import type { CopyOnlyReplyDraft } from '@/common/types/agent/taskSession';

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  remove: vi.fn(),
  copyText: vi.fn(),
}));

vi.mock('@/common', () => ({
  ipcBridge: {
    taskSession: {
      listReplyDrafts: { invoke: mocks.list },
      createReplyDraft: { invoke: mocks.create },
      deleteReplyDraft: { invoke: mocks.remove },
    },
  },
}));
vi.mock('@/renderer/utils/ui/clipboard', () => ({ copyText: mocks.copyText }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en-US' } }),
}));

import TaskReplyDraftsPanel, {
  buildCreateReplyDraftRequest,
  normalizeReplyDrafts,
} from '@/renderer/pages/tasks/TaskReplyDraftsPanel';

const field = (testId: string, tag: string): HTMLElement => {
  const el = screen.getByTestId(testId);
  return el.tagName.toLowerCase() === tag ? el : el.querySelector(tag)!;
};

const httpError = (status: number) =>
  new BackendHttpError({
    method: 'GET',
    path: '/api/task-sessions/task_1/reply-drafts',
    status,
    body: { success: false, error: 'not found' },
  });

const draft = (overrides: Partial<CopyOnlyReplyDraft> = {}): CopyOnlyReplyDraft => ({
  id: 'rd_1',
  copy_only: true,
  channel: 'email',
  tone: 'formal',
  recipient: 'octocat',
  subject: 'Re: login',
  body: 'Thanks, fixed in the PR.',
  tone_matched: false,
  tone_note: '未按语气改写',
  edited: true,
  created_at: 1,
  ...overrides,
});

describe('TaskReplyDraftsPanel (copy-only reply drafts, Core #345)', () => {
  beforeEach(() => {
    mocks.list.mockReset();
    mocks.create.mockReset();
    mocks.remove.mockReset();
    mocks.copyText.mockReset();
    mocks.copyText.mockResolvedValue(undefined);
  });
  afterEach(() => cleanup());

  it('lists saved drafts from Core with channel/tone tags, recipient, subject and tone note', async () => {
    mocks.list.mockResolvedValue({
      drafts: [draft(), draft({ id: 'rd_2', tone_matched: true, tone_note: undefined })],
    });
    render(<TaskReplyDraftsPanel taskId='task_1' />);
    await screen.findByTestId('task-reply-draft-rd_1');
    expect(mocks.list).toHaveBeenCalledWith({ id: 'task_1' });
    expect(screen.getByTestId('task-reply-drafts-copy-only-badge').textContent).toBe(
      'conversation.taskBoard.copyOnlyReplyDrafts.copyOnlyBadge'
    );
    expect(screen.getByTestId('task-reply-drafts-notice').textContent).toBe(
      'conversation.taskBoard.copyOnlyReplyDrafts.notice'
    );
    const first = screen.getByTestId('task-reply-draft-rd_1');
    expect(first.textContent).toContain('conversation.taskBoard.copyOnlyReplyDrafts.channel.email');
    expect(first.textContent).toContain('conversation.taskBoard.copyOnlyReplyDrafts.tone.formal');
    expect(first.textContent).toContain('octocat');
    expect(first.textContent).toContain('Re: login');
    expect(first.textContent).toContain('Thanks, fixed in the PR.');
    expect(screen.getByTestId('task-reply-draft-tone-note-rd_1').textContent).toBe(
      'conversation.taskBoard.copyOnlyReplyDrafts.toneNotMatched'
    );
    expect(screen.queryByTestId('task-reply-draft-tone-note-rd_2')).toBeNull();
  });

  it('shows the empty state when Core returns no drafts', async () => {
    mocks.list.mockResolvedValue({ drafts: [] });
    render(<TaskReplyDraftsPanel taskId='task_1' />);
    await screen.findByTestId('task-reply-drafts-empty');
    expect(screen.queryByTestId('task-reply-drafts-list')).toBeNull();
  });

  it('copies a draft body and shows copied feedback', async () => {
    mocks.list.mockResolvedValue({ drafts: [draft()] });
    render(<TaskReplyDraftsPanel taskId='task_1' />);
    const button = await screen.findByTestId('task-reply-draft-copy-rd_1');
    fireEvent.click(button);
    await waitFor(() => expect(mocks.copyText).toHaveBeenCalledWith('Thanks, fixed in the PR.'));
    await waitFor(() => expect(button.textContent).toContain('conversation.taskBoard.copyOnlyReplyDrafts.copied'));
  });

  it('deletes a draft through Core and refreshes the list', async () => {
    mocks.list.mockResolvedValueOnce({ drafts: [draft()] }).mockResolvedValue({ drafts: [] });
    mocks.remove.mockResolvedValue(draft());
    render(<TaskReplyDraftsPanel taskId='task_1' />);
    fireEvent.click(await screen.findByTestId('task-reply-draft-delete-rd_1'));
    await waitFor(() => expect(mocks.remove).toHaveBeenCalledWith({ id: 'task_1', draft_id: 'rd_1' }));
    await screen.findByTestId('task-reply-drafts-empty');
    expect(mocks.list).toHaveBeenCalledTimes(2);
  });

  it('rejects an empty body without calling Core', async () => {
    mocks.list.mockResolvedValue({ drafts: [] });
    render(<TaskReplyDraftsPanel taskId='task_1' />);
    fireEvent.click(await screen.findByTestId('task-reply-drafts-new'));
    const body = field('task-reply-drafts-body', 'textarea');
    fireEvent.change(body, { target: { value: '   ' } });
    fireEvent.click(screen.getByTestId('task-reply-drafts-save'));
    await screen.findByTestId('task-reply-drafts-body-error');
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it('creates a draft with copy_only: true and refreshes the list', async () => {
    mocks.list
      .mockResolvedValueOnce({ drafts: [] })
      .mockResolvedValue({ drafts: [draft({ id: 'rd_9', body: 'Hello there' })] });
    mocks.create.mockResolvedValue(draft({ id: 'rd_9' }));
    render(<TaskReplyDraftsPanel taskId='task_1' />);
    fireEvent.click(await screen.findByTestId('task-reply-drafts-new'));
    fireEvent.change(field('task-reply-drafts-recipient', 'input'), {
      target: { value: ' octocat ' },
    });
    fireEvent.change(field('task-reply-drafts-body', 'textarea'), {
      target: { value: '  Hello there  ' },
    });
    fireEvent.click(screen.getByTestId('task-reply-drafts-save'));
    await waitFor(() =>
      expect(mocks.create).toHaveBeenCalledWith({
        id: 'task_1',
        channel: 'other',
        tone: 'concise',
        body: 'Hello there',
        recipient: 'octocat',
        copy_only: true,
        edited: true,
      })
    );
    await screen.findByTestId('task-reply-draft-rd_9');
    expect(screen.queryByTestId('task-reply-drafts-form')).toBeNull();
  });

  it('shows a create failure inline and keeps the form', async () => {
    mocks.list.mockResolvedValue({ drafts: [] });
    mocks.create.mockRejectedValue(new Error('A task keeps at most 50 reply drafts'));
    render(<TaskReplyDraftsPanel taskId='task_1' />);
    fireEvent.click(await screen.findByTestId('task-reply-drafts-new'));
    fireEvent.change(field('task-reply-drafts-body', 'textarea'), {
      target: { value: 'Hi' },
    });
    fireEvent.click(screen.getByTestId('task-reply-drafts-save'));
    await screen.findByTestId('task-reply-drafts-error');
    expect(screen.getByTestId('task-reply-drafts-form')).toBeTruthy();
  });

  it('hides silently when an older Core answers 404 for /reply-drafts', async () => {
    mocks.list.mockRejectedValue(httpError(404));
    const { container } = render(<TaskReplyDraftsPanel taskId='task_1' />);
    await waitFor(() => expect(mocks.list).toHaveBeenCalled());
    await waitFor(() => expect(container.querySelector('[data-testid="task-reply-drafts"]')).toBeNull());
    expect(screen.queryByTestId('task-reply-drafts-error')).toBeNull();
  });
});

describe('reply draft helpers', () => {
  it('builds a strict copy-only request and drops blank optional fields', () => {
    expect(
      buildCreateReplyDraftRequest({ channel: 'slack', tone: 'warm', recipient: ' ', subject: '', body: 'Hi' })
    ).toEqual({ channel: 'slack', tone: 'warm', body: 'Hi', copy_only: true, edited: true });
    expect(
      buildCreateReplyDraftRequest({ channel: 'other', tone: 'concise', recipient: '', subject: '', body: ' \n' })
    ).toBeNull();
  });

  it('keeps only well-formed drafts', () => {
    expect(normalizeReplyDrafts({ drafts: [draft(), null, { id: 1 }] })).toEqual([draft()]);
    expect(normalizeReplyDrafts(undefined)).toEqual([]);
  });
});
