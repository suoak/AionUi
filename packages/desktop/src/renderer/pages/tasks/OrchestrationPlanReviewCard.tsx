/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Input, Tag } from '@arco-design/web-react';
import {
  countDecisionGates,
  gatesAfterStep,
  groupPlanStepsByWave,
  type OrchestrationPlan,
  type OrchestrationStep,
  type OrchestrationStepKind,
  type OrchestrationStepRisk,
  type OrchestrationWorkspace,
} from './orchestrationPlan.types';

export type OrchestrationPlanReviewCardProps = {
  plan: OrchestrationPlan;
  /** Confirm the plan (and start it once the execution API is available). */
  onApprove: () => void;
  /** Send the plan back with a non-empty revision note. The button is hidden when omitted. */
  onRequestChanges?: (note: string) => void;
  onCancel: () => void;
  /** A decision is in flight: shows a spinner on the pending action and disables all actions. */
  submitting?: boolean;
  /** Disables all actions without a spinner (e.g. read-only or stale plan version). */
  disabled?: boolean;
  className?: string;
};

const RISK_COLOR: Record<OrchestrationStepRisk, string> = {
  low: 'gray',
  medium: 'orange',
  high: 'red',
};

const RISK_KEY: Record<OrchestrationStepRisk, string> = {
  low: 'conversation.orchestrationPlan.risk.low',
  medium: 'conversation.orchestrationPlan.risk.medium',
  high: 'conversation.orchestrationPlan.risk.high',
};

const KIND_KEY: Record<OrchestrationStepKind, string> = {
  work: 'conversation.orchestrationPlan.kind.work',
  research: 'conversation.orchestrationPlan.kind.research',
  implement: 'conversation.orchestrationPlan.kind.implement',
  review: 'conversation.orchestrationPlan.kind.review',
  verify: 'conversation.orchestrationPlan.kind.verify',
  gate: 'conversation.orchestrationPlan.kind.gate',
  synthesize: 'conversation.orchestrationPlan.kind.synthesize',
  deliver: 'conversation.orchestrationPlan.kind.deliver',
};

const WORKSPACE_KEY: Record<OrchestrationWorkspace, string> = {
  read_only: 'conversation.orchestrationPlan.workspace.read_only',
  worktree: 'conversation.orchestrationPlan.workspace.worktree',
  shared: 'conversation.orchestrationPlan.workspace.shared',
};

const PILL_CLASS =
  'inline-flex items-center px-8px h-20px rd-10px bg-fill-2 text-12px text-t-secondary whitespace-nowrap';

const MetaPill: React.FC<{ children: React.ReactNode; testId: string; emphasis?: boolean }> = ({
  children,
  testId,
  emphasis,
}) => (
  <span className={emphasis ? `${PILL_CLASS} text-t-primary font-medium` : PILL_CLASS} data-testid={testId}>
    {children}
  </span>
);

