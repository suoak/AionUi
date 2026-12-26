/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { ipcBridge } from '@/common';
import type { ReleaseLockEvent, ReleaseLockSummary } from '@/common/types/releaseLock';
import type { ApprovalRequest, RemoteApprovalDecision } from '@/common/types/remoteApproval';
import { minutesLeft } from '@/renderer/pages/tasks/remoteApprovalModel';
import { Button, Tag } from '@arco-design/web-react';
import { Lock } from '@icon-park/react';
import classNames from 'classnames';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  formatShortDigest,
  matchEventForApproval,
  RELEASE_LOCK_ACTION_I18N,
  releaseDigestOf,
} from './releaseLockModel';

const TICK_MS = 30_000;

export type ReleaseLockApprovalCardProps = {
  request: ApprovalRequest;
  event?: ReleaseLockEvent | null;
  summary?: ReleaseLockSummary | null;
  now?: () => number;
  onDecided?: (updated: ApprovalRequest) => void;
};

const STATUS_DOT: Record<'pending' | 'approved' | 'rejected' | 'expired' | 'invalidated', string> = {
  pending: 'bg-wm-status-needs-you',
  approved: 'bg-wm-status-done',
  rejected: 'bg-wm-status-failed',
  expired: 'bg-fill-4',
  invalidated: 'bg-fill-4',
};

/**
 * Interactive release-lock approval card for approval_requests(kind='release').
 * Wired directly to POST /api/approval-requests/{id}/decision (no separate grant route).
 */
const ReleaseLockApprovalCard: React.FC<ReleaseLockApprovalCardProps> = ({
  request,
  event,
  summary,
  now = Date.now,
  onDecided,
}) => {
  const { t } = useTranslation();
  const [clock, setClock] = useState(() => now());
  const [submitting, setSubmitting] = useState<RemoteApprovalDecision | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  const isPendingStatus = request.status === 'pending';
  const expired = isPendingStatus && request.expires_at <= clock;
  const effectiveStatus = expired ? 'expired' : request.status;
  const canDecide = effectiveStatus === 'pending';

  useEffect(() => {
    if (!canDecide) return undefined;
    const timer = setInterval(() => setClock(now()), TICK_MS);
    return () => clearInterval(timer);
  }, [canDecide, now]);

  const matchedEvent = event ?? matchEventForApproval(request, summary?.recent_events);
  const digest = releaseDigestOf(request);
  const shortDigest = formatShortDigest(digest);

  const heading =
    effectiveStatus === 'pending'
      ? t('conversation.taskBoard.releaseLock.pendingTitle')
      : effectiveStatus === 'approved'
        ? t('conversation.taskBoard.releaseLock.approved')
        : effectiveStatus === 'rejected'
          ? t('conversation.taskBoard.releaseLock.rejected')
          : effectiveStatus === 'expired'
            ? t('conversation.taskBoard.releaseLock.expired')
            : t('conversation.taskBoard.releaseLock.invalidated');

  const handleDecision = async (decision: RemoteApprovalDecision) => {
    if (submitting || !canDecide) return;
    setSubmitting(decision);
    setErrorText(null);
    try {
      const updated = await ipcBridge.remoteApproval.decide.invoke({
        id: request.id,
        decision,
        digest,
      });
      onDecided?.(updated);
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      setErrorText(t('conversation.taskBoard.releaseLock.decideFailed', { reason }));
    } finally {
      setSubmitting(null);
    }
  };

  return (
    <div
      data-testid='release-lock-approval-card'
      data-request-id={request.id}
      data-status={effectiveStatus}
      role={canDecide ? 'alert' : 'status'}
      className='box-border w-full rd-[var(--wm-radius-inner)] bg-wm-raised border border-solid border-wm-border-subtle px-12px py-10px flex flex-col gap-8px text-13px'
    >
      <div className='flex flex-wrap items-center justify-between gap-6px min-w-0'>
        <div className='flex items-center gap-6px min-w-0'>
          <span className={classNames('shrink-0 w-6px h-6px rd-full', STATUS_DOT[effectiveStatus])} aria-hidden />
          <Lock theme='outline' size='14' className='shrink-0 text-t-secondary' />
          <span className='font-medium text-t-primary break-words' data-testid='release-lock-card-heading'>
            {heading}
          </span>
        </div>
        <div className='flex flex-wrap items-center gap-6px'>
          {matchedEvent ? (
            <Tag size='small' bordered data-testid='release-lock-action-kind'>
              {t(RELEASE_LOCK_ACTION_I18N[matchedEvent.action_kind])}
            </Tag>
          ) : null}
          {canDecide ? (
            <span className='text-12px text-t-secondary tabular-nums' data-testid='release-lock-expiry'>
              {t('conversation.taskBoard.releaseLock.expiresIn', { minutes: minutesLeft(request.expires_at, clock) })}
            </span>
          ) : null}
        </div>
      </div>

      <div className='flex flex-wrap items-center gap-x-12px gap-y-4px text-12px text-t-secondary min-w-0'>
        {matchedEvent?.matched_rule ? (
          <span className='min-w-0 break-all' data-testid='release-lock-rule'>
            {t('conversation.taskBoard.releaseLock.ruleLabel')}:{' '}
            <code className='font-mono text-t-primary'>{matchedEvent.matched_rule}</code>
          </span>
        ) : null}
        {matchedEvent?.backend ? (
          <span className='min-w-0 break-all' data-testid='release-lock-backend'>
            {t('conversation.taskBoard.releaseLock.backendLabel')}:{' '}
            <span className='text-t-primary'>{matchedEvent.backend}</span>
          </span>
        ) : null}
        {digest ? (
          <span className='min-w-0 break-all' title={digest} data-testid='release-lock-digest'>
            {t('conversation.taskBoard.releaseLock.digestLabel')}:{' '}
            <code className='font-mono text-t-primary'>{shortDigest}</code>
          </span>
        ) : null}
      </div>

      {errorText ? (
        <div className='text-12px text-wm-status-failed break-words' role='alert' data-testid='release-lock-error'>
          {errorText}
        </div>
      ) : null}

      {canDecide ? (
        <div className='flex flex-wrap items-center gap-8px pt-2px'>
          <Button
            size='mini'
            type='primary'
            loading={submitting === 'approve'}
            disabled={submitting !== null}
            data-testid='release-lock-approve'
            onClick={() => void handleDecision('approve')}
          >
            {t('conversation.taskBoard.releaseLock.approveOnce')}
          </Button>
          <Button
            size='mini'
            type='outline'
            status='danger'
            loading={submitting === 'reject'}
            disabled={submitting !== null}
            data-testid='release-lock-reject'
            onClick={() => void handleDecision('reject')}
          >
            {t('conversation.taskBoard.releaseLock.reject')}
          </Button>
        </div>
      ) : null}
    </div>
  );
};

export default ReleaseLockApprovalCard;
