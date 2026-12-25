/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import StatusGlyph from '@/renderer/components/design/StatusGlyph';
import type { WmStatus } from '@/common/theme/designTokens';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  DELIVERY_FAILURE_REASON_KEYS,
  LEADER_RESILIENCE_DESCRIPTION_KEYS,
  LEADER_RESILIENCE_TITLE_KEYS,
  type LeaderResilienceNotice,
  type MemberDeliveryFailure,
} from './teamResilienceSignals';

/**
 * Status tone per notice kind: compaction recovery (#338) is informational/success,
 * mailbox deferral (#338) and truncation are warnings, continuation failure is an error.
 */
export const leaderResilienceStatus = (kind: LeaderResilienceNotice['kind']): WmStatus => {
  switch (kind) {
    case 'continuation':
    case 'proactiveCompact':
    case 'overflowCompactReplay':
      return 'done';
    case 'continuationFailed':
      return 'failed';
    case 'truncation':
    case 'mailboxDeferred':
      return 'needsYou';
    default:
      return 'needsYou';
  }
};

const cardStyle: React.CSSProperties = {
  background: 'var(--wm-surface-raised, var(--color-bg-2))',
  borderColor: 'var(--wm-border-default, var(--color-border-2))',
};

const DetailsToggle: React.FC<{ raw: string; testId: string }> = ({ raw, testId }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <div className='flex flex-col gap-4px min-w-0'>
      <button
        type='button'
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        data-testid={testId + '-toggle'}
        className='self-start bg-transparent border-0 p-0 cursor-pointer text-12px text-t-secondary hover:text-t-primary'
      >
        {open ? t('team.resilience.hideDetails') : t('team.resilience.showDetails')}
      </button>
      {open && (
        <pre
          data-testid={testId + '-details'}
          className='m-0 p-8px rd-4px text-12px text-t-secondary whitespace-pre-wrap [overflow-wrap:anywhere] font-mono'
          style={{ background: 'var(--wm-surface-panel, var(--color-fill-1))' }}
        >
          {raw}
        </pre>
      )}
    </div>
  );
};

const Pill: React.FC<{ children: React.ReactNode; status: WmStatus }> = ({ children, status }) => (
  <span
    className='inline-flex items-center max-w-full px-6px h-18px rd-9px text-11px border border-solid [overflow-wrap:anywhere]'
    style={{
      color: 'var(--wm-text-secondary, var(--text-secondary))',
      borderColor:
        status === 'failed'
          ? 'var(--wm-status-failed)'
          : status === 'needsYou'
            ? 'var(--wm-status-needs-you)'
            : 'var(--wm-border-default, var(--color-border-2))',
    }}
  >
    {children}
  </span>
);

/** Leader / backend names may be long; keep pills wrapping inside narrow windows. */
const metaPillClass = 'inline-flex min-w-0 max-w-full';

