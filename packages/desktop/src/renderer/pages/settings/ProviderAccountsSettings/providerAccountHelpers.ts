/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import type {
  ProviderAccountAuthState,
  ProviderAccountView,
  ProviderCapabilitiesView,
  ProviderGroupView,
} from '@/common/types/provider/providerAccountApi';

const CANONICAL_PROVIDER_ORDER: readonly string[] = ['openai', 'anthropic', 'xai', 'google_antigravity', 'gemini'];

export function orderProviderGroups(groups: readonly ProviderGroupView[]): ProviderGroupView[] {
  return groups.toSorted((a, b) => {
    const ia = CANONICAL_PROVIDER_ORDER.indexOf(a.provider);
    const ib = CANONICAL_PROVIDER_ORDER.indexOf(b.provider);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.display_name.localeCompare(b.display_name);
  });
}

export interface ProviderVisualMeta {
  monogram: string;
  badgeClassName: string;
}

export function getProviderVisual(provider: string): ProviderVisualMeta {
  switch (provider) {
    case 'openai':
      return { monogram: 'OA', badgeClassName: 'bg-fill-3 text-t-primary border-border-2' };
    case 'anthropic':
      return { monogram: 'CL', badgeClassName: 'bg-fill-3 text-t-primary border-border-2' };
    case 'xai':
      return { monogram: 'GK', badgeClassName: 'bg-fill-3 text-t-primary border-border-2' };
    case 'google_antigravity':
      return { monogram: 'AG', badgeClassName: 'bg-fill-3 text-t-primary border-border-2' };
    case 'gemini':
      return { monogram: 'GM', badgeClassName: 'bg-fill-3 text-t-primary border-border-2' };
    default:
      return {
        monogram: provider.slice(0, 2).toUpperCase() || 'AI',
        badgeClassName: 'bg-fill-3 text-t-secondary border-border-2',
      };
  }
}

export interface AccountAllowedActions {
  canActivate: boolean;
  canLogin: boolean;
  canCancelLogin: boolean;
  canLogout: boolean;
  canTest: boolean;
  canRefresh: boolean;
  canRename: boolean;
  canDelete: boolean;
}

export function getAccountAllowedActions(
  account: ProviderAccountView,
  capabilities: ProviderCapabilitiesView,
  hasActiveLoginSession: boolean
): AccountAllowedActions {
  const supported = new Set(account.supported_actions);
  const isSystem = account.kind === 'cli_system';
  const isAuthenticating = account.auth_state === 'authenticating' || hasActiveLoginSession;

  return {
    canActivate: capabilities.can_switch && supported.has('activate') && !account.is_active,
    canLogin:
      capabilities.can_login &&
      supported.has('login') &&
      !isAuthenticating &&
      account.auth_state !== 'signed_in' &&
      account.auth_state !== 'cli_not_installed',
    canCancelLogin: supported.has('login_cancel') && isAuthenticating,
    canLogout: capabilities.can_logout && supported.has('logout') && account.auth_state === 'signed_in',
    canTest: capabilities.can_test && supported.has('test'),
    canRefresh: supported.has('refresh'),
    canRename: !isSystem && supported.has('rename'),
    canDelete: !isSystem && supported.has('delete'),
  };
}

export function authStateTagColor(authState: ProviderAccountAuthState): string {
  switch (authState) {
    case 'signed_in':
    case 'configured':
      return 'green';
    case 'authenticating':
      return 'gold';
    case 'cli_not_installed':
      return 'orange';
    case 'error':
      return 'red';
    case 'signed_out':
    case 'unknown':
    default:
      return 'gray';
  }
}

export function getDefaultApiKeyBaseUrl(provider: string): string {
  switch (provider) {
    case 'openai':
      return 'https://api.openai.com/v1';
    case 'anthropic':
      return 'https://api.anthropic.com';
    case 'xai':
      return 'https://api.x.ai/v1';
    case 'gemini':
      return 'https://generativelanguage.googleapis.com';
    default:
      return '';
  }
}

export function getDefaultApiKeyPlatform(provider: string): string {
  switch (provider) {
    case 'anthropic':
      return 'anthropic';
    case 'gemini':
      return 'gemini';
    case 'openai':
    case 'xai':
    default:
      return 'openai';
  }
}

export function getDefaultManagedBackend(provider: string): string | undefined {
  switch (provider) {
    case 'openai':
      return 'codex';
    case 'anthropic':
      return 'claude';
    case 'xai':
      return 'grok';
    case 'google_antigravity':
      return 'antigravity';
    default:
      return undefined;
  }
}

export function formatResetTimestamp(raw: number | undefined): string | null {
  if (raw === undefined || raw === null || !Number.isFinite(raw) || raw <= 0) {
    return null;
  }
  const ms = raw < 1_000_000_000_000 ? raw * 1000 : raw;
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return date.toLocaleString(undefined, {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function extractErrorMessage(err: unknown, fallback: string): string {
  if (!err) return fallback;
  if (typeof err === 'string' && err.trim()) return err;
  if (typeof err === 'object') {
    const obj = err as { message?: unknown; body?: unknown };
    if (obj.body && typeof obj.body === 'object') {
      const bodyObj = obj.body as { error?: unknown; message?: unknown; msg?: unknown };
      if (typeof bodyObj.error === 'string' && bodyObj.error.trim()) return bodyObj.error;
      if (bodyObj.error && typeof bodyObj.error === 'object') {
        const inner = bodyObj.error as { message?: unknown };
        if (typeof inner.message === 'string' && inner.message.trim()) return inner.message;
      }
      if (typeof bodyObj.message === 'string' && bodyObj.message.trim()) return bodyObj.message;
      if (typeof bodyObj.msg === 'string' && bodyObj.msg.trim()) return bodyObj.msg;
    }
    if (typeof obj.body === 'string' && obj.body.trim()) return obj.body;
    if (typeof obj.message === 'string' && obj.message.trim()) return obj.message;
  }
  return fallback;
}
