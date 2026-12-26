/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import type { TaskResultsSummary, TaskVerificationStatus } from '@/common/types/agent/taskSession';
import { copyText } from '@/renderer/utils/ui/clipboard';
import { openExternalUrl } from '@/renderer/utils/platform';
import { Button, Message } from '@arco-design/web-react';
import { Copy, Down, Right } from '@icon-park/react';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { parseDelivery } from './taskDetailModel';
import { formatBytes, isHttpUrl, taskResultsCount } from './taskResultsModel';

type Props = {
  results: TaskResultsSummary;
  /** Opens the task's Review tab, where recorded diffs are shown. */
  onOpenReview?: () => void;
};

const VERIFICATION_TONE: Record<TaskVerificationStatus, string> = {
  pending: 'text-t-secondary',
  partial: 'text-t-secondary',
  passed: 'text-[rgb(var(--success-6))]',
  failed: 'text-[rgb(var(--danger-6))]',
};

const VERIFICATION_LABEL: Record<TaskVerificationStatus, string> = {
  pending: 'conversation.taskBoard.results.verificationStatus.pending',
  partial: 'conversation.taskBoard.results.verificationStatus.partial',
  passed: 'conversation.taskBoard.results.verificationStatus.passed',
  failed: 'conversation.taskBoard.results.verificationStatus.failed',
};

const SectionTitle: React.FC<{ label: string; count?: number }> = ({ label, count }) => (
  <div className='flex items-center gap-6px text-12px font-medium text-t-secondary'>
    <span>{label}</span>
    {count !== undefined ? <span className='text-t-tertiary tabular-nums'>{count}</span> : null}
  </div>
);

/**
 * Batch 3 PR-8: persisted task results (changed files, deliverables, verification,
 * delivery, drafts) from Core #342. Rendered only when `results` has real entries.
 */
