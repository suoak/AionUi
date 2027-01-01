/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@arco-design/web-react';
import {
  deriveTaskNextSteps,
  MAX_TASK_NEXT_STEP_CARDS,
  type TaskNextStepCardItem,
  type TaskNextStepKind,
  type TaskNextStepSignals,
} from './taskNextSteps.types';
import styles from './TaskNextStepCards.module.css';

export type TaskNextStepCardsProps = {
  /** Real persisted-state signals; ignored when `items` is given. */
  signals?: TaskNextStepSignals;
  /** Pre-derived cards (e.g. from `deriveTaskNextSteps`). */
  items?: readonly TaskNextStepCardItem[];
  /** Runs the card's action. Without it nothing is actionable, so nothing is rendered. */
  onAction?: (item: TaskNextStepCardItem) => void;
  /**
   * Kinds the host can really perform. When given, cards of other kinds are hidden,
   * so no button is shown for an action the host cannot carry out.
   */
  availableActions?: readonly TaskNextStepKind[];
  /** Card id (or kind) whose action is in flight: spinner on it, all buttons locked. */
  busyActionId?: string | null;
  /** Locks every action button. */
  disabled?: boolean;
  className?: string;
};

type CardCopy = { title: string; description: string; action: string };

/** Static keys only: every entry is a literal so the i18n checker sees each key. */
const CARD_COPY: Record<TaskNextStepKind, CardCopy> = {
  review_decision_gate: {
    title: 'conversation.nextSteps.reviewDecisionGate.title',
    description: 'conversation.nextSteps.reviewDecisionGate.description',
    action: 'conversation.nextSteps.reviewDecisionGate.action',
  },
  replan_after_failure: {
    title: 'conversation.nextSteps.replanAfterFailure.title',
    description: 'conversation.nextSteps.replanAfterFailure.description',
    action: 'conversation.nextSteps.replanAfterFailure.action',
  },
  run_verification: {
    title: 'conversation.nextSteps.runVerification.title',
    description: 'conversation.nextSteps.runVerification.description',
    action: 'conversation.nextSteps.runVerification.action',
  },
  inspect_changed_files: {
    title: 'conversation.nextSteps.inspectChangedFiles.title',
    description: 'conversation.nextSteps.inspectChangedFiles.description',
    action: 'conversation.nextSteps.inspectChangedFiles.action',
  },
  create_worktree: {
    title: 'conversation.nextSteps.createWorktree.title',
    description: 'conversation.nextSteps.createWorktree.description',
    action: 'conversation.nextSteps.createWorktree.action',
  },
  prepare_reply_draft: {
    title: 'conversation.nextSteps.prepareReplyDraft.title',
    description: 'conversation.nextSteps.prepareReplyDraft.description',
    action: 'conversation.nextSteps.prepareReplyDraft.action',
  },
  review_delivery: {
    title: 'conversation.nextSteps.reviewDelivery.title',
    description: 'conversation.nextSteps.reviewDelivery.description',
    action: 'conversation.nextSteps.reviewDelivery.action',
  },
};

const FAILED_VERIFICATION_DESCRIPTION = 'conversation.nextSteps.runVerification.failedDescription';
const RETRY_VERIFICATION_ACTION = 'conversation.nextSteps.runVerification.retryAction';

const isKnownKind = (kind: unknown): kind is TaskNextStepKind =>
  typeof kind === 'string' && Object.prototype.hasOwnProperty.call(CARD_COPY, kind);

/**
 * Batch 4 PR-11: "Next steps" section with compact action cards derived from the
 * task's real persisted state. Renders nothing when no suggestion applies.
 * Standalone: the host mounts it and decides what each action does.
 */
