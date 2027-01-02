/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Input } from '@arco-design/web-react';
import { Copy, Delete, Edit, Lock } from '@icon-park/react';
import { copyText } from '@/renderer/utils/ui/clipboard';
import {
  formatDraftForClipboard,
  type TaskDraftReviewItem,
  type TaskDraftReviewSavePayload,
} from './taskDraftReview.types';
import styles from './TaskDraftReviewCard.module.css';

export type TaskDraftReviewCardProps = {
  draft: TaskDraftReviewItem;
  /** Persists the reviewed draft. Without it, editing is not offered. */
  onSave?: (payload: TaskDraftReviewSavePayload) => void | Promise<void>;
  /** Discards the draft. Without it, discarding is not offered. */
  onDiscard?: (id: string) => void | Promise<void>;
  /** Called only after the formatted draft was successfully written to the clipboard. */
  onCopy?: (draft: TaskDraftReviewItem, text: string) => void | Promise<void>;
  submitting?: boolean;
  disabled?: boolean;
  className?: string;
};

type CopyState = 'idle' | 'copied' | 'failed';
type ActionError = 'saveFailed' | 'discardFailed' | 'copyNotifyFailed' | null;

const COPIED_FEEDBACK_MS = 2000;

const parseUpdatedAt = (value: string | number | undefined): Date | null => {
  if (value === undefined || value === '') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const DraftReviewCard: React.FC<TaskDraftReviewCardProps> = ({
  draft,
  onSave,
  onDiscard,
  onCopy,
  submitting = false,
  disabled = false,
  className,
}) => {
  const { t, i18n } = useTranslation();
  const fieldId = useId();
  const [editing, setEditing] = useState(false);
  const [subjectDraft, setSubjectDraft] = useState('');
  const [bodyDraft, setBodyDraft] = useState('');
  const [pending, setPending] = useState<'copy' | 'save' | 'discard' | null>(null);
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const [error, setError] = useState<ActionError>(null);
  const [discarded, setDiscarded] = useState(false);

  // Keep a successfully saved edit visible until the host supplies updated content.
  const [localSave, setLocalSave] = useState<{
    sourceBody: string;
    sourceSubject: string | undefined;
    sourceUpdatedAt: string | number | undefined;
    body: string;
    subject: string;
  } | null>(null);

  const pendingRef = useRef(false);
  const mountedRef = useRef(true);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestDraft = useRef(draft);
  latestDraft.current = draft;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copyTimer.current) clearTimeout(copyTimer.current);
    };
  }, []);

  const hasLocalSave =
    localSave !== null &&
    localSave.sourceBody === draft.body &&
    localSave.sourceSubject === draft.subject &&
    localSave.sourceUpdatedAt === draft.updated_at;

  useEffect(() => {
    if (localSave !== null && !hasLocalSave) setLocalSave(null);
  }, [localSave, hasLocalSave]);

  useEffect(() => {
    setCopyState('idle');
  }, [draft.body, draft.subject]);

  const current: TaskDraftReviewItem =
    hasLocalSave && localSave
      ? { ...draft, body: localSave.body, subject: localSave.subject, edited: true, tone_applied: false }
      : draft;

  const locked = disabled || submitting || pending !== null;
  const isLocked = () => disabled || submitting || pendingRef.current;

  const body = typeof current.body === 'string' ? current.body : '';
  if (discarded || draft.copy_only !== true) return null;
  if (!editing && body.trim().length === 0) return null;

  const canEditSubject = current.channel === 'email' || current.subject !== undefined;
  const trimmedBody = bodyDraft.trim();
  const trimmedSubject = canEditSubject ? subjectDraft.trim() : (current.subject ?? '').trim();
  const changed = trimmedBody !== body.trim() || trimmedSubject !== (current.subject ?? '').trim();
  const canSave = Boolean(onSave) && trimmedBody.length > 0 && changed;

  const channelLabel = (() => {
    switch (draft.channel) {
      case 'email':
        return t('conversation.draftReviewCard.channels.email');
      case 'slack':
        return t('conversation.draftReviewCard.channels.slack');
      case 'im':
        return t('conversation.draftReviewCard.channels.im');
      case 'pr_comment':
      case 'github':
        return t('conversation.draftReviewCard.channels.prComment');
      case 'other':
        return t('conversation.draftReviewCard.channels.other');
      default:
        return draft.channel;
    }
  })();

  const begin = (action: 'copy' | 'save' | 'discard') => {
    pendingRef.current = true;
    setPending(action);
    setError(null);
  };

  const finish = () => {
    pendingRef.current = false;
    if (mountedRef.current) setPending(null);
  };

  const clearCopyTimer = () => {
    if (copyTimer.current) {
      clearTimeout(copyTimer.current);
      copyTimer.current = null;
    }
  };

  const handleCopy = async () => {
    if (isLocked() || editing || body.trim().length === 0) return;
    begin('copy');
    clearCopyTimer();
    setCopyState('idle');
    const text = formatDraftForClipboard(current);
    try {
      try {
        await copyText(text);
      } catch {
        if (mountedRef.current) setCopyState('failed');
        return;
      }
      if (mountedRef.current) {
        setCopyState('copied');
        copyTimer.current = setTimeout(() => {
          copyTimer.current = null;
          if (mountedRef.current) setCopyState('idle');
        }, COPIED_FEEDBACK_MS);
      }
      if (onCopy) {
        try {
          await onCopy(current, text);
        } catch {
          if (mountedRef.current) setError('copyNotifyFailed');
        }
      }
    } finally {
      finish();
    }
  };

  const startEditing = () => {
    if (isLocked() || !onSave) return;
    clearCopyTimer();
    setCopyState('idle');
    setError(null);
    setSubjectDraft(current.subject ?? '');
    setBodyDraft(body);
    setEditing(true);
  };

  const cancelEditing = () => {
    if (isLocked()) return;
    setSubjectDraft(current.subject ?? '');
    setBodyDraft(body);
    setError(null);
    setEditing(false);
  };

  const handleSave = async () => {
    if (isLocked() || !onSave || !canSave) return;
    begin('save');
    const source = latestDraft.current;
    const payload: TaskDraftReviewSavePayload = {
      id: draft.id,
      subject: trimmedSubject,
      body: trimmedBody,
    };
    try {
      await onSave(payload);
      if (!mountedRef.current) return;
      const latest = latestDraft.current;
      const hostUnchanged =
        latest.body === source.body && latest.subject === source.subject && latest.updated_at === source.updated_at;
      setLocalSave(
        hostUnchanged
          ? {
              sourceBody: latest.body,
              sourceSubject: latest.subject,
              sourceUpdatedAt: latest.updated_at,
              body: payload.body,
              subject: payload.subject,
            }
          : null
      );
      setCopyState('idle');
      setEditing(false);
    } catch {
      if (mountedRef.current) setError('saveFailed');
    } finally {
      finish();
    }
  };

  const handleDiscard = async () => {
    if (isLocked() || !onDiscard) return;
    begin('discard');
    try {
      await onDiscard(draft.id);
      if (mountedRef.current) {
        clearCopyTimer();
        setDiscarded(true);
      }
    } catch {
      if (mountedRef.current) setError('discardFailed');
    } finally {
      finish();
    }
  };

  const updated = parseUpdatedAt(draft.updated_at);
  const recipient = draft.recipient?.trim();
  const subject = current.subject?.trim();

  return (
    <section
      className={`${styles.root} ${className ?? ''}`}
      aria-label={t('conversation.draftReviewCard.title')}
      aria-busy={submitting || pending === 'save' || pending === 'discard'}
      data-testid='task-draft-review-card'
    >
      <header className={styles.header}>
        <span className={styles.title}>{t('conversation.draftReviewCard.title')}</span>
        <span
          className={styles.safety}
          title={t('conversation.draftReviewCard.copyOnlyHint')}
          data-testid='task-draft-review-safety'
        >
          <Lock theme='outline' size={12} aria-hidden />
          {t('conversation.draftReviewCard.copyOnly')}
        </span>
      </header>

      <div className={styles.content}>
        <div className={styles.metadata} data-testid='task-draft-review-metadata'>
          <span className={styles.pill} data-testid='task-draft-review-channel'>
            {channelLabel}
          </span>
          {recipient ? (
            <span className={styles.meta} data-testid='task-draft-review-recipient'>
              <span className={styles.label}>{t('conversation.draftReviewCard.recipient')}</span>
              <bdi>{recipient}</bdi>
            </span>
          ) : null}
          {!editing && subject ? (
            <span className={styles.meta} data-testid='task-draft-review-subject'>
              <span className={styles.label}>{t('conversation.draftReviewCard.subject')}</span>
              <bdi>{subject}</bdi>
            </span>
          ) : null}
          {current.tone_applied ? (
            <span className={styles.pill} data-testid='task-draft-review-tone'>
              {t('conversation.draftReviewCard.toneApplied')}
            </span>
          ) : null}
          {current.edited ? (
            <span className={styles.meta} data-testid='task-draft-review-edited'>
              {t('conversation.draftReviewCard.edited')}
            </span>
          ) : null}
          {updated ? (
            <time className={styles.time} dateTime={updated.toISOString()} data-testid='task-draft-review-updated'>
              {t('conversation.draftReviewCard.updatedAt', {
                time: updated.toLocaleString(i18n?.language || undefined),
              })}
            </time>
          ) : null}
        </div>

        {editing ? (
          <div className={styles.editor}>
            {canEditSubject ? (
              <div className={styles.field}>
                <label htmlFor={`${fieldId}-subject`}>{t('conversation.draftReviewCard.subject')}</label>
                <Input
                  id={`${fieldId}-subject`}
                  value={subjectDraft}
                  onChange={setSubjectDraft}
                  disabled={locked}
                  aria-label={t('conversation.draftReviewCard.subject')}
                  className={styles.input}
                  data-testid='task-draft-review-subject-input'
                />
              </div>
            ) : null}
            <div className={styles.field}>
              <label htmlFor={`${fieldId}-body`}>{t('conversation.draftReviewCard.body')}</label>
              <Input.TextArea
                id={`${fieldId}-body`}
                value={bodyDraft}
                onChange={setBodyDraft}
                disabled={locked}
                autoFocus
                autoSize={{ minRows: 4, maxRows: 12 }}
                dir='auto'
                aria-label={t('conversation.draftReviewCard.body')}
                aria-invalid={trimmedBody.length === 0}
                className={styles.input}
                data-testid='task-draft-review-body-input'
              />
              {trimmedBody.length === 0 ? (
                <span className={styles.error} role='alert'>
                  {t('conversation.draftReviewCard.bodyRequired')}
                </span>
              ) : null}
            </div>
          </div>
        ) : (
          <div className={styles.body} dir='auto' data-testid='task-draft-review-body'>
            {body}
          </div>
        )}

        {error ? (
          <div className={styles.error} role='alert' data-testid='task-draft-review-error'>
            {error === 'saveFailed'
              ? t('conversation.draftReviewCard.saveFailed')
              : error === 'discardFailed'
                ? t('conversation.draftReviewCard.discardFailed')
                : t('conversation.draftReviewCard.copyNotifyFailed')}
          </div>
        ) : null}
      </div>

      <footer className={styles.footer}>
        <span
          className={copyState === 'failed' ? styles.error : styles.status}
          role='status'
          aria-live='polite'
          data-testid='task-draft-review-copy-status'
          data-copy-state={copyState}
        >
          {copyState === 'copied'
            ? t('conversation.draftReviewCard.copied')
            : copyState === 'failed'
              ? t('conversation.draftReviewCard.copyFailed')
              : ''}
        </span>
        <div className={styles.actions}>
          {editing ? (
            <>
              <Button
                htmlType='button'
                size='small'
                disabled={locked}
                onClick={cancelEditing}
                className={styles.button}
                data-testid='task-draft-review-cancel'
              >
                {t('conversation.draftReviewCard.cancel')}
              </Button>
              <Button
                htmlType='button'
                size='small'
                type='primary'
                disabled={locked || !canSave}
                loading={pending === 'save'}
                onClick={() => {
                  void handleSave();
                }}
                className={styles.button}
                data-testid='task-draft-review-save'
              >
                {t('conversation.draftReviewCard.save')}
              </Button>
            </>
          ) : (
            <>
              {onDiscard ? (
                <Button
                  htmlType='button'
                  size='small'
                  type='text'
                  status='danger'
                  icon={<Delete theme='outline' size={14} />}
                  disabled={locked}
                  loading={pending === 'discard'}
                  onClick={() => {
                    void handleDiscard();
                  }}
                  className={`${styles.button} ${styles.discard}`}
                  data-testid='task-draft-review-discard'
                >
                  {t('conversation.draftReviewCard.discard')}
                </Button>
              ) : null}
              {onSave ? (
                <Button
                  htmlType='button'
                  size='small'
                  icon={<Edit theme='outline' size={14} />}
                  disabled={locked}
                  onClick={startEditing}
                  className={styles.button}
                  data-testid='task-draft-review-edit'
                >
                  {t('conversation.draftReviewCard.edit')}
                </Button>
              ) : null}
              <Button
                htmlType='button'
                size='small'
                type='primary'
                icon={<Copy theme='outline' size={14} />}
                disabled={locked}
                onClick={() => {
                  void handleCopy();
                }}
                className={styles.button}
                data-testid='task-draft-review-copy'
              >
                {t('conversation.draftReviewCard.copy')}
              </Button>
            </>
          )}
        </div>
      </footer>
    </section>
  );
};

/**
 * Batch 4 PR-11C: review card for an external reply draft.
 * The user can edit, copy or discard it; the card never sends anything.
 */
const TaskDraftReviewCard: React.FC<TaskDraftReviewCardProps> = (props) => {
  return <DraftReviewCard key={props.draft.id} {...props} />;
};

export default TaskDraftReviewCard;
