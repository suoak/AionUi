/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Batch 4 PR-11: next-step suggestions for a task, derived deterministically from
 * real persisted task state. Nothing is suggested unless a signal says it applies,
 * so the UI never shows invented or placeholder cards.
 */

export const TASK_NEXT_STEP_KINDS = [
  'review_decision_gate',
  'replan_after_failure',
  'run_verification',
  'inspect_changed_files',
  'create_worktree',
  'prepare_reply_draft',
  'review_delivery',
] as const;

export type TaskNextStepKind = (typeof TASK_NEXT_STEP_KINDS)[number];

export type TaskNextStepPriority = 'high' | 'normal';

export type TaskNextStepVerificationStatus = 'none' | 'passed' | 'failed';

/** At most this many cards are shown, so the section stays crisp. */
export const MAX_TASK_NEXT_STEP_CARDS = 4;

export type TaskNextStepCardItem = {
  /** Stable id (`next-step:<kind>`), usable as `busyActionId`. */
  id: string;
  kind: TaskNextStepKind;
  priority: TaskNextStepPriority;
  /** Static i18n key of the title (never built by concatenation at render time). */
  titleKey?: string;
  /** Optional caller-provided title; shown verbatim instead of the translated title. */
  label?: string;
  /** Optional caller-provided context line; shown verbatim instead of the translated subtitle. */
  description?: string;
  /** Count behind the suggestion (waiting gates, changed files), for the subtitle. */
  count?: number;
  /** Optional id of the thing the action targets (e.g. a step or worktree id). */
  targetId?: string;
};

/** Honest inputs read from persisted task state; unknown facts stay false / undefined. */
export type TaskNextStepSignals = {
  /** Run status of the task session (`completed`, `failed`, ...). */
  status: string;
  waitingDecisionGateCount: number;
  hasWorktree: boolean;
  canCreateWorktree: boolean;
  changedFileCount: number;
  verificationStatus?: TaskNextStepVerificationStatus;
  hasReplyDraft: boolean;
  deliveryReady: boolean;
  hasFailedStep: boolean;
  canReplan: boolean;
};

export const taskNextStepId = (kind: TaskNextStepKind): string => `next-step:${kind}`;

const count = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;

type Candidate = { kind: TaskNextStepKind; priority: TaskNextStepPriority; count?: number };

/**
 * Suggestions in fixed priority order, capped at {@link MAX_TASK_NEXT_STEP_CARDS}:
 * 1. decision gates waiting for the user (high)
 * 2. replan after a failed step, when replanning is still allowed (high)
 * 3. run verification: high when it failed, normal when files changed and it never ran
 * 4. inspect changed files
 * 5. create a worktree, when none exists and the task may create one
 * 6. prepare a reply draft, when none exists and the task is delivered or completed
 * 7. review the delivery
 */
