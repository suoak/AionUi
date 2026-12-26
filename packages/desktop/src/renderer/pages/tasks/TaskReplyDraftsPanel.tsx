/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Input, Select, Tag } from '@arco-design/web-react';
import { Copy, Delete, Down, Plus, Right } from '@icon-park/react';
import { ipcBridge } from '@/common';
import { isBackendHttpError } from '@/common/adapter/httpBridge';
import type {
  CopyOnlyReplyDraft,
  CreateCopyOnlyReplyDraftRequest,
  ReplyDraftChannel,
  ReplyDraftTone,
} from '@/common/types/agent/taskSession';
import { copyText } from '@/renderer/utils/ui/clipboard';

export const REPLY_DRAFT_CHANNELS: readonly ReplyDraftChannel[] = ['email', 'slack', 'github', 'other'];
export const REPLY_DRAFT_TONES: readonly ReplyDraftTone[] = ['concise', 'formal', 'warm', 'direct'];
/** Core limits (aioncore #345). */
export const REPLY_DRAFT_BODY_MAX_CHARS = 32 * 1024;
export const REPLY_DRAFT_RECIPIENT_MAX_CHARS = 320;
export const REPLY_DRAFT_SUBJECT_MAX_CHARS = 500;

export type ReplyDraftForm = {
  channel: ReplyDraftChannel;
  tone: ReplyDraftTone;
  recipient: string;
  subject: string;
  body: string;
};

export const emptyReplyDraftForm = (): ReplyDraftForm => ({
  channel: 'other',
  tone: 'concise',
  recipient: '',
  subject: '',
  body: '',
});

/** Keeps only well-formed drafts from Core; never invents entries. */
export const normalizeReplyDrafts = (value: unknown): CopyOnlyReplyDraft[] => {
  const drafts = (value as { drafts?: unknown } | null | undefined)?.drafts;
  if (!Array.isArray(drafts)) return [];
  return drafts.filter(
    (draft): draft is CopyOnlyReplyDraft =>
      Boolean(draft) &&
      typeof draft === 'object' &&
      typeof (draft as CopyOnlyReplyDraft).id === 'string' &&
      typeof (draft as CopyOnlyReplyDraft).body === 'string'
  );
};

export const isMissingReplyDraftApi = (error: unknown): boolean =>
  isBackendHttpError(error) && (error.status === 404 || error.status === 405 || error.status === 501);

const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/**
 * Builds the POST body. The text is typed by the user, so `edited: true` keeps it
 * verbatim; `copy_only: true` states the draft is never sent.
 */
export const buildCreateReplyDraftRequest = (form: ReplyDraftForm): CreateCopyOnlyReplyDraftRequest | null => {
  const body = form.body.trim();
  if (!body) return null;
  const request: CreateCopyOnlyReplyDraftRequest = {
    channel: form.channel,
    tone: form.tone,
    body,
    copy_only: true,
    edited: true,
  };
  const recipient = form.recipient.trim();
  const subject = form.subject.trim();
  if (recipient) request.recipient = recipient;
  if (subject) request.subject = subject;
  return request;
};

type Props = {
  taskId: string;
  refreshKey?: number;
};

type LoadState = 'loading' | 'ready' | 'unsupported';

const K = 'conversation.taskBoard.copyOnlyReplyDrafts';

/**
 * Copy-only reply drafts (aioncore #345): list, save, copy and delete drafts for
 * external replies. Nothing is ever sent; the user copies the text by hand.
 * Hidden on older cores without `/reply-drafts`.
 */
