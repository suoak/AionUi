/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Batch 3 PR-8: normalise the persisted `results` summary Core (#342) attaches to
 * `GET /api/task-sessions/{id}`. Older cores omit the field and malformed parts are
 * dropped, so the panel only ever shows real persisted data and never throws.
 */

import type {
  TaskChangedFileSummary,
  TaskDeliverableSummary,
  TaskDraftSummary,
  TaskResultsSummary,
  TaskVerificationStatus,
  TaskVerificationSummary,
} from '@/common/types/agent/taskSession';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const str = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value : undefined;

const num = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

const VERIFICATION_STATUSES: readonly TaskVerificationStatus[] = ['pending', 'partial', 'passed', 'failed'];

const parseChangedFile = (value: unknown): TaskChangedFileSummary | null => {
  if (!isRecord(value)) return null;
  const path = str(value.path);
  if (!path) return null;
  const out: TaskChangedFileSummary = { path };
  const changeType = str(value.change_type);
  if (changeType) out.change_type = changeType;
  const added = num(value.added_lines);
  if (added !== undefined) out.added_lines = added;
  const deleted = num(value.deleted_lines);
  if (deleted !== undefined) out.deleted_lines = deleted;
  const runId = str(value.run_id);
  if (runId) out.run_id = runId;
  const diffId = str(value.diff_evidence_id);
  if (diffId) out.diff_evidence_id = diffId;
  return out;
};

const parseDeliverable = (value: unknown): TaskDeliverableSummary | null => {
  if (!isRecord(value)) return null;
  const id = str(value.id);
  const kind = str(value.kind);
  if (!id || !kind) return null;
  const out: TaskDeliverableSummary = {
    id,
    kind,
    title: str(value.title) ?? kind,
    updated_at: num(value.updated_at) ?? 0,
  };
  const reference = str(value.reference);
  if (reference) out.reference = reference;
  const status = str(value.status);
  if (status) out.status = status;
  const runId = str(value.run_id);
  if (runId) out.run_id = runId;
  const size = num(value.size_bytes);
  if (size !== undefined) out.size_bytes = size;
  return out;
};

const parseDraft = (value: unknown): TaskDraftSummary | null => {
  if (!isRecord(value)) return null;
  const id = str(value.id);
  const kind = str(value.kind);
  if (!id || !kind) return null;
  const out: TaskDraftSummary = { id, kind, title: str(value.title) ?? kind };
  const preview = str(value.preview);
  if (preview) out.preview = preview;
  const posted = str(value.posted_url);
  if (posted) out.posted_url = posted;
  const updated = num(value.updated_at);
  if (updated !== undefined) out.updated_at = updated;
  return out;
};

const parseVerification = (value: unknown): TaskVerificationSummary | undefined => {
  if (!isRecord(value)) return undefined;
  const status = VERIFICATION_STATUSES.find((candidate) => candidate === value.status);
  const total = num(value.total);
  if (!status || total === undefined) return undefined;
  const out: TaskVerificationSummary = {
    status,
    passed: num(value.passed) ?? 0,
    failed: num(value.failed) ?? 0,
    pending: num(value.pending) ?? 0,
    needs_verification: num(value.needs_verification) ?? 0,
    total,
  };
  const last = num(value.last_verified_at);
  if (last !== undefined) out.last_verified_at = last;
  return out;
};

const parseList = <T>(value: unknown, parse: (item: unknown) => T | null): T[] =>
  Array.isArray(value) ? value.map(parse).filter((item): item is T => item !== null) : [];

/**
 * The persisted results of a task session response, or `null` when Core did not
 * send `results` (older Core, non-detail path) or nothing was persisted.
 */
export const parseTaskResults = (session: unknown): TaskResultsSummary | null => {
  if (!isRecord(session) || !isRecord(session.results)) return null;
  const raw = session.results;
  const results: TaskResultsSummary = {
    changed_files: parseList(raw.changed_files, parseChangedFile),
    deliverables: parseList(raw.deliverables, parseDeliverable),
    drafts: parseList(raw.drafts, parseDraft),
  };
  const verification = parseVerification(raw.verification);
  if (verification) results.verification = verification;
  if (isRecord(raw.delivery) && Object.keys(raw.delivery).length > 0) results.delivery = raw.delivery;
  return hasTaskResults(results) ? results : null;
};

export const hasTaskResults = (results: TaskResultsSummary | null | undefined): boolean =>
  Boolean(
    results &&
    (results.changed_files.length > 0 ||
      results.deliverables.length > 0 ||
      results.drafts.length > 0 ||
      results.verification ||
      results.delivery)
  );

/** Total number of persisted result entries, for the section header count. */
export const taskResultsCount = (results: TaskResultsSummary): number =>
  results.changed_files.length +
  results.deliverables.length +
  results.drafts.length +
  (results.verification ? 1 : 0) +
  (results.delivery ? 1 : 0);

export const isHttpUrl = (value: string | undefined): value is string =>
  typeof value === 'string' && /^https?:\/\//i.test(value.trim());

/** Human size for a persisted deliverable; `null` when Core recorded none. */
export const formatBytes = (bytes: number | undefined): string | null => {
  if (bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};