export const deriveTaskNextSteps = (signals: TaskNextStepSignals): TaskNextStepCardItem[] => {
  if (!signals) return [];
  const candidates: Candidate[] = [];
  const gates = count(signals.waitingDecisionGateCount);
  const changed = count(signals.changedFileCount);
  const status = typeof signals.status === 'string' ? signals.status : '';

  if (gates > 0) candidates.push({ kind: 'review_decision_gate', priority: 'high', count: gates });
  if (signals.hasFailedStep === true && signals.canReplan === true) {
    candidates.push({ kind: 'replan_after_failure', priority: 'high' });
  }
  if (signals.verificationStatus === 'failed') {
    candidates.push({ kind: 'run_verification', priority: 'high' });
  } else if (changed > 0 && signals.verificationStatus === 'none') {
    candidates.push({ kind: 'run_verification', priority: 'normal' });
  }
  if (changed > 0) candidates.push({ kind: 'inspect_changed_files', priority: 'normal', count: changed });
  if (signals.hasWorktree !== true && signals.canCreateWorktree === true) {
    candidates.push({ kind: 'create_worktree', priority: 'normal' });
  }
  if (signals.hasReplyDraft !== true && (signals.deliveryReady === true || status === 'completed')) {
    candidates.push({ kind: 'prepare_reply_draft', priority: 'normal' });
  }
  if (signals.deliveryReady === true) candidates.push({ kind: 'review_delivery', priority: 'normal' });

  return candidates.slice(0, MAX_TASK_NEXT_STEP_CARDS).map((candidate) => {
    const item: TaskNextStepCardItem = {
      id: taskNextStepId(candidate.kind),
      kind: candidate.kind,
      priority: candidate.priority,
    };
    if (candidate.count !== undefined) item.count = candidate.count;
    return item;
  });
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const str = (value: unknown): string | undefined => (typeof value === 'string' && value !== '' ? value : undefined);

/**
 * Persisted task data a host already has loaded. Every field is optional: a fact
 * that is missing is treated as unknown and never produces a suggestion.
 */
export type TaskNextStepPersistedSource = {
  /** Task session or board item (`status`, `board_status`, `needs_you_reason`, `delivery`, `worktree_mode`, `repo_path`). */
  task?: unknown;
  /** Persisted `results` summary of `GET /api/task-sessions/{id}` (changed files, verification, drafts, delivery). */
  results?: unknown;
  /** Worktrees recorded for the task (`GET` worktree list). `undefined` = not loaded. */
  worktrees?: readonly unknown[] | null;
  /** Copy-only reply drafts of the task. `undefined` = not loaded / unsupported. */
  replyDrafts?: readonly unknown[] | null;
  /** Orchestration run state, when the task runs an orchestration. */
  orchestrationRun?: unknown;
  /** Host capabilities: the host can really perform the action right now. */
  capabilities?: {
    createWorktree?: boolean;
    replan?: boolean;
  };
};

const isLiveWorktree = (value: unknown): boolean => {
  if (!isRecord(value)) return false;
  if (value.removed_at !== undefined && value.removed_at !== null) return false;
  const status = str(value.status);
  return status !== 'removed' && status !== 'failed';
};

const mapVerification = (value: unknown): TaskNextStepVerificationStatus | undefined => {
  if (!isRecord(value)) return undefined;
  const status = str(value.status);
  if (status === 'failed') return 'failed';
  if (status === 'passed') return 'passed';
  if (status === 'pending' || status === 'partial') return 'none';
  return undefined;
};

/**
 * Build signals from persisted task data. Only facts that are actually present
 * are used; capabilities default to unavailable so no card offers an action the
 * host cannot perform.
 */
export const buildTaskNextStepSignals = (source: TaskNextStepPersistedSource): TaskNextStepSignals => {
  const task = isRecord(source.task) ? source.task : {};
  const results = isRecord(source.results) ? source.results : isRecord(task.results) ? task.results : undefined;
  const run = isRecord(source.orchestrationRun) ? source.orchestrationRun : undefined;
  const caps = source.capabilities ?? {};

  const status = str(task.status) ?? '';
  const boardStatus = str(task.board_status);

  let waitingDecisionGateCount = 0;
  let failedSteps = 0;
  if (run && isRecord(run.steps)) {
    for (const step of Object.values(run.steps)) {
      if (!isRecord(step)) continue;
      if (step.status === 'waiting_decision_gate') waitingDecisionGateCount += 1;
      if (step.status === 'failed') failedSteps += 1;
    }
  }
  if (waitingDecisionGateCount === 0 && task.needs_you_reason === 'decision_gate') waitingDecisionGateCount = 1;

  const worktrees = Array.isArray(source.worktrees) ? source.worktrees : undefined;
  const hasWorktree = worktrees ? worktrees.some(isLiveWorktree) : false;
  const worktreeMode = str(task.worktree_mode);
  const terminalTask =
    status === 'cancelled' || boardStatus === 'cancelled' || boardStatus === 'done' || status === 'completed';
  const canCreateWorktree =
    caps.createWorktree === true && worktrees !== undefined && !hasWorktree && worktreeMode !== 'none' && !terminalTask;

  const changedFiles = results && Array.isArray(results.changed_files) ? results.changed_files.length : 0;
  const verificationStatus = results ? mapVerification(results.verification) : undefined;

  const replyDraftsLoaded = Array.isArray(source.replyDrafts);
  const resultDrafts = results && Array.isArray(results.drafts) ? results.drafts : [];
  const hasReplyDraft =
    (replyDraftsLoaded && (source.replyDrafts as readonly unknown[]).length > 0) ||
    resultDrafts.some((draft) => isRecord(draft) && (str(draft.kind) ?? '').includes('reply'));

  const delivery =
    results && isRecord(results.delivery) ? results.delivery : isRecord(task.delivery) ? task.delivery : undefined;
  const hasDelivery = Boolean(delivery && Object.keys(delivery).length > 0);
  const deliveryReady = boardStatus === 'in_review' || hasDelivery;

  const runFailed = run?.status === 'failed';
  const hasFailedStep = failedSteps > 0 || runFailed || status === 'failed';
  let canReplan = false;
  if (caps.replan === true && run && !['completed', 'canceled'].includes(str(run.status) ?? '')) {
    const used = typeof run.replan_count === 'number' ? run.replan_count : 0;
    const max = typeof run.max_replans === 'number' ? run.max_replans : undefined;
    canReplan = max === undefined || used < max;
  }

  const signals: TaskNextStepSignals = {
    status,
    waitingDecisionGateCount,
    hasWorktree,
    canCreateWorktree,
    changedFileCount: changedFiles,
    hasReplyDraft,
    deliveryReady,
    hasFailedStep,
    canReplan,
  };
  if (verificationStatus) signals.verificationStatus = verificationStatus;
  // Offer a reply draft only when the draft list was actually loaded and is empty.
  if (!replyDraftsLoaded && !signals.hasReplyDraft) signals.hasReplyDraft = true;
  return signals;
};
