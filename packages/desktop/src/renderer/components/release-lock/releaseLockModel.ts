/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import type {
  ReleaseLockActionKind,
  ReleaseLockBackendSupport,
  ReleaseLockDecision,
  ReleaseLockEvent,
  ReleaseLockSummary,
} from '@/common/types/releaseLock';
import type { ApprovalRequest } from '@/common/types/remoteApproval';
import type { I18nKey } from '@/renderer/services/i18n/i18n-keys';

export const RELEASE_LOCK_ACTION_I18N: Record<ReleaseLockActionKind, I18nKey> = {
  push: 'conversation.taskBoard.releaseLock.actions.push',
  merge: 'conversation.taskBoard.releaseLock.actions.merge',
  publish: 'conversation.taskBoard.releaseLock.actions.publish',
  outbound_message: 'conversation.taskBoard.releaseLock.actions.outbound_message',
  pr_create: 'conversation.taskBoard.releaseLock.actions.pr_create',
  deploy: 'conversation.taskBoard.releaseLock.actions.deploy',
};

export const RELEASE_LOCK_DECISION_I18N: Record<ReleaseLockDecision, I18nKey> = {
  blocked: 'conversation.taskBoard.releaseLock.decisions.blocked',
  allowed_by_user: 'conversation.taskBoard.releaseLock.decisions.allowed_by_user',
  allowed_by_explicit_request: 'conversation.taskBoard.releaseLock.decisions.allowed_by_explicit_request',
  denied: 'conversation.taskBoard.releaseLock.decisions.denied',
};

export const RELEASE_LOCK_SUPPORT_I18N: Record<ReleaseLockBackendSupport, I18nKey> = {
  supported: 'conversation.taskBoard.releaseLock.capability.supported',
  mode_dependent: 'conversation.taskBoard.releaseLock.capability.mode_dependent',
  unsupported: 'conversation.taskBoard.releaseLock.capability.unsupported',
};

export const RELEASE_LOCK_SUPPORT_HINT_I18N: Record<ReleaseLockBackendSupport, I18nKey> = {
  supported: 'conversation.taskBoard.releaseLock.capability.supportedHint',
  mode_dependent: 'conversation.taskBoard.releaseLock.capability.modeDependentHint',
  unsupported: 'conversation.taskBoard.releaseLock.capability.unsupportedHint',
};

/** Digest echoed back to POST /api/approval-requests/{id}/decision. */
export const releaseDigestOf = (request: ApprovalRequest): string => request.subject_digest || request.digest;

/** Compact digest display suitable for narrow windows. */
export const formatShortDigest = (digest: string): string => (digest.length > 12 ? digest.slice(0, 12) : digest);

/** Join an approval_requests(kind='release') row with its matching ReleaseLockEvent. */
export const matchEventForApproval = (
  request: ApprovalRequest,
  events: readonly ReleaseLockEvent[] | null | undefined
): ReleaseLockEvent | null => {
  if (!events?.length) return null;
  const byId = events.find((ev) => ev.approval_request_id === request.id);
  if (byId) return byId;
  const digest = releaseDigestOf(request);
  return events.find((ev) => ev.command_digest === digest) ?? null;
};

/** Pending release-lock approval requests, newest first. */
export const pendingReleaseRequests = (requests: readonly ApprovalRequest[] | null | undefined): ApprovalRequest[] => {
  if (!requests?.length) return [];
  return requests
    .filter((req) => req.kind === 'release' && req.status === 'pending')
    .toSorted((a, b) => b.requested_at - a.requested_at);
};

export type ReleaseLockCapabilityTone = 'success' | 'warning' | 'unsupported' | 'muted';

export type ReleaseLockCapabilityView = {
  enabled: boolean;
  backend: string;
  support: ReleaseLockBackendSupport;
  statusKey: I18nKey;
  hintKey: I18nKey;
  /** Core's own backend capability note, if non-empty. */
  coreNote: string | null;
  tone: ReleaseLockCapabilityTone;
};

/**
 * Pure capability view for the UI. Returns null when summary is absent
 * (older Core <= v0.6.2) so callers degrade silently.
 */
export const resolveCapabilityView = (
  summary: ReleaseLockSummary | null | undefined
): ReleaseLockCapabilityView | null => {
  if (!summary?.capability) return null;
  const { enabled, capability } = summary;
  const coreNote = capability.note?.trim() ? capability.note.trim() : null;
  if (!enabled) {
    return {
      enabled: false,
      backend: capability.backend,
      support: capability.support,
      statusKey: 'conversation.taskBoard.releaseLock.capability.disabled',
      hintKey: RELEASE_LOCK_SUPPORT_HINT_I18N[capability.support],
      coreNote,
      tone: 'muted',
    };
  }
  const tone: ReleaseLockCapabilityTone =
    capability.support === 'supported'
      ? 'success'
      : capability.support === 'mode_dependent'
        ? 'warning'
        : 'unsupported';
  return {
    enabled: true,
    backend: capability.backend,
    support: capability.support,
    statusKey: RELEASE_LOCK_SUPPORT_I18N[capability.support],
    hintKey: RELEASE_LOCK_SUPPORT_HINT_I18N[capability.support],
    coreNote,
    tone,
  };
};
