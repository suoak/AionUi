/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ActivateProviderAccountResponse, ProviderGroupView } from '@/common/types/provider/providerAccountApi';

/**
 * Whether the opt-in quota auto-failover toggle should be shown for a provider group.
 *
 * Mirrors Core #337, which rejects policy updates for single-account providers
 * (`can_switch === false` or `multi_account_mode === 'single_machine'`, e.g. Antigravity)
 * and always reports `auto_switch_on_quota_exhausted: false` for them. Older Core builds
 * omit the field entirely, so the toggle stays hidden there.
 */
export function supportsQuotaAutoFailover(group: ProviderGroupView): boolean {
  return (
    group.capabilities.can_switch &&
    group.capabilities.multi_account_mode !== 'single_machine' &&
    typeof group.auto_switch_on_quota_exhausted === 'boolean'
  );
}

/**
 * Number of running sessions that must be restarted after an activate call.
 *
 * Prefers Core #337's `restart_required_session_count`; falls back to the length of
 * `restart_required_session_ids`. Older Core builds omit both, which means 0.
 */
export function restartRequiredSessionCount(result: ActivateProviderAccountResponse | null | undefined): number {
  if (!result || typeof result !== 'object') return 0;
  const count = result.restart_required_session_count;
  if (typeof count === 'number' && Number.isFinite(count)) return Math.max(0, Math.floor(count));
  const ids = result.restart_required_session_ids;
  return Array.isArray(ids) ? ids.length : 0;
}

/** True when an HTTP error means the Core build predates the policy endpoint. */
export function isPolicyUnsupportedError(error: unknown): boolean {
  const status = (error as { status?: unknown } | null)?.status;
  return status === 404 || status === 405 || status === 501;
}