const StepCard: React.FC<{
  step: OrchestrationStep;
  plan: OrchestrationPlan;
  titles: Map<string, string>;
  highRisk: boolean;
}> = ({ step, plan, titles, highRisk }) => {
  const { t } = useTranslation();
  const gates = gatesAfterStep(plan, step.id);
  const gated = step.requires_decision_gate || highRisk || gates.length > 0;
  const risk: OrchestrationStepRisk = highRisk && step.risk_level !== 'high' ? 'high' : step.risk_level;
  return (
    <li
      className='min-w-0 rd-6px border border-solid border-[var(--color-border-2)] bg-1 px-10px py-8px flex flex-col gap-6px'
      data-testid={`orchestration-plan-step-${step.id}`}
      data-risk={risk}
      data-gated={gated ? 'true' : 'false'}
    >
      <div className='flex flex-wrap items-center gap-6px min-w-0'>
        <span className='text-12px text-t-tertiary font-mono break-all'>{step.id}</span>
        <span className='text-13px font-medium text-t-primary break-words min-w-0'>{step.title}</span>
        <span className='flex-1' />
        <Tag size='small' color='gray' data-testid={`orchestration-plan-step-kind-${step.id}`}>
          {t(KIND_KEY[step.estimated_kind] ?? KIND_KEY.work)}
        </Tag>
        {step.role ? (
          <Tag size='small' color='arcoblue' data-testid={`orchestration-plan-step-role-${step.id}`}>
            {step.role}
          </Tag>
        ) : null}
        <Tag size='small' color={RISK_COLOR[risk] ?? 'gray'} data-testid={`orchestration-plan-step-risk-${step.id}`}>
          {t(RISK_KEY[risk] ?? RISK_KEY.low)}
        </Tag>
      </div>
      {step.description ? (
        <div className='text-12px text-t-secondary whitespace-pre-wrap break-words'>{step.description}</div>
      ) : null}
      <div className='flex flex-wrap items-center gap-4px text-12px text-t-tertiary'>
        <span>{t(WORKSPACE_KEY[step.workspace] ?? WORKSPACE_KEY.read_only)}</span>
        {step.depends_on.length > 0 ? (
          <>
            <span aria-hidden>·</span>
            <span>{t('conversation.orchestrationPlan.dependsOn')}</span>
            {step.depends_on.map((dep) => (
              <span
                key={dep}
                className='inline-flex items-center max-w-full px-6px rd-4px bg-fill-2 text-t-secondary break-all'
                title={titles.get(dep) ?? dep}
                data-testid={`orchestration-plan-step-dep-${step.id}-${dep}`}
              >
                {dep}
              </span>
            ))}
          </>
        ) : null}
      </div>
      {step.acceptance.length > 0 ? (
        <div className='text-12px text-t-secondary min-w-0'>
          <span className='text-t-tertiary'>{t('conversation.orchestrationPlan.acceptance')}</span>
          <ul className='m-0 mt-2px ps-16px flex flex-col gap-2px'>
            {step.acceptance.map((item, index) => (
              <li key={`${index}-${item}`} className='break-words'>
                {item}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {gated ? (
        <div
          className='flex items-start gap-8px px-8px py-6px rd-4px bg-fill-1 border border-solid border-[var(--color-border-2)] text-12px'
          role='note'
          data-testid={`orchestration-plan-step-gate-${step.id}`}
        >
          <span className='shrink-0 mt-5px w-6px h-6px rd-full bg-wm-status-needs-you' aria-hidden />
          <span className='min-w-0 flex-1 break-words'>
            <span className='font-medium text-t-primary'>{t('conversation.orchestrationPlan.decisionGate')}</span>
            {step.decision_gate_reason ? (
              <span
                className='block text-t-secondary mt-2px'
                data-testid={`orchestration-plan-step-gate-reason-${step.id}`}
              >
                {step.decision_gate_reason}
              </span>
            ) : null}
            {gates.map((gate, index) => (
              <span key={`${index}-${gate.question}`} className='block text-t-secondary mt-2px'>
                {gate.question}
                {gate.options.length > 0 ? (
                  <span className='block text-t-tertiary'>
                    {t('conversation.orchestrationPlan.gateOptions', { options: gate.options.join(' / ') })}
                  </span>
                ) : null}
              </span>
            ))}
          </span>
        </div>
      ) : null}
    </li>
  );
};

/**
 * Batch 1 PR-3: review card for a validated natural-language orchestration plan
 * (AionCore #346 `OrchestrationPlan`). Shows the goal, summary, plan metadata,
 * risks and the steps grouped by execution wave, with approve / request changes /
 * cancel actions wired to the caller's callbacks. Standalone: the host decides
 * where it is mounted and what each action does.
 */
const OrchestrationPlanReviewCard: React.FC<OrchestrationPlanReviewCardProps> = ({
  plan,
  onApprove,
  onRequestChanges,
  onCancel,
  submitting = false,
  disabled = false,
  className,
}) => {
  const { t } = useTranslation();
  const noteId = useId();
  const [revising, setRevising] = useState(false);
  const [note, setNote] = useState('');
  const [pendingAction, setPendingAction] = useState<'approve' | 'revise' | 'cancel' | null>(null);

  const locked = submitting || disabled;
  const waves = groupPlanStepsByWave(plan);
  const titles = new Map(plan.steps.map((step) => [step.id, step.title]));
  const highRiskIds = new Set(plan.high_risk_step_ids ?? []);
  const gateCount = countDecisionGates(plan);
  const risks = (plan.risks ?? []).filter((risk) => risk.trim());
  const showRisks = risks.length > 0 || highRiskIds.size > 0;
  const trimmedNote = note.trim();

  const run = (action: 'approve' | 'revise' | 'cancel', fn: () => void) => {
    if (locked) return;
    setPendingAction(action);
    fn();
  };

  const submitRevision = () => {
    if (!onRequestChanges || !trimmedNote || locked) return;
    setPendingAction('revise');
    onRequestChanges(trimmedNote);
  };

  return (
    <section
      className={`min-w-0 rd-8px border border-solid border-[var(--color-border-2)] bg-1 flex flex-col ${className ?? ''}`}
      data-testid='orchestration-plan-review'
      aria-label={t('conversation.orchestrationPlan.title')}
    >
      <header className='px-12px pt-12px pb-10px flex flex-col gap-6px border-b border-b-solid border-[var(--color-border-2)]'>
        <div className='flex flex-wrap items-center gap-6px min-w-0'>
          <Tag size='small' color='arcoblue' data-testid='orchestration-plan-badge'>
            {t('conversation.orchestrationPlan.title')}
          </Tag>
          {plan.requires_plan_review ? (
            <span className='text-12px text-t-tertiary'>{t('conversation.orchestrationPlan.awaitingReview')}</span>
          ) : null}
        </div>
        <div className='text-14px font-medium text-t-primary break-words' data-testid='orchestration-plan-goal'>
          {plan.goal}
        </div>
        {plan.summary?.trim() ? (
          <div
            className='text-12px text-t-secondary whitespace-pre-wrap break-words'
            data-testid='orchestration-plan-summary'
          >
            {plan.summary}
          </div>
        ) : null}
        <div className='flex flex-wrap items-center gap-6px' data-testid='orchestration-plan-meta'>
          <MetaPill testId='orchestration-plan-meta-steps'>
            {t('conversation.orchestrationPlan.stepCount', { count: plan.steps.length })}
          </MetaPill>
          <MetaPill testId='orchestration-plan-meta-waves'>
            {t('conversation.orchestrationPlan.waveCount', { count: waves.length })}
          </MetaPill>
          <MetaPill testId='orchestration-plan-meta-parallel'>
            {t('conversation.orchestrationPlan.maxParallel', { count: plan.max_parallel })}
          </MetaPill>
          {gateCount > 0 ? (
            <MetaPill testId='orchestration-plan-meta-gates' emphasis>
              {t('conversation.orchestrationPlan.gateCount', { count: gateCount })}
            </MetaPill>
          ) : null}
        </div>
      </header>

      <div className='px-12px py-10px flex flex-col gap-10px min-w-0'>
        {showRisks ? (
          <div
            className='flex items-start gap-8px px-10px py-8px rd-6px bg-fill-1 border border-solid border-[var(--color-border-2)] text-12px'
            role='note'
            data-testid='orchestration-plan-risks'
          >
            <span className='shrink-0 mt-5px w-6px h-6px rd-full bg-wm-status-needs-you' aria-hidden />
            <div className='min-w-0 flex-1 flex flex-col gap-2px'>
              <span className='font-medium text-t-primary'>{t('conversation.orchestrationPlan.risksTitle')}</span>
              {highRiskIds.size > 0 ? (
                <span className='text-t-secondary break-words'>
                  {t('conversation.orchestrationPlan.highRiskSteps', {
                    steps: plan.steps
                      .filter((step) => highRiskIds.has(step.id))
                      .map((step) => step.title)
                      .concat([...highRiskIds].filter((id) => !titles.has(id)))
                      .join(', '),
                  })}
                </span>
              ) : null}
              {risks.length > 0 ? (
                <ul className='m-0 ps-16px flex flex-col gap-2px text-t-secondary'>
                  {risks.map((risk, index) => (
                    <li key={`${index}-${risk}`} className='break-words'>
                      {risk}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>
        ) : null}

        {waves.length === 0 ? (
          <div className='text-12px text-t-secondary' data-testid='orchestration-plan-empty'>
            {t('conversation.orchestrationPlan.noSteps')}
          </div>
        ) : (
          <ol className='m-0 p-0 list-none flex flex-col gap-10px min-w-0' data-testid='orchestration-plan-waves'>
            {waves.map((wave, index) => (
              <li
                key={`${wave.wave_index}-${index}`}
                className='min-w-0 flex flex-col gap-6px'
                data-testid={`orchestration-plan-wave-${wave.wave_index}`}
              >
                <div className='flex flex-wrap items-center gap-6px'>
                  <span className='inline-flex items-center justify-center shrink-0 w-18px h-18px rd-full bg-fill-2 text-11px text-t-secondary'>
                    {index + 1}
                  </span>
                  <span className='text-12px font-medium text-t-primary'>
                    {t('conversation.orchestrationPlan.waveLabel', { index: index + 1 })}
                  </span>
                  {wave.steps.length > 1 ? (
                    <span
                      className='text-12px text-t-tertiary'
                      data-testid={`orchestration-plan-wave-parallel-${wave.wave_index}`}
                    >
                      {t('conversation.orchestrationPlan.parallelSteps', {
                        count: Math.min(wave.steps.length, Math.max(1, plan.max_parallel)),
                      })}
                    </span>
                  ) : null}
                </div>
                <ul className='m-0 p-0 list-none flex flex-col gap-6px min-w-0 ms-6px ps-12px border-l border-l-solid border-[var(--color-border-2)]'>
                  {wave.steps.map((step) => (
                    <StepCard
                      key={step.id}
                      step={step}
                      plan={plan}
                      titles={titles}
                      highRisk={highRiskIds.has(step.id)}
                    />
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        )}
      </div>

      <footer className='px-12px py-10px border-t border-t-solid border-[var(--color-border-2)] flex flex-col gap-8px'>
        {revising && onRequestChanges ? (
          <div className='flex flex-col gap-6px' data-testid='orchestration-plan-revision'>
            <label htmlFor={noteId} className='text-12px text-t-secondary'>
              {t('conversation.orchestrationPlan.revisionLabel')}
            </label>
            <Input.TextArea
              id={noteId}
              value={note}
              onChange={setNote}
              disabled={locked}
              maxLength={4000}
              autoSize={{ minRows: 2, maxRows: 6 }}
              placeholder={t('conversation.orchestrationPlan.revisionPlaceholder')}
              data-testid='orchestration-plan-revision-note'
            />
            <div className='flex flex-wrap justify-end gap-8px'>
              <Button
                size='small'
                disabled={locked}
                onClick={() => {
                  setRevising(false);
                  setNote('');
                }}
                data-testid='orchestration-plan-revision-dismiss'
              >
                {t('conversation.orchestrationPlan.revisionDismiss')}
              </Button>
              <Button
                size='small'
                type='primary'
                disabled={locked || !trimmedNote}
                loading={submitting && pendingAction === 'revise'}
                onClick={submitRevision}
                data-testid='orchestration-plan-revision-submit'
              >
                {t('conversation.orchestrationPlan.revisionSubmit')}
              </Button>
            </div>
          </div>
        ) : null}
        <div className='flex flex-wrap items-center justify-end gap-8px' data-testid='orchestration-plan-actions'>
          <Button
            className='max-[480px]:w-full'
            disabled={locked}
            loading={submitting && pendingAction === 'cancel'}
            onClick={() => run('cancel', onCancel)}
            data-testid='orchestration-plan-cancel'
          >
            {t('conversation.orchestrationPlan.cancel')}
          </Button>
          {onRequestChanges ? (
            <Button
              className='max-[480px]:w-full'
              disabled={locked}
              onClick={() => setRevising((open) => !open)}
              aria-expanded={revising}
              data-testid='orchestration-plan-request-changes'
            >
              {t('conversation.orchestrationPlan.requestChanges')}
            </Button>
          ) : null}
          <Button
            className='max-[480px]:w-full'
            type='primary'
            disabled={locked}
            loading={submitting && pendingAction === 'approve'}
            onClick={() => run('approve', onApprove)}
            data-testid='orchestration-plan-approve'
          >
            {t('conversation.orchestrationPlan.approve')}
          </Button>
        </div>
      </footer>
    </section>
  );
};

export default OrchestrationPlanReviewCard;
