/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Input, Tag } from '@arco-design/web-react';
import {
  DEFAULT_ORCHESTRATION_MAX_REPLANS,
  getWaitingGateSteps,
  groupRunStepsByWave,
  isOrchestrationRunTerminal,
  summarizeRunProgress,
  type OrchestrationRunState,
  type OrchestrationRunStatus,
  type OrchestrationRunStepView,
  type OrchestrationStepStatus,
} from './orchestrationRun.types';

export type OrchestrationRunViewProps = {
  state: OrchestrationRunState;
  /** Approve the decision gate of a waiting step, with an optional note. The approve button is hidden when omitted. */
  onApproveGate?: (stepId: string, note?: string) => void;
  /** Reject the decision gate of a waiting step, with an optional reason. The reject button is hidden when omitted. */
  onRejectGate?: (stepId: string, reason?: string) => void;
  /** Cancel the whole run. The button is shown only while the run is active and this callback is provided. */
  onCancelRun?: () => void;
  /** Step whose gate decision is in flight: shows a spinner on that step's action and disables all actions. */
  busyStepId?: string | null;
  /** A run-level action (e.g. cancel) is in flight: shows a spinner on cancel and disables all actions. */
  submitting?: boolean;
  className?: string;
};

const RUN_STATUS_KEY: Record<OrchestrationRunStatus, string> = {
  awaiting_plan_approval: 'conversation.orchestrationRun.status.awaiting_plan_approval',
  running: 'conversation.orchestrationRun.status.running',
  waiting_decision_gate: 'conversation.orchestrationRun.status.waiting_decision_gate',
  completed: 'conversation.orchestrationRun.status.completed',
  failed: 'conversation.orchestrationRun.status.failed',
  canceled: 'conversation.orchestrationRun.status.canceled',
};

const STEP_STATUS_KEY: Record<OrchestrationStepStatus, string> = {
  pending: 'conversation.orchestrationRun.stepStatus.pending',
  waiting_decision_gate: 'conversation.orchestrationRun.stepStatus.waiting_decision_gate',
  running: 'conversation.orchestrationRun.stepStatus.running',
  succeeded: 'conversation.orchestrationRun.stepStatus.succeeded',
  failed: 'conversation.orchestrationRun.stepStatus.failed',
  skipped: 'conversation.orchestrationRun.stepStatus.skipped',
  canceled: 'conversation.orchestrationRun.stepStatus.canceled',
};

const STATUS_DOT: Record<OrchestrationRunStatus | OrchestrationStepStatus, string> = {
  awaiting_plan_approval: 'bg-wm-status-needs-you',
  waiting_decision_gate: 'bg-wm-status-needs-you',
  running: 'bg-wm-status-working',
  pending: 'bg-wm-status-idle',
  completed: 'bg-wm-status-done',
  succeeded: 'bg-wm-status-done',
  failed: 'bg-wm-status-failed',
  skipped: 'bg-wm-status-idle',
  canceled: 'bg-wm-status-idle',
};

const PILL_CLASS =
  'inline-flex items-center gap-6px max-w-full px-8px min-h-20px rd-10px bg-fill-2 text-12px text-t-secondary';

const StatusPill: React.FC<{
  status: OrchestrationRunStatus | OrchestrationStepStatus;
  label: string;
  testId: string;
}> = ({ status, label, testId }) => (
  <span className={PILL_CLASS} data-testid={testId} data-status={status}>
    <span className={`shrink-0 w-6px h-6px rd-full ${STATUS_DOT[status] ?? 'bg-wm-status-idle'}`} aria-hidden />
    <span className='min-w-0 break-words'>{label}</span>
  </span>
);

type GatePanelProps = {
  view: OrchestrationRunStepView;
  state: OrchestrationRunState;
  locked: boolean;
  busy: boolean;
  onApproveGate?: (stepId: string, note?: string) => void;
  onRejectGate?: (stepId: string, reason?: string) => void;
};