/** Enterprise status card for a Core leader resilience notice. */
export const LeaderResilienceNoticeCard: React.FC<{
  notice: LeaderResilienceNotice;
  compact?: boolean;
  testId?: string;
}> = ({ notice, compact = false, testId = 'leader-resilience-card' }) => {
  const { t } = useTranslation();
  const status = leaderResilienceStatus(notice.kind);
  const title = t(LEADER_RESILIENCE_TITLE_KEYS[notice.kind]);
  const description = t(LEADER_RESILIENCE_DESCRIPTION_KEYS[notice.kind], {
    leader: notice.leaderName,
    backend: notice.backend ?? '',
    delivered: notice.deliveredCount ?? 0,
    deferred: notice.deferredCount ?? 0,
  });
  return (
    <div
      role='status'
      data-testid={testId}
      data-kind={notice.kind}
      className={
        'min-w-0 max-w-full w-full flex flex-col gap-4px border border-solid rd-6px [overflow-wrap:anywhere] ' +
        (compact ? 'p-6px' : 'p-8px')
      }
      style={{
        ...cardStyle,
        borderInlineStartWidth: 3,
        borderInlineStartColor:
          status === 'failed'
            ? 'var(--wm-status-failed)'
            : status === 'needsYou'
              ? 'var(--wm-status-needs-you)'
              : 'var(--wm-status-done)',
      }}
    >
      <div className='flex items-center flex-wrap gap-6px min-w-0'>
        <StatusGlyph status={status} size={12} label={title} />
        <span className='text-13px font-medium text-t-primary min-w-0'>{title}</span>
        <span className={metaPillClass}>
          <Pill status={status}>{t('team.resilience.leaderLabel', { leader: notice.leaderName })}</Pill>
        </span>
        {notice.backend && (
          <span className={metaPillClass}>
            <Pill status={status}>{notice.backend}</Pill>
          </span>
        )}
      </div>
      <div className='text-12px text-t-secondary'>{description}</div>
      {notice.kind === 'continuation' && notice.activeTaskCount !== null && notice.memberCount !== null && (
        <div className='text-12px text-t-tertiary' data-testid={testId + '-handoff'}>
          {t('team.resilience.leader.continuation.handoff', {
            tasks: notice.activeTaskCount,
            members: notice.memberCount,
          })}
        </div>
      )}
      {notice.kind === 'proactiveCompact' && notice.usagePercent !== null && (
        <div className='text-12px text-t-tertiary' data-testid={testId + '-usage'}>
          {t('team.resilience.leader.proactiveCompact.usage', { percent: notice.usagePercent })}
        </div>
      )}
      {notice.kind === 'mailboxDeferred' && notice.deliveredCount !== null && notice.deferredCount !== null && (
        <div
          className='flex flex-wrap gap-x-12px gap-y-2px text-12px text-t-tertiary'
          data-testid={testId + '-mailbox'}
        >
          <span>{t('team.resilience.leader.mailboxDeferred.delivered', { count: notice.deliveredCount })}</span>
          <span>{t('team.resilience.leader.mailboxDeferred.deferred', { count: notice.deferredCount })}</span>
        </div>
      )}
      {notice.kind === 'continuationFailed' && notice.reason && (
        <div className='text-12px text-t-secondary' data-testid={testId + '-reason'}>
          {t('team.resilience.reasonLabel')}
          {notice.reason}
        </div>
      )}
      <DetailsToggle raw={notice.raw} testId={testId} />
    </div>
  );
};

/** Highlighted work-item timeline entry for a Core teammate delivery failure (#330). */
export const MemberDeliveryFailureCard: React.FC<{ failure: MemberDeliveryFailure; testId?: string }> = ({
  failure,
  testId = 'member-delivery-failure-card',
}) => {
  const { t } = useTranslation();
  const status: WmStatus = failure.exhausted ? 'failed' : 'needsYou';
  const title = t(
    failure.exhausted ? 'team.resilience.delivery.titleExhausted' : 'team.resilience.delivery.titleRetry'
  );
  const reason = failure.reason === 'other' ? failure.rawReason : t(DELIVERY_FAILURE_REASON_KEYS[failure.reason]);
  return (
    <div
      role='status'
      data-testid={testId}
      data-exhausted={failure.exhausted ? 'true' : 'false'}
      className='min-w-0 max-w-full flex flex-col gap-4px border border-solid rd-6px p-6px [overflow-wrap:anywhere]'
      style={{
        ...cardStyle,
        borderInlineStartWidth: 3,
        borderInlineStartColor: failure.exhausted ? 'var(--wm-status-failed)' : 'var(--wm-status-needs-you)',
      }}
    >
      <div className='flex items-center flex-wrap gap-6px min-w-0'>
        <StatusGlyph status={status} size={12} label={title} />
        <span className='text-13px font-medium text-t-primary min-w-0'>{title}</span>
        <Pill status={status}>{t('team.resilience.delivery.member', { member: failure.member })}</Pill>
      </div>
      <div className='flex flex-wrap gap-x-12px gap-y-2px text-12px text-t-secondary'>
        <span data-testid={testId + '-reason'}>
          {t('team.resilience.reasonLabel')}
          {reason}
        </span>
        {failure.messageCount !== null && (
          <span data-testid={testId + '-attempts'}>
            {failure.attempt !== null && failure.maxAttempts !== null
              ? t('team.resilience.delivery.messagesWithAttempt', {
                  count: failure.messageCount,
                  attempt: failure.attempt,
                  max: failure.maxAttempts,
                })
              : t('team.resilience.delivery.messages', { count: failure.messageCount })}
          </span>
        )}
      </div>
      <div className='text-12px text-t-secondary' data-testid={testId + '-outcome'}>
        {t(failure.exhausted ? 'team.resilience.delivery.outcomeExhausted' : 'team.resilience.delivery.outcomeRetry')}
      </div>
      <DetailsToggle raw={failure.raw} testId={testId} />
    </div>
  );
};
