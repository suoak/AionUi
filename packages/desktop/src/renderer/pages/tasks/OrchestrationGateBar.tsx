/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { Button, Input } from '@arco-design/web-react';
import { IconLeft, IconRight } from '@arco-design/web-react/icon';
import React, { useEffect, useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { OrchestrationStreamRunState, OrchestrationStreamStepRisk } from './orchestrationEvents.types';
import {
  extractPendingDecisionGates,
  normalizePendingGates,
  type OrchestrationPendingGate,
} from './orchestrationGateBar.types';
import styles from './OrchestrationGateBar.module.css';

export type OrchestrationGateBarProps = {
  /** Gates supplied directly by the host. Takes precedence over {@link state}. */
  gates?: readonly OrchestrationPendingGate[] | null;
  /** Orchestration run snapshot; pending gates are derived with {@link extractPendingDecisionGates}. */
  state?: OrchestrationStreamRunState | null;
  /** Approve the gate of `stepId` and continue, with the trimmed optional note. Hidden when omitted. */
  onApprove?: (stepId: string, note: string) => void;
  /** Reject the gate of `stepId`, with the trimmed optional reason. Hidden when omitted. */
  onReject?: (stepId: string, reason: string) => void;
  /** Step whose decision is in flight: shows a spinner on its action and locks every control. */
  busyStepId?: string | null;
  /** Locks every control (for example while the run is being refreshed). */
  disabled?: boolean;
  className?: string;
};

const RISK_KEY: Record<OrchestrationStreamStepRisk, string> = {
  low: 'conversation.gateBar.risk.low',
  medium: 'conversation.gateBar.risk.medium',
  high: 'conversation.gateBar.risk.high',
};

/**
 * Compact banner listing the decision gates an orchestration run is waiting on.
 * Renders nothing when no gate is pending. Selecting a suggested option only
 * fills the note field; approving or rejecting always requires an explicit click.
 */
const OrchestrationGateBar: React.FC<OrchestrationGateBarProps> = ({
  gates,
  state,
  onApprove,
  onReject,
  busyStepId = null,
  disabled = false,
  className,
}) => {
  const { t } = useTranslation();
  const noteId = useId();
  const pending = useMemo(
    () => (gates ? normalizePendingGates(gates) : extractPendingDecisionGates(state)),
    [gates, state]
  );
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [lastAction, setLastAction] = useState<{ stepId: string; action: 'approve' | 'reject' } | null>(null);

  const ids = pending.map((gate) => gate.stepId).join('\u0000');
  useEffect(() => {
    // Drop drafts of gates that are no longer pending.
    const alive = new Set(ids ? ids.split('\u0000') : []);
    setNotes((prev) => {
      const next: Record<string, string> = {};
      let changed = false;
      for (const [key, value] of Object.entries(prev)) {
        if (alive.has(key)) next[key] = value;
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [ids]);

  if (pending.length === 0) return null;

  const foundIndex = selectedStepId ? pending.findIndex((gate) => gate.stepId === selectedStepId) : -1;
  const index = foundIndex >= 0 ? foundIndex : 0;
  const gate = pending[index];
  const note = notes[gate.stepId] ?? '';
  const locked = disabled || Boolean(busyStepId);
  const busyHere = Boolean(busyStepId) && busyStepId === gate.stepId;
  const showActions = Boolean(onApprove || onReject);

  const setNote = (value: string) => {
    setNotes((prev) => ({ ...prev, [gate.stepId]: value }));
  };

  const move = (delta: number) => {
    const next = (index + delta + pending.length) % pending.length;
    setSelectedStepId(pending[next].stepId);
  };

  const decide = (action: 'approve' | 'reject') => {
    if (locked) return;
    setLastAction({ stepId: gate.stepId, action });
    const value = note.trim();
    if (action === 'approve') onApprove?.(gate.stepId, value);
    else onReject?.(gate.stepId, value);
  };

  return (
    <section
      className={[styles.root, className].filter(Boolean).join(' ')}
      role='region'
      aria-label={t('conversation.gateBar.title')}
      data-testid='orchestration-gate-bar'
      data-step-id={gate.stepId}
      data-pending-count={pending.length}
      aria-busy={locked || undefined}
    >
      <header className={styles.header}>
        <span className={styles.dot} aria-hidden />
        <span className={styles.heading}>{t('conversation.gateBar.title')}</span>
        <span className={styles.count} data-testid='orchestration-gate-bar-count'>
          {t('conversation.gateBar.pendingCount', { count: pending.length })}
        </span>
        {pending.length > 1 ? (
          <div
            className={styles.switcher}
            role='group'
            aria-label={t('conversation.gateBar.switcherLabel')}
            data-testid='orchestration-gate-bar-switcher'
          >
            <Button
              size='mini'
              type='text'
              className={styles.navButton}
              icon={<IconLeft />}
              aria-label={t('conversation.gateBar.previous')}
              onClick={() => move(-1)}
              data-testid='orchestration-gate-bar-prev'
            />
            <span className={styles.position} data-testid='orchestration-gate-bar-position'>
              {t('conversation.gateBar.position', { current: index + 1, total: pending.length })}
            </span>
            <Button
              size='mini'
              type='text'
              className={styles.navButton}
              icon={<IconRight />}
              aria-label={t('conversation.gateBar.next')}
              onClick={() => move(1)}
              data-testid='orchestration-gate-bar-next'
            />
          </div>
        ) : null}
      </header>

      <div className={styles.body}>
        <div className={styles.stepTitle} data-testid='orchestration-gate-bar-step-title'>
          {gate.title}
        </div>
        <div className={styles.meta}>
          <span className={styles.stepId}>{gate.stepId}</span>
          {gate.riskLevel ? (
            <span
              className={[styles.badge, gate.riskLevel === 'high' ? styles.badgeHigh : ''].filter(Boolean).join(' ')}
              data-testid='orchestration-gate-bar-risk'
              data-risk={gate.riskLevel}
            >
              {t(RISK_KEY[gate.riskLevel])}
            </span>
          ) : null}
        </div>
        {gate.reason ? (
          <div className={styles.detail} data-testid='orchestration-gate-bar-reason'>
            <span className={styles.detailLabel}>{t('conversation.gateBar.reasonLabel')}</span>
            <span>{gate.reason}</span>
          </div>
        ) : null}
        {gate.question ? (
          <div className={styles.detail} data-testid='orchestration-gate-bar-question'>
            <span className={styles.detailLabel}>{t('conversation.gateBar.questionLabel')}</span>
            <span>{gate.question}</span>
          </div>
        ) : null}
        {gate.options && gate.options.length > 0 ? (
          <div
            className={styles.options}
            role='group'
            aria-label={t('conversation.gateBar.optionsLabel')}
            data-testid='orchestration-gate-bar-options'
          >
            {gate.options.map((option, optionIndex) => {
              const selected = note.trim() === option;
              return (
                <button
                  key={`${optionIndex}-${option}`}
                  type='button'
                  className={[styles.chip, selected ? styles.chipSelected : ''].filter(Boolean).join(' ')}
                  disabled={locked}
                  aria-pressed={selected}
                  onClick={() => setNote(option)}
                  data-testid={`orchestration-gate-bar-option-${optionIndex}`}
                >
                  {option}
                </button>
              );
            })}
          </div>
        ) : null}
        {showActions ? (
          <div className={styles.field}>
            <label htmlFor={noteId}>{t('conversation.gateBar.noteLabel')}</label>
            <Input.TextArea
              id={noteId}
              value={note}
              onChange={setNote}
              disabled={locked}
              autoSize={{ minRows: 1, maxRows: 4 }}
              placeholder={t('conversation.gateBar.notePlaceholder')}
              data-testid='orchestration-gate-bar-note'
            />
          </div>
        ) : null}
      </div>

      {showActions ? (
        <footer className={styles.footer}>
          {gate.options && gate.options.length > 0 ? (
            <span className={styles.hint}>{t('conversation.gateBar.optionHint')}</span>
          ) : null}
          <div className={styles.actions}>
            {onReject ? (
              <Button
                size='small'
                status='danger'
                className={styles.button}
                disabled={locked}
                loading={busyHere && lastAction?.stepId === gate.stepId && lastAction.action === 'reject'}
                onClick={() => decide('reject')}
                data-testid='orchestration-gate-bar-reject'
              >
                {t('conversation.gateBar.reject')}
              </Button>
            ) : null}
            {onApprove ? (
              <Button
                size='small'
                type='primary'
                className={styles.button}
                disabled={locked}
                loading={busyHere && lastAction?.stepId === gate.stepId && lastAction.action === 'approve'}
                onClick={() => decide('approve')}
                data-testid='orchestration-gate-bar-approve'
              >
                {t('conversation.gateBar.approve')}
              </Button>
            ) : null}
          </div>
        </footer>
      ) : null}
    </section>
  );
};

export default OrchestrationGateBar;