const GatePanel: React.FC<GatePanelProps> = ({ view, state, locked, busy, onApproveGate, onRejectGate }) => {
  const { t } = useTranslation();
  const noteId = useId();
  const [note, setNote] = useState('');
  const [pending, setPending] = useState<'approve' | 'reject' | null>(null);
  const { step } = view;
  const trimmed = note.trim();
  const reason = step.decision_gate_reason?.trim();
  const gates = (state.plan.gates ?? []).filter(
    (gate) => gate && gate.after_step === step.id && typeof gate.question === 'string' && gate.question.trim()
  );

  const decide = (action: 'approve' | 'reject') => {
    if (locked) return;
    setPending(action);
    const value = trimmed ? trimmed : undefined;
    if (action === 'approve') onApproveGate?.(step.id, value);
    else onRejectGate?.(step.id, value);
  };

  return (
    <div
      className='min-w-0 rd-6px border border-solid border-[var(--color-border-2)] bg-fill-1 px-10px py-8px flex flex-col gap-8px'
      role='group'
      aria-label={t('conversation.orchestrationRun.gateTitle')}
      data-testid={`orchestration-run-gate-${step.id}`}
    >
      <div className='flex flex-wrap items-center gap-6px min-w-0'>
        <span className='shrink-0 w-6px h-6px rd-full bg-wm-status-needs-you' aria-hidden />
        <span className='text-12px font-medium text-t-primary'>{t('conversation.orchestrationRun.gateTitle')}</span>
        <span className='text-12px text-t-tertiary font-mono break-all'>{step.id}</span>
        <span
          className='text-13px font-medium text-t-primary break-words min-w-0'
          data-testid={`orchestration-run-gate-step-${step.id}`}
        >
          {step.title || step.id}
        </span>
      </div>
      {reason || gates.length > 0 ? (
        <div
          className='text-12px text-t-secondary flex flex-col gap-2px min-w-0'
          data-testid={`orchestration-run-gate-reason-${step.id}`}
        >
          {reason ? <span className='break-words whitespace-pre-wrap'>{reason}</span> : null}
          {gates.map((gate, index) => (
            <span key={`${index}-${gate.question}`} className='break-words'>
              {gate.question}
              {gate.options?.length ? (
                <span className='block text-t-tertiary'>
                  {t('conversation.orchestrationRun.gateOptions', { options: gate.options.join(' / ') })}
                </span>
              ) : null}
            </span>
          ))}
        </div>
      ) : null}
      {onApproveGate || onRejectGate ? (
        <>
          <div className='flex flex-col gap-4px min-w-0'>
            <label htmlFor={noteId} className='text-12px text-t-tertiary'>
              {t('conversation.orchestrationRun.noteLabel')}
            </label>
            <Input.TextArea
              id={noteId}
              value={note}
              onChange={setNote}
              disabled={locked}
              autoSize={{ minRows: 1, maxRows: 4 }}
              placeholder={t('conversation.orchestrationRun.notePlaceholder')}
              data-testid={`orchestration-run-gate-note-${step.id}`}
            />
          </div>
          <div className='flex flex-wrap items-center justify-end gap-8px'>
            {onRejectGate ? (
              <Button
                size='small'
                status='danger'
                className='max-[480px]:w-full'
                disabled={locked}
                loading={busy && pending === 'reject'}
                onClick={() => decide('reject')}
                data-testid={`orchestration-run-gate-reject-${step.id}`}
              >
                {t('conversation.orchestrationRun.rejectStep')}
              </Button>
            ) : null}
            {onApproveGate ? (
              <Button
                size='small'
                type='primary'
                className='max-[480px]:w-full'
                disabled={locked}
                loading={busy && pending === 'approve'}
                onClick={() => decide('approve')}
                data-testid={`orchestration-run-gate-approve-${step.id}`}
              >
                {t('conversation.orchestrationRun.approveContinue')}
              </Button>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
};

const StepCard: React.FC<{ view: OrchestrationRunStepView; busy: boolean }> = ({ view, busy }) => {
  const { t } = useTranslation();
  const { step, runtime } = view;
  const attempt = runtime.attempt ?? 0;
  const output = runtime.output_summary?.trim();
  const error = runtime.error?.trim();
  const note = runtime.gate_decision_note?.trim();
  // Core stores a gate rejection reason in both `error` and `gate_decision_note`; show it once.
  const showError = Boolean(error) && !(runtime.status !== 'failed' && error === note);
  return (
    <li
      className='min-w-0 rd-6px border border-solid border-[var(--color-border-2)] bg-1 px-10px py-8px flex flex-col gap-6px'
      data-testid={`orchestration-run-step-${step.id}`}
      data-status={runtime.status}
      data-busy={busy ? 'true' : 'false'}
      aria-busy={busy || undefined}
    >
      <div className='flex flex-wrap items-center gap-6px min-w-0'>
        <span className='text-12px text-t-tertiary font-mono break-all'>{step.id}</span>
        <span className='text-13px font-medium text-t-primary break-words min-w-0'>{step.title || step.id}</span>
        <span className='flex-1' />
        {attempt > 1 ? (
          <span
            className='inline-flex items-center px-6px rd-4px bg-fill-2 text-12px text-t-secondary whitespace-nowrap'
            data-testid={`orchestration-run-step-attempt-${step.id}`}
          >
            {t('conversation.orchestrationRun.attempt', { count: attempt })}
          </span>
        ) : null}
        {step.requires_decision_gate ? (
          <Tag size='small' color='gray' data-testid={`orchestration-run-step-gated-${step.id}`}>
            {t('conversation.orchestrationRun.decisionGate')}
          </Tag>
        ) : null}
        <StatusPill
          status={runtime.status}
          label={t(STEP_STATUS_KEY[runtime.status] ?? STEP_STATUS_KEY.pending)}
          testId={`orchestration-run-step-status-${step.id}`}
        />
      </div>
      {output ? (
        <div className='text-12px text-t-secondary min-w-0' data-testid={`orchestration-run-step-output-${step.id}`}>
          <span className='text-t-tertiary'>{t('conversation.orchestrationRun.outputSummary')}</span>{' '}
          <span className='whitespace-pre-wrap break-words'>{output}</span>
        </div>
      ) : null}
      {showError ? (
        <div
          className='flex items-start gap-8px px-8px py-6px rd-4px bg-fill-1 border border-solid border-[var(--color-border-2)] text-12px'
          role='alert'
          data-testid={`orchestration-run-step-error-${step.id}`}
        >
          <span className='shrink-0 mt-5px w-6px h-6px rd-full bg-wm-status-failed' aria-hidden />
          <span className='min-w-0 flex-1 break-words whitespace-pre-wrap'>
            <span className='font-medium text-t-primary'>{t('conversation.orchestrationRun.errorLabel')}</span>{' '}
            <span className='text-t-secondary'>{error}</span>
          </span>
        </div>
      ) : null}
      {note ? (
        <div className='text-12px text-t-secondary min-w-0' data-testid={`orchestration-run-step-note-${step.id}`}>
          <span className='text-t-tertiary'>{t('conversation.orchestrationRun.decisionNote')}</span>{' '}
          <span className='whitespace-pre-wrap break-words'>{note}</span>
        </div>
      ) : null}
    </li>
  );
};

/**
 * Batch 2 PR-6A: run view for a wave-scheduled orchestration run (AionCore #347
 * `OrchestrationRunState`). Shows the overall status, goal, progress and replan
 * indicator, inline decision-gate actions for steps waiting on the user, and the
 * steps grouped by execution wave with their runtime status, output and errors.
 * Standalone: the host decides where it is mounted and what each action does.
 */
const OrchestrationRunView: React.FC<OrchestrationRunViewProps> = ({
  state,
  onApproveGate,
  onRejectGate,
  onCancelRun,
  busyStepId = null,
  submitting = false,
  className,
}) => {
  const { t } = useTranslation();
  const status: OrchestrationRunStatus = state.status;
  const terminal = isOrchestrationRunTerminal(status);
  const locked = submitting || Boolean(busyStepId);
  const progress = summarizeRunProgress(state);
  const waves = groupRunStepsByWave(state);
  const waiting = terminal ? [] : getWaitingGateSteps(state);
  const replanCount = state.replan_count ?? 0;
  const maxReplans = state.max_replans ?? DEFAULT_ORCHESTRATION_MAX_REPLANS;
  const replanReason = state.last_replan_reason?.trim();
  const showCancel = Boolean(onCancelRun) && !terminal;
  const maxParallel = state.plan.max_parallel;

  const breakdown: { key: string; count: number; label: string }[] = [
    { key: 'running', count: progress.running, label: 'conversation.orchestrationRun.countRunning' },
    { key: 'waiting', count: progress.waitingGate, label: 'conversation.orchestrationRun.countWaiting' },
    { key: 'failed', count: progress.failed, label: 'conversation.orchestrationRun.countFailed' },
    { key: 'skipped', count: progress.skipped, label: 'conversation.orchestrationRun.countSkipped' },
    { key: 'canceled', count: progress.canceled, label: 'conversation.orchestrationRun.countCanceled' },
  ].filter((item) => item.count > 0);

  return (
    <section
      className={`min-w-0 rd-8px border border-solid border-[var(--color-border-2)] bg-1 flex flex-col ${className ?? ''}`}
      data-testid='orchestration-run-view'
      data-status={status}
      aria-label={t('conversation.orchestrationRun.title')}
    >
      <header className='px-12px pt-12px pb-10px flex flex-col gap-6px border-b border-b-solid border-[var(--color-border-2)]'>
        <div className='flex flex-wrap items-start gap-8px min-w-0'>
          <div className='flex flex-wrap items-center gap-6px min-w-0 flex-1'>
            <Tag size='small' color='gray' data-testid='orchestration-run-badge'>
              {t('conversation.orchestrationRun.title')}
            </Tag>
            <StatusPill
              status={status}
              label={t(RUN_STATUS_KEY[status] ?? RUN_STATUS_KEY.running)}
              testId='orchestration-run-status'
            />
            {replanCount > 0 ? (
              <span className={PILL_CLASS} data-testid='orchestration-run-replan' title={replanReason || undefined}>
                <span className='min-w-0 break-words'>
                  {t('conversation.orchestrationRun.replan', { count: replanCount, max: maxReplans })}
                </span>
              </span>
            ) : null}
          </div>
          {showCancel ? (
            <Button
              size='small'
              className='max-[480px]:w-full shrink-0'
              disabled={locked}
              loading={submitting}
              onClick={() => {
                if (!locked) onCancelRun?.();
              }}
              data-testid='orchestration-run-cancel'
            >
              {t('conversation.orchestrationRun.cancelRun')}
            </Button>
          ) : null}
        </div>
        <div className='text-14px font-medium text-t-primary break-words' data-testid='orchestration-run-goal'>
          {state.plan.goal}
        </div>
        {replanCount > 0 && replanReason ? (
          <div
            className='text-12px text-t-secondary break-words whitespace-pre-wrap'
            data-testid='orchestration-run-replan-reason'
          >
            {t('conversation.orchestrationRun.replanReason', { reason: replanReason })}
          </div>
        ) : null}
        {status === 'awaiting_plan_approval' ? (
          <div className='text-12px text-t-tertiary break-words' data-testid='orchestration-run-awaiting-plan'>
            {t('conversation.orchestrationRun.awaitingPlanHint')}
          </div>
        ) : null}
        <div
          className='flex flex-wrap items-center gap-x-8px gap-y-4px text-12px'
          data-testid='orchestration-run-progress'
        >
          <span className='text-t-primary font-medium' data-testid='orchestration-run-progress-completed'>
            {t('conversation.orchestrationRun.progress', { done: progress.succeeded, total: progress.total })}
          </span>
          {breakdown.map((item) => (
            <span key={item.key} className='text-t-tertiary' data-testid={`orchestration-run-progress-${item.key}`}>
              {t(item.label, { count: item.count })}
            </span>
          ))}
        </div>
      </header>

      <div className='px-12px py-10px flex flex-col gap-10px min-w-0'>
        {waiting.length > 0 ? (
          <div className='flex flex-col gap-8px min-w-0' data-testid='orchestration-run-gates'>
            {waiting.map((view) => (
              <GatePanel
                key={view.step.id}
                view={view}
                state={state}
                locked={locked}
                busy={busyStepId === view.step.id}
                onApproveGate={onApproveGate}
                onRejectGate={onRejectGate}
              />
            ))}
          </div>
        ) : null}

        {waves.length === 0 ? (
          <div className='text-12px text-t-secondary' data-testid='orchestration-run-empty'>
            {t('conversation.orchestrationRun.noSteps')}
          </div>
        ) : (
          <ol className='m-0 p-0 list-none flex flex-col gap-10px min-w-0' data-testid='orchestration-run-waves'>
            {waves.map((wave, index) => (
              <li
                key={`${wave.wave_index}-${index}`}
                className='min-w-0 flex flex-col gap-6px'
                data-testid={`orchestration-run-wave-${wave.wave_index}`}
              >
                <div className='flex flex-wrap items-center gap-6px'>
                  <span className='inline-flex items-center justify-center shrink-0 w-18px h-18px rd-full bg-fill-2 text-11px text-t-secondary'>
                    {index + 1}
                  </span>
                  <span className='text-12px font-medium text-t-primary'>
                    {t('conversation.orchestrationRun.waveLabel', { index: index + 1 })}
                  </span>
                  {wave.steps.length > 1 && typeof maxParallel === 'number' ? (
                    <span
                      className='text-12px text-t-tertiary'
                      data-testid={`orchestration-run-wave-parallel-${wave.wave_index}`}
                    >
                      {t('conversation.orchestrationRun.parallelSteps', {
                        count: Math.min(wave.steps.length, Math.max(1, maxParallel)),
                      })}
                    </span>
                  ) : null}
                </div>
                <ul className='m-0 p-0 list-none flex flex-col gap-6px min-w-0 ms-6px ps-12px border-l border-l-solid border-[var(--color-border-2)]'>
                  {wave.steps.map((view) => (
                    <StepCard key={view.step.id} view={view} busy={busyStepId === view.step.id} />
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
};

export default OrchestrationRunView;