const TaskReplyDraftsPanel: React.FC<Props> = ({ taskId, refreshKey = 0 }) => {
  const { t } = useTranslation();
  const [state, setState] = useState<LoadState>('loading');
  const [drafts, setDrafts] = useState<CopyOnlyReplyDraft[]>([]);
  const [open, setOpen] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<ReplyDraftForm>(emptyReplyDraftForm);
  const [saving, setSaving] = useState(false);
  const [bodyError, setBodyError] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const load = useCallback(async (id: string, isCancelled: () => boolean) => {
    const list = ipcBridge.taskSession.listReplyDrafts;
    if (!list) {
      if (!isCancelled()) setState('unsupported');
      return;
    }
    try {
      const response = await list.invoke({ id });
      if (isCancelled()) return;
      setDrafts(normalizeReplyDrafts(response));
      setState('ready');
    } catch (err) {
      if (isCancelled()) return;
      if (isMissingReplyDraftApi(err)) {
        setState('unsupported');
        return;
      }
      console.warn('[TaskDetail] Failed to load reply drafts:', errorMessage(err));
      setError(errorMessage(err));
      setState('ready');
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    setState('loading');
    setDrafts([]);
    setFormOpen(false);
    setForm(emptyReplyDraftForm());
    setBodyError(false);
    setError(null);
    setCopiedId(null);
    void load(taskId, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [taskId, refreshKey, load]);

  useEffect(() => {
    if (!copiedId) return;
    const timer = setTimeout(() => setCopiedId(null), 2000);
    return () => clearTimeout(timer);
  }, [copiedId]);

  const reload = () => load(taskId, () => false);

  const save = async () => {
    const request = buildCreateReplyDraftRequest(form);
    if (!request) {
      setBodyError(true);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await ipcBridge.taskSession.createReplyDraft.invoke({ id: taskId, ...request });
      setForm(emptyReplyDraftForm());
      setFormOpen(false);
      await reload();
    } catch (err) {
      console.error('[TaskDetail] Failed to save reply draft:', err);
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const copy = async (draft: CopyOnlyReplyDraft) => {
    try {
      await copyText(draft.body);
      setCopiedId(draft.id);
    } catch (err) {
      console.error('[TaskDetail] Failed to copy reply draft:', err);
      setError(errorMessage(err));
    }
  };

  const remove = async (draft: CopyOnlyReplyDraft) => {
    setDeletingId(draft.id);
    setError(null);
    try {
      await ipcBridge.taskSession.deleteReplyDraft.invoke({ id: taskId, draft_id: draft.id });
      setDrafts((current) => current.filter((item) => item.id !== draft.id));
      await reload();
    } catch (err) {
      console.error('[TaskDetail] Failed to delete reply draft:', err);
      setError(errorMessage(err));
    } finally {
      setDeletingId(null);
    }
  };

  if (state !== 'ready') return null;

  const channelLabel = (channel: string) =>
    (REPLY_DRAFT_CHANNELS as readonly string[]).includes(channel) ? t(`${K}.channel.${channel}`) : channel;
  const toneLabel = (tone: string) =>
    (REPLY_DRAFT_TONES as readonly string[]).includes(tone) ? t(`${K}.tone.${tone}`) : tone;

  return (
    <section className='flex flex-col gap-8px min-w-0' data-testid='task-reply-drafts'>
      <div className='flex flex-wrap items-center gap-x-8px gap-y-4px min-w-0'>
        <button
          type='button'
          className='flex items-center gap-4px bg-transparent border-none p-0 cursor-pointer text-13px font-medium text-t-primary'
          aria-expanded={open}
          data-testid='task-reply-drafts-toggle'
          onClick={() => setOpen((value) => !value)}
        >
          {open ? <Down theme='outline' size='12' /> : <Right theme='outline' size='12' className='rtl:rotate-180' />}
          {t(`${K}.title`)}
          {drafts.length > 0 ? (
            <span className='text-12px font-normal text-t-tertiary tabular-nums'>{drafts.length}</span>
          ) : null}
        </button>
        <Tag size='small' className='shrink-0' data-testid='task-reply-drafts-copy-only-badge'>
          {t(`${K}.copyOnlyBadge`)}
        </Tag>
      </div>
      {open ? (
        <div className='flex flex-col rd-8px border border-solid border-[var(--color-border-2)] bg-2 min-w-0'>
          <div className='px-12px py-8px text-12px text-t-tertiary break-words' data-testid='task-reply-drafts-notice'>
            {t(`${K}.notice`)}
          </div>
          {drafts.length === 0 ? (
            <div
              className='px-12px py-8px text-12px text-t-secondary border-t border-solid border-[var(--color-border-2)]'
              data-testid='task-reply-drafts-empty'
            >
              {t(`${K}.empty`)}
            </div>
          ) : (
            <ul className='m-0 p-0 list-none flex flex-col min-w-0' data-testid='task-reply-drafts-list'>
              {drafts.map((draft) => (
                <li
                  key={draft.id}
                  className='flex flex-col gap-6px px-12px py-10px min-w-0 border-t border-solid border-[var(--color-border-2)]'
                  data-testid={`task-reply-draft-${draft.id}`}
                >
                  <div className='flex flex-wrap items-center gap-6px min-w-0'>
                    <Tag size='small'>{channelLabel(draft.channel)}</Tag>
                    <Tag size='small'>{toneLabel(draft.tone)}</Tag>
                    {draft.recipient ? (
                      <span className='text-12px text-t-secondary break-all min-w-0'>
                        {t(`${K}.recipient`)}: {draft.recipient}
                      </span>
                    ) : null}
                    <span className='flex-1' />
                    <Button
                      size='mini'
                      type='text'
                      icon={<Copy theme='outline' size='13' />}
                      data-testid={`task-reply-draft-copy-${draft.id}`}
                      onClick={() => void copy(draft)}
                    >
                      {copiedId === draft.id ? t(`${K}.copied`) : t(`${K}.copy`)}
                    </Button>
                    <Button
                      size='mini'
                      type='text'
                      status='danger'
                      icon={<Delete theme='outline' size='13' />}
                      loading={deletingId === draft.id}
                      aria-label={t(`${K}.delete`)}
                      title={t(`${K}.delete`)}
                      data-testid={`task-reply-draft-delete-${draft.id}`}
                      onClick={() => void remove(draft)}
                    />
                  </div>
                  {draft.subject ? (
                    <div className='text-12px text-t-primary break-words min-w-0'>
                      <span className='text-t-tertiary'>{t(`${K}.subject`)}: </span>
                      {draft.subject}
                    </div>
                  ) : null}
                  <div className='text-13px text-t-secondary whitespace-pre-wrap break-words min-w-0'>{draft.body}</div>
                  {!draft.tone_matched && draft.tone_note ? (
                    <div
                      className='text-12px text-t-tertiary break-words'
                      data-testid={`task-reply-draft-tone-note-${draft.id}`}
                    >
                      {t(`${K}.toneNotMatched`)}
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          <div className='px-12px py-8px border-t border-solid border-[var(--color-border-2)] flex flex-col gap-8px min-w-0'>
            {!formOpen ? (
              <Button
                size='mini'
                type='text'
                className='self-start'
                icon={<Plus theme='outline' size='13' />}
                data-testid='task-reply-drafts-new'
                onClick={() => setFormOpen(true)}
              >
                {t(`${K}.newDraft`)}
              </Button>
            ) : (
              <div className='flex flex-col gap-8px min-w-0' data-testid='task-reply-drafts-form'>
                <div className='grid grid-cols-1 sm:grid-cols-2 gap-8px min-w-0'>
                  <label className='flex flex-col gap-4px text-12px text-t-secondary min-w-0'>
                    {t(`${K}.channelLabel`)}
                    <Select
                      size='small'
                      value={form.channel}
                      onChange={(value: ReplyDraftChannel) => setForm((f) => ({ ...f, channel: value }))}
                      data-testid='task-reply-drafts-channel'
                    >
                      {REPLY_DRAFT_CHANNELS.map((channel) => (
                        <Select.Option key={channel} value={channel}>
                          {t(`${K}.channel.${channel}`)}
                        </Select.Option>
                      ))}
                    </Select>
                  </label>
                  <label className='flex flex-col gap-4px text-12px text-t-secondary min-w-0'>
                    {t(`${K}.toneLabel`)}
                    <Select
                      size='small'
                      value={form.tone}
                      onChange={(value: ReplyDraftTone) => setForm((f) => ({ ...f, tone: value }))}
                      data-testid='task-reply-drafts-tone'
                    >
                      {REPLY_DRAFT_TONES.map((tone) => (
                        <Select.Option key={tone} value={tone}>
                          {t(`${K}.tone.${tone}`)}
                        </Select.Option>
                      ))}
                    </Select>
                  </label>
                  <label className='flex flex-col gap-4px text-12px text-t-secondary min-w-0'>
                    {t(`${K}.recipientOptional`)}
                    <Input
                      size='small'
                      value={form.recipient}
                      maxLength={REPLY_DRAFT_RECIPIENT_MAX_CHARS}
                      onChange={(value) => setForm((f) => ({ ...f, recipient: value }))}
                      data-testid='task-reply-drafts-recipient'
                    />
                  </label>
                  <label className='flex flex-col gap-4px text-12px text-t-secondary min-w-0'>
                    {t(`${K}.subjectOptional`)}
                    <Input
                      size='small'
                      value={form.subject}
                      maxLength={REPLY_DRAFT_SUBJECT_MAX_CHARS}
                      onChange={(value) => setForm((f) => ({ ...f, subject: value }))}
                      data-testid='task-reply-drafts-subject'
                    />
                  </label>
                </div>
                <label className='flex flex-col gap-4px text-12px text-t-secondary min-w-0'>
                  {t(`${K}.bodyLabel`)}
                  <Input.TextArea
                    value={form.body}
                    autoSize={{ minRows: 3, maxRows: 10 }}
                    maxLength={REPLY_DRAFT_BODY_MAX_CHARS}
                    status={bodyError ? 'error' : undefined}
                    onChange={(value) => {
                      setForm((f) => ({ ...f, body: value }));
                      if (value.trim()) setBodyError(false);
                    }}
                    data-testid='task-reply-drafts-body'
                  />
                </label>
                {bodyError ? (
                  <div
                    role='alert'
                    className='text-12px text-[rgb(var(--danger-6))]'
                    data-testid='task-reply-drafts-body-error'
                  >
                    {t(`${K}.bodyRequired`)}
                  </div>
                ) : null}
                <div className='flex flex-wrap items-center gap-8px'>
                  <Button
                    size='small'
                    type='primary'
                    loading={saving}
                    data-testid='task-reply-drafts-save'
                    onClick={() => void save()}
                  >
                    {t(`${K}.save`)}
                  </Button>
                  <Button
                    size='small'
                    disabled={saving}
                    data-testid='task-reply-drafts-cancel'
                    onClick={() => {
                      setFormOpen(false);
                      setForm(emptyReplyDraftForm());
                      setBodyError(false);
                    }}
                  >
                    {t(`${K}.cancel`)}
                  </Button>
                  <span className='text-12px text-t-tertiary break-words min-w-0'>{t(`${K}.saveHint`)}</span>
                </div>
              </div>
            )}
          </div>
          {error ? (
            <div
              role='alert'
              className='px-12px py-8px text-12px text-[rgb(var(--danger-6))] break-words border-t border-solid border-[var(--color-border-2)]'
              data-testid='task-reply-drafts-error'
            >
              {t(`${K}.failed`, { reason: error })}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
};

export default TaskReplyDraftsPanel;
