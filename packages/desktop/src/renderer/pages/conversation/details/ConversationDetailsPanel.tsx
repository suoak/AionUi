/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { Button, Spin, Tag, Tooltip } from '@arco-design/web-react';
import { CheckOne, Round, Right, Time } from '@icon-park/react';
import classNames from 'classnames';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import ReleaseLockCapabilityBadge from '@/renderer/components/release-lock/ReleaseLockCapabilityBadge';
import {
  laneForItem,
  NEEDS_YOU_REASON_I18N,
  needsYouReasonForItem,
  planProgress,
} from '@/renderer/pages/tasks/laneModel';
import { dispatchChatMessageJump } from '@/renderer/utils/chat/chatMinimapEvents';
import type { ConversationDetails } from './useConversationDetails';
import type { PlanEntry } from './detailsModel';

const PRIORITY_KEYS = ['none', 'low', 'medium', 'high', 'urgent'] as const;

const Section: React.FC<{ title: string; testId: string; extra?: React.ReactNode; children: React.ReactNode }> = ({
  title,
  testId,
  extra,
  children,
}) => (
  <section data-testid={testId} className='px-16px py-12px border-0 border-b border-solid border-[var(--bg-3)]'>
    <div className='flex items-center justify-between gap-8px mb-8px'>
      <h3 className='m-0 text-12px font-medium uppercase tracking-wide text-t-secondary'>{title}</h3>
      {extra}
    </div>
    {children}
  </section>
);

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className='flex items-start gap-8px py-3px text-13px min-w-0'>
    <span className='w-88px shrink-0 text-t-secondary'>{label}</span>
    <span className='flex-1 min-w-0 text-t-primary break-words'>{children}</span>
  </div>
);

const formatTime = (ms: number, locale: string): string =>
  new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ms));

const PlanStatusIcon: React.FC<{ status: PlanEntry['status'] }> = ({ status }) => {
  if (status === 'completed') return <CheckOne theme='filled' size='14' fill='rgb(var(--success-6))' />;
  if (status === 'in_progress') return <Time theme='outline' size='14' fill='rgb(var(--primary-6))' />;
  return <Round theme='outline' size='14' fill='var(--color-text-3)' />;
};

/**
 * 3.0 V4 Details rail view: the conversation's task, plan progress and a
 * message outline. Every section comes from Core and is left out when Core has
 * nothing for it.
 */
