/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import type {
  ProviderAccountView,
  ProviderAccountsListResponse,
  ProviderGroupView,
} from '@/common/types/provider/providerAccountApi';

/** Quota usage at or above this percentage is highlighted as a warning (amber). */
export const QUOTA_WARNING_PERCENT = 80;
/** Quota usage at or above this percentage is highlighted as danger (red). */
export const QUOTA_DANGER_PERCENT = 95;

export type QuotaLevel = 'normal' | 'warning' | 'danger';

export type PillSummary =
  | { kind: 'quota'; percent: number; level: QuotaLevel; activeCount: number; activeLabel: string | null }
  | { kind: 'account'; activeCount: number; activeLabel: string | null }
  | { kind: 'none' };

export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function quotaLevel(percent: number): QuotaLevel {
  if (percent >= QUOTA_DANGER_PERCENT) return 'danger';
  if (percent >= QUOTA_WARNING_PERCENT) return 'warning';
  return 'normal';
}

/**
 * Highest used percentage across an account's quota windows, or `null` when the
 * provider reports no quota windows. Never fabricates 0% for missing data.
 */
export function accountQuotaPercent(account: ProviderAccountView): number | null {
  const windows = account.quota?.windows;
  if (!windows || windows.length === 0) return null;
  const values = windows.map((w) => w.used_percent).filter((v) => Number.isFinite(v));
  if (values.length === 0) return null;
  return clampPercent(Math.max(...values));
}

export function activeAccounts(groups: readonly ProviderGroupView[]): ProviderAccountView[] {
  return groups.flatMap((group) => group.accounts.filter((account) => account.is_active));
}

/** Compact pill summary: highest quota usage among active accounts, else honest account labels. */
export function summarizeForPill(data: ProviderAccountsListResponse | null): PillSummary {
  if (!data) return { kind: 'none' };
  const active = activeAccounts(data.groups);
  if (active.length === 0) {
    const total = data.groups.reduce((n, g) => n + g.accounts.length, 0);
    return total === 0 ? { kind: 'none' } : { kind: 'account', activeCount: 0, activeLabel: null };
  }
  const activeLabel = active.length === 1 ? active[0].label : null;
  const percents = active.map(accountQuotaPercent).filter((v): v is number => v !== null);
  if (percents.length === 0) return { kind: 'account', activeCount: active.length, activeLabel };
  const percent = Math.max(...percents);
  return { kind: 'quota', percent, level: quotaLevel(percent), activeCount: active.length, activeLabel };
}

/**
 * Whether an activate response reports that running sessions must restart.
 * The current Core returns a plain `ProviderAccountView`; newer builds may add
 * restart metadata, which is read defensively without assuming a shape.
 */
export function readRestartRequirement(result: unknown): { required: boolean; sessionCount: number | null } {
  if (!result || typeof result !== 'object') return { required: false, sessionCount: null };
  const obj = result as Record<string, unknown>;
  // Core #337: flattened account plus restart_required_session_ids / restart_required_session_count.
  const coreCount = obj.restart_required_session_count;
  if (typeof coreCount === 'number' && Number.isFinite(coreCount)) {
    const count = Math.max(0, Math.floor(coreCount));
    return { required: count > 0, sessionCount: count };
  }
  const coreIds = obj.restart_required_session_ids;
  if (Array.isArray(coreIds)) {
    return { required: coreIds.length > 0, sessionCount: coreIds.length };
  }
  const flags = [obj.restart_required, obj.requires_restart, obj.restartRequired];
  const lists = [obj.sessions_requiring_restart, obj.restart_required_sessions, obj.affected_sessions];
  for (const list of lists) {
    if (Array.isArray(list) && list.length > 0) return { required: true, sessionCount: list.length };
    if (typeof list === 'number' && list > 0) return { required: true, sessionCount: list };
  }
  return { required: flags.some((f) => f === true), sessionCount: null };
}