const TaskResultsPanel: React.FC<Props> = ({ results, onOpenReview }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(true);

  const copy = (text: string) => {
    copyText(text)
      .then(() => Message.success(t('conversation.taskBoard.results.copied')))
      .catch(() => Message.error(t('conversation.taskBoard.results.copyFailed')));
  };
  const openUrl = (url: string) => {
    openExternalUrl(url).catch((error: unknown) => console.error('[TaskResults] Failed to open link:', error));
  };

  const copyButton = (text: string, testId: string) => (
    <Button
      size='mini'
      type='text'
      icon={<Copy theme='outline' size='13' />}
      aria-label={t('conversation.taskBoard.results.copy')}
      title={t('conversation.taskBoard.results.copy')}
      data-testid={testId}
      onClick={() => copy(text)}
    />
  );

  const delivery = results.delivery ? parseDelivery({ delivery: results.delivery }) : {};
  const deliveryHasKnownPart = Boolean(delivery.pull_request || delivery.adopt || delivery.issue_comment);

  return (
    <section className='flex flex-col gap-10px min-w-0' data-testid='task-results-panel'>
      <button
        type='button'
        className='self-start flex items-center gap-4px bg-transparent border-none p-0 cursor-pointer text-13px font-medium text-t-primary'
        aria-expanded={open}
        data-testid='task-results-toggle'
        onClick={() => setOpen((value) => !value)}
      >
        {open ? <Down theme='outline' size='12' /> : <Right theme='outline' size='12' className='rtl:rotate-180' />}
        {t('conversation.taskBoard.results.title')}
        <span className='text-12px font-normal text-t-tertiary tabular-nums'>{taskResultsCount(results)}</span>
      </button>
      {open ? (
        <div
          className='flex flex-col rd-8px border border-solid border-[var(--color-border-2)] bg-2 divide-y divide-border-2'
          data-testid='task-results-body'
        >
          {results.changed_files.length > 0 ? (
            <div className='flex flex-col gap-6px px-12px py-10px min-w-0' data-testid='task-results-changed-files'>
              <div className='flex flex-wrap items-center justify-between gap-6px'>
                <SectionTitle
                  label={t('conversation.taskBoard.results.changedFiles')}
                  count={results.changed_files.length}
                />
                {onOpenReview && results.changed_files.some((file) => file.diff_evidence_id) ? (
                  <Button size='mini' type='text' data-testid='task-results-open-review' onClick={onOpenReview}>
                    {t('conversation.taskBoard.results.viewDiff')}
                  </Button>
                ) : null}
              </div>
              <ul className='m-0 p-0 list-none flex flex-col gap-2px'>
                {results.changed_files.map((file) => (
                  <li key={file.path} className='flex items-center gap-8px min-w-0 text-12px'>
                    <span className='font-mono text-t-primary break-all min-w-0 flex-1' title={file.path}>
                      {file.path}
                    </span>
                    {file.change_type ? <span className='shrink-0 text-t-tertiary'>{file.change_type}</span> : null}
                    {file.added_lines !== undefined || file.deleted_lines !== undefined ? (
                      <span className='shrink-0 tabular-nums text-t-tertiary'>
                        {file.added_lines !== undefined ? `+${file.added_lines}` : ''}
                        {file.added_lines !== undefined && file.deleted_lines !== undefined ? ' ' : ''}
                        {file.deleted_lines !== undefined ? `−${file.deleted_lines}` : ''}
                      </span>
                    ) : null}
                    {copyButton(file.path, 'task-results-copy-path')}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {results.deliverables.length > 0 ? (
            <div className='flex flex-col gap-6px px-12px py-10px min-w-0' data-testid='task-results-deliverables'>
              <SectionTitle
                label={t('conversation.taskBoard.results.deliverables')}
                count={results.deliverables.length}
              />
              <ul className='m-0 p-0 list-none flex flex-col gap-4px'>
                {results.deliverables.map((item) => {
                  const size = formatBytes(item.size_bytes);
                  return (
                    <li key={item.id} className='flex flex-wrap items-center gap-x-8px gap-y-2px min-w-0 text-12px'>
                      {isHttpUrl(item.reference) ? (
                        <a
                          href={item.reference}
                          className='text-[rgb(var(--primary-6))] break-all min-w-0'
                          onClick={(event) => {
                            event.preventDefault();
                            openUrl(item.reference!);
                          }}
                        >
                          {item.title}
                        </a>
                      ) : (
                        <span className='text-t-primary break-all min-w-0'>{item.title}</span>
                      )}
                      <span className='text-t-tertiary'>{item.kind}</span>
                      {item.status ? <span className='text-t-tertiary'>{item.status}</span> : null}
                      {size ? <span className='text-t-tertiary tabular-nums'>{size}</span> : null}
                      {item.reference && !isHttpUrl(item.reference) ? (
                        <span className='flex items-center gap-2px min-w-0'>
                          <span className='font-mono text-t-tertiary break-all'>{item.reference}</span>
                          {copyButton(item.reference, 'task-results-copy-reference')}
                        </span>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}

          {results.verification ? (
            <div className='flex flex-col gap-6px px-12px py-10px min-w-0' data-testid='task-results-verification'>
              <SectionTitle label={t('conversation.taskBoard.results.verification')} />
              <div className='flex flex-wrap items-center gap-x-10px gap-y-2px text-12px'>
                <span className={`font-medium ${VERIFICATION_TONE[results.verification.status]}`}>
                  {t(VERIFICATION_LABEL[results.verification.status])}
                </span>
                <span className='text-t-secondary tabular-nums'>
                  {t('conversation.taskBoard.results.verificationCounts', {
                    passed: results.verification.passed,
                    total: results.verification.total,
                  })}
                </span>
                {results.verification.failed > 0 ? (
                  <span className='text-[rgb(var(--danger-6))] tabular-nums'>
                    {t('conversation.taskBoard.results.verificationFailed', { count: results.verification.failed })}
                  </span>
                ) : null}
                {results.verification.needs_verification > 0 ? (
                  <span className='text-t-secondary tabular-nums'>
                    {t('conversation.taskBoard.results.verificationNeeds', {
                      count: results.verification.needs_verification,
                    })}
                  </span>
                ) : null}
              </div>
            </div>
          ) : null}

          {results.delivery ? (
            <div className='flex flex-col gap-6px px-12px py-10px min-w-0' data-testid='task-results-delivery'>
              <SectionTitle label={t('conversation.taskBoard.results.delivery')} />
              <div className='flex flex-wrap items-center gap-x-10px gap-y-2px text-12px'>
                {delivery.adopt ? (
                  <span className='text-t-secondary'>
                    {delivery.adopt.status === 'adopted'
                      ? t('conversation.taskBoard.results.adopted')
                      : delivery.adopt.status === 'conflict'
                        ? t('conversation.taskBoard.needsYou.merge_conflict')
                        : delivery.adopt.status}
                    {delivery.adopt.branch ? (
                      <span className='font-mono text-t-tertiary'> · {delivery.adopt.branch}</span>
                    ) : null}
                  </span>
                ) : null}
                {delivery.pull_request ? (
                  <a
                    href={delivery.pull_request.url}
                    className='text-[rgb(var(--primary-6))] break-all'
                    data-testid='task-results-pr-link'
                    onClick={(event) => {
                      event.preventDefault();
                      openUrl(delivery.pull_request!.url);
                    }}
                  >
                    {delivery.pull_request.number
                      ? t('conversation.taskBoard.results.pullRequestNumber', { number: delivery.pull_request.number })
                      : t('conversation.taskBoard.results.pullRequest')}
                  </a>
                ) : null}
                {delivery.issue_comment ? (
                  <a
                    href={delivery.issue_comment.url}
                    className='text-[rgb(var(--primary-6))] break-all'
                    data-testid='task-results-issue-comment-link'
                    onClick={(event) => {
                      event.preventDefault();
                      openUrl(delivery.issue_comment!.url);
                    }}
                  >
                    {t('conversation.taskBoard.results.issueComment')}
                  </a>
                ) : null}
                {!deliveryHasKnownPart ? (
                  <span className='text-t-secondary'>{t('conversation.taskBoard.results.deliveryRecorded')}</span>
                ) : null}
              </div>
            </div>
          ) : null}

          {results.drafts.length > 0 ? (
            <div className='flex flex-col gap-6px px-12px py-10px min-w-0' data-testid='task-results-drafts'>
              <SectionTitle label={t('conversation.taskBoard.results.drafts')} count={results.drafts.length} />
              <ul className='m-0 p-0 list-none flex flex-col gap-6px'>
                {results.drafts.map((draft) => (
                  <li key={draft.id} className='flex flex-col gap-2px min-w-0 text-12px'>
                    <div className='flex flex-wrap items-center gap-x-8px gap-y-2px min-w-0'>
                      <span className='text-t-primary break-words min-w-0'>{draft.title}</span>
                      {draft.posted_url && isHttpUrl(draft.posted_url) ? (
                        <a
                          href={draft.posted_url}
                          className='text-[rgb(var(--primary-6))]'
                          data-testid='task-results-draft-posted'
                          onClick={(event) => {
                            event.preventDefault();
                            openUrl(draft.posted_url!);
                          }}
                        >
                          {t('conversation.taskBoard.results.posted')}
                        </a>
                      ) : (
                        <span className='text-t-tertiary'>{t('conversation.taskBoard.results.notPosted')}</span>
                      )}
                      {draft.preview ? copyButton(draft.preview, 'task-results-copy-draft') : null}
                    </div>
                    {draft.preview ? (
                      <div className='text-t-secondary whitespace-pre-wrap break-words line-clamp-3'>
                        {draft.preview}
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
};

export default TaskResultsPanel;