const TaskNextStepCards: React.FC<TaskNextStepCardsProps> = ({
  signals,
  items,
  onAction,
  availableActions,
  busyActionId = null,
  disabled = false,
  className,
}) => {
  const { t } = useTranslation();
  if (!onAction) return null;

  const source = items ?? (signals ? deriveTaskNextSteps(signals) : []);
  const allowed = availableActions ? new Set<string>(availableActions) : null;
  const seen = new Set<string>();
  const cards = source
    .filter((item) => item && isKnownKind(item.kind))
    .filter((item) => (allowed ? allowed.has(item.kind) : true))
    .filter((item) => {
      if (seen.has(item.kind)) return false;
      seen.add(item.kind);
      return true;
    })
    .slice(0, MAX_TASK_NEXT_STEP_CARDS);

  if (cards.length === 0) return null;

  const locked = disabled || Boolean(busyActionId);

  return (
    <section
      className={`${styles.root} min-w-0 flex flex-col gap-8px ${className ?? ''}`}
      aria-label={t('conversation.nextSteps.title')}
      data-testid='task-next-steps'
      data-count={cards.length}
    >
      <header className='flex flex-wrap items-center gap-6px min-w-0 px-2px'>
        <h3 className='m-0 text-13px font-medium text-t-primary'>{t('conversation.nextSteps.title')}</h3>
        <span className='text-12px text-t-tertiary' data-testid='task-next-steps-count'>
          {cards.length}
        </span>
      </header>
      <ul className={styles.grid} data-testid='task-next-steps-grid'>
        {cards.map((item) => {
          const copy = CARD_COPY[item.kind];
          const high = item.priority === 'high';
          const failedVerification = item.kind === 'run_verification' && high;
          const busy = Boolean(busyActionId) && (busyActionId === item.id || busyActionId === item.kind);
          const n = typeof item.count === 'number' && item.count > 0 ? item.count : 0;
          const descriptionKey = failedVerification ? FAILED_VERIFICATION_DESCRIPTION : copy.description;
          const title = item.label?.trim() || t(copy.title);
          const description = item.description?.trim() || t(descriptionKey, { count: n });
          const actionLabel = t(failedVerification ? RETRY_VERIFICATION_ACTION : copy.action);
          return (
            <li
              key={item.id || item.kind}
              className='min-w-0 rd-6px border border-solid border-[var(--color-border-2)] bg-1 px-10px py-8px flex flex-col gap-6px'
              data-testid={`task-next-step-${item.kind}`}
              data-priority={high ? 'high' : 'normal'}
              data-busy={busy ? 'true' : 'false'}
              aria-busy={busy || undefined}
            >
              <div className='flex items-start gap-8px min-w-0'>
                <span
                  className={`shrink-0 mt-6px w-6px h-6px rd-full ${high ? 'bg-wm-status-needs-you' : 'bg-wm-status-idle'}`}
                  aria-hidden
                  data-testid={`task-next-step-indicator-${item.kind}`}
                />
                <div className='min-w-0 flex-1 flex flex-col gap-2px'>
                  <div className='flex flex-wrap items-center gap-6px min-w-0'>
                    <span
                      className='text-13px font-medium text-t-primary break-words min-w-0'
                      data-testid={`task-next-step-title-${item.kind}`}
                    >
                      {title}
                    </span>
                    {high ? (
                      <span
                        className='inline-flex items-center px-6px rd-4px bg-fill-2 text-11px text-t-secondary whitespace-nowrap'
                        data-testid={`task-next-step-priority-${item.kind}`}
                      >
                        {t('conversation.nextSteps.priorityHigh')}
                      </span>
                    ) : null}
                  </div>
                  <span
                    className='text-12px text-t-secondary break-words'
                    data-testid={`task-next-step-description-${item.kind}`}
                  >
                    {description}
                  </span>
                </div>
              </div>
              <div className='flex justify-end min-w-0'>
                <Button
                  size='small'
                  type={high ? 'outline' : 'secondary'}
                  className='max-w-full'
                  disabled={locked}
                  loading={busy}
                  onClick={() => {
                    if (locked) return;
                    onAction(item);
                  }}
                  data-testid={`task-next-step-action-${item.kind}`}
                >
                  {actionLabel}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
};

export default TaskNextStepCards;