const ConversationDetailsPanel: React.FC<{ conversationId: string; details: ConversationDetails }> = ({
  conversationId,
  details,
}) => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { task, boardItem, outline, outlineLoading } = details;
  const progress = boardItem ? planProgress(boardItem) : null;
  const planEntries = outline.planEntries;
  const planDone = planEntries.filter((entry) => entry.status === 'completed').length;
  const lane = boardItem ? laneForItem(boardItem) : null;
  const reason = boardItem ? needsYouReasonForItem(boardItem) : null;
  const locale = i18n.language || 'en-US';

  return (
    <div className='h-full flex flex-col min-h-0' data-testid='conversation-details'>
      <div className='flex items-center ps-20px pe-8px h-36px flex-shrink-0 border-0 border-b border-solid border-[var(--bg-3)]'>
        <span className='text-14px font-medium text-t-primary truncate'>{t('conversation.details.title')}</span>
      </div>
      <div className='flex-1 min-h-0 overflow-y-auto'>
        {task ? (
          <Section
            title={t('conversation.details.task')}
            testId='conversation-details-task'
            extra={
              <Button
                type='text'
                size='mini'
                data-testid='conversation-details-open-task'
                onClick={() => navigate(`/tasks?task=${encodeURIComponent(task.id)}`)}
              >
                {t('conversation.taskBoard.conversationTask.open')}
              </Button>
            }
          >
            <div className='text-14px font-medium text-t-primary mb-6px break-words'>
              {boardItem?.title || task.title}
            </div>
            {lane ? (
              <Row label={t('conversation.taskBoard.detail3.lane')}>
                <span
                  className={classNames(lane === 'needs_you' && 'text-[rgb(var(--warning-6))]')}
                  data-testid='conversation-details-lane'
                >
                  {t(`conversation.taskBoard.lanes.${lane}`)}
                  {reason ? ` · ${t(NEEDS_YOU_REASON_I18N[reason])}` : ''}
                </span>
              </Row>
            ) : (
              <Row label={t('conversation.taskBoard.detail.runStatus')}>
                {t(`conversation.taskSession.status.${task.status}`)}
              </Row>
            )}
            <Row label={t('conversation.taskBoard.detail.mode')}>{t(`conversation.taskBoard.mode.${task.mode}`)}</Row>
            {boardItem && boardItem.priority > 0 ? (
              <Row label={t('conversation.taskBoard.detail.priority')}>
                {t(`conversation.taskBoard.priority.${PRIORITY_KEYS[boardItem.priority] ?? 'none'}`)}
              </Row>
            ) : null}
            {boardItem?.assignee ? (
              <Row label={t('conversation.taskBoard.detail.assignee')}>
                {`${t(`conversation.taskBoard.assignee.kind.${boardItem.assignee.kind}`)}: ${boardItem.assignee.id}`}
              </Row>
            ) : null}
            {boardItem && boardItem.labels.length > 0 ? (
              <Row label={t('conversation.taskBoard.detail.labels')}>
                <span className='flex flex-wrap gap-4px'>
                  {boardItem.labels.map((label) => (
                    <Tag key={label} size='small'>
                      {label}
                    </Tag>
                  ))}
                </span>
              </Row>
            ) : null}
            {boardItem?.source ? (
              <Row label={t('conversation.taskBoard.detail3.source')}>
                {t(`conversation.taskBoard.detail3.sources.${boardItem.source}`)}
              </Row>
            ) : null}
            <Row label={t('conversation.taskBoard.detail.createdAt')}>{formatTime(task.created_at, locale)}</Row>
            <Row label={t('conversation.taskBoard.detail.updatedAt')}>
              {formatTime(boardItem?.updated_at ?? task.updated_at, locale)}
            </Row>
            {task.objective.trim() && task.objective.trim() !== task.title.trim() ? (
              <p className='mt-8px mb-0 text-13px text-t-secondary line-clamp-4 break-words' title={task.objective}>
                {task.objective}
              </p>
            ) : null}
            {task.acceptance_criteria.length > 0 ? (
              <div className='mt-8px'>
                <div className='text-12px text-t-secondary mb-4px'>
                  {t('conversation.taskBoard.detail.acceptanceCriteria')}
                </div>
                <ul className='m-0 ps-16px text-13px text-t-primary'>
                  {task.acceptance_criteria.map((criterion, index) => (
                    <li key={`${index}-${criterion}`} className='break-words'>
                      {criterion}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </Section>
        ) : null}

        {boardItem?.release_lock ? (
          <Section title={t('conversation.taskBoard.releaseLock.title')} testId='conversation-details-release-lock'>
            <ReleaseLockCapabilityBadge summary={boardItem.release_lock} variant='detail' />
          </Section>
        ) : null}

        {progress || planEntries.length > 0 ? (
          <Section title={t('conversation.details.plan')} testId='conversation-details-plan'>
            {(() => {
              const done = progress?.done ?? planDone;
              const total = progress?.total ?? planEntries.length;
              const current =
                progress?.current ?? planEntries.find((entry) => entry.status === 'in_progress')?.content ?? null;
              return (
                <>
                  <div className='flex items-center gap-8px'>
                    <div className='flex-1 h-6px rd-3px bg-fill-3 overflow-hidden'>
                      <div
                        className='h-full bg-[rgb(var(--primary-6))]'
                        style={{ width: `${Math.round((done / Math.max(total, 1)) * 100)}%` }}
                      />
                    </div>
                    <span
                      className='text-12px tabular-nums text-t-secondary'
                      data-testid='conversation-details-plan-count'
                    >
                      {t('conversation.taskBoard.flow.planProgress', { done, total })}
                    </span>
                  </div>
                  {current ? <div className='mt-6px text-13px text-t-primary break-words'>{current}</div> : null}
                </>
              );
            })()}
            {planEntries.length > 0 ? (
              <ul
                className='m-0 mt-8px p-0 list-none flex flex-col gap-4px'
                data-testid='conversation-details-plan-steps'
              >
                {planEntries.map((entry, index) => (
                  <li key={`${index}-${entry.content}`} className='flex items-start gap-6px text-13px min-w-0'>
                    <span className='mt-2px shrink-0 inline-flex'>
                      <PlanStatusIcon status={entry.status} />
                    </span>
                    <span
                      className={classNames(
                        'min-w-0 break-words',
                        entry.status === 'completed' ? 'text-t-secondary line-through' : 'text-t-primary'
                      )}
                    >
                      {entry.content}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </Section>
        ) : null}

        {outline.turns.length > 0 || (details.hasMessages && outlineLoading) ? (
          <Section
            title={t('conversation.details.messages')}
            testId='conversation-details-messages'
            extra={outlineLoading ? <Spin size={12} /> : null}
          >
            {outline.turns.length > 0 ? (
              <ol className='m-0 p-0 list-none flex flex-col gap-2px'>
                {outline.turns.map((turn) => (
                  <li key={turn.messageId ?? turn.index}>
                    <Tooltip content={turn.questionRaw.slice(0, 280)} position='left' mini>
                      <button
                        type='button'
                        data-testid='conversation-details-turn'
                        className='w-full flex items-center gap-8px px-6px py-4px rd-6px border-none bg-transparent text-start cursor-pointer hover:bg-fill-2 text-13px text-t-primary'
                        onClick={() =>
                          dispatchChatMessageJump({
                            conversation_id: conversationId,
                            messageId: turn.messageId,
                            msgId: turn.msgId,
                            align: 'start',
                            behavior: 'smooth',
                          })
                        }
                      >
                        <span className='w-20px shrink-0 text-end tabular-nums text-12px text-t-secondary'>
                          {turn.index}
                        </span>
                        <span dir='auto' className='flex-1 min-w-0 truncate' style={{ textAlign: 'match-parent' }}>
                          {turn.question}
                        </span>
                        <Right theme='outline' size='12' className='shrink-0 text-t-secondary rtl:rotate-180' />
                      </button>
                    </Tooltip>
                  </li>
                ))}
              </ol>
            ) : null}
          </Section>
        ) : null}
      </div>
    </div>
  );
};

export default ConversationDetailsPanel;
