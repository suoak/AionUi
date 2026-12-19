/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Wire-contract types for `/api/provider-accounts/*`.
 *
 * Security invariant: these DTOs NEVER carry plaintext API keys, OAuth access
 * tokens, or refresh tokens. API keys are returned in masked form only.
 */

import type { CreateProviderRequest } from './providerApi';

export type ProviderAccountKind = 'cli_system' | 'cli_managed' | 'api_key';

export type ProviderAccountAuthState =
  | 'signed_in'
  | 'signed_out'
  | 'authenticating'
  | 'configured'
  | 'cli_not_installed'
  | 'unknown'
  | 'error';

export type ProviderMultiAccountMode = 'isolated_home' | 'single_machine' | 'multiple_keys';

export type ProviderAccountSupportedAction =
  | 'refresh'
  | 'activate'
  | 'test'
  | 'login'
  | 'login_cancel'
  | 'logout'
  | 'rename'
  | 'delete'
  | (string & {});

export interface ProviderQuotaWindow {
  label?: string;
  used_percent: number;
  resets_at?: number;
  window_duration_mins?: number;
}

export interface ProviderQuotaView {
  availability?: string;
  ordinary_usage_allowed?: boolean;
  windows: ProviderQuotaWindow[];
  credits_balance?: string;
  credits_unlimited?: boolean;
  fetched_at?: number;
}

export interface ProviderAccountHealthView {
  status: string;
  latency_ms?: number;
  message?: string;
  model?: string;
  checked_at?: number;
}

export interface ProviderCapabilitiesView {
  can_add_managed: boolean;
  can_add_api_key: boolean;
  can_login: boolean;
  can_logout: boolean;
  can_switch: boolean;
  can_test: boolean;
  multi_account_mode: ProviderMultiAccountMode;
}

export interface ProviderAccountView {
  id: string;
  provider: string;
  kind: ProviderAccountKind;
  backend?: string;
  label: string;
  auth_state: ProviderAccountAuthState;
  auth_method?: string;
  /** Masked email (e.g. a***@example.com) or masked API key (sk-…abcd). Never plaintext. */
  identity_hint?: string;
  /** Masked API key for api_key accounts. Never plaintext. */
  masked_api_key?: string;
  provider_ref_id?: string;
  base_url?: string;
  plan?: string;
  cli_installed?: boolean;
  cli_version?: string;
  models_available: string[];
  quota?: ProviderQuotaView;
  health?: ProviderAccountHealthView;
  is_active: boolean;
  checked_at?: number;
  warnings: string[];
  /** Honest list of actions currently supported for this specific account. */
  supported_actions: ProviderAccountSupportedAction[];
}

export interface ProviderGroupView {
  provider: string;
  display_name: string;
  accounts: ProviderAccountView[];
  capabilities: ProviderCapabilitiesView;
  /**
   * Opt-in policy: when true, confirmed 100% quota exhaustion on the active account
   * fails new sessions over to the next healthy logged-in account (Core #337).
   * Omitted by older Core builds, in which case the UI hides the policy toggle.
   */
  auto_switch_on_quota_exhausted?: boolean;
}

export interface ProviderAccountsListResponse {
  groups: ProviderGroupView[];
  active_selections: Record<string, string>;
  priority_notes: string[];
}

export interface CreateProviderAccountRequest {
  provider: string;
  kind: ProviderAccountKind;
  backend?: string;
  label: string;
  provider_ref_id?: string;
  api_key_config?: CreateProviderRequest;
}

export interface UpdateProviderAccountRequest {
  label: string;
}

/** Request for `PATCH /api/provider-accounts/providers/{provider}/policy`. */
export interface UpdateProviderAccountPolicyRequest {
  auto_switch_on_quota_exhausted: boolean;
}

/** Response for `PATCH /api/provider-accounts/providers/{provider}/policy`. */
export interface ProviderAccountPolicyView {
  provider: string;
  auto_switch_on_quota_exhausted: boolean;
  updated_at?: number;
}

/**
 * Response for `POST /api/provider-accounts/{id}/activate` (Core #337).
 *
 * Core flattens `ProviderAccountView` into the response, so existing clients keep
 * reading account fields directly, while newer clients can inspect the running
 * sessions on that backend that must be restarted to pick up the switched account.
 * Older Core builds omit the restart fields.
 */
export interface ActivateProviderAccountResponse extends ProviderAccountView {
  restart_required_session_ids?: string[];
  restart_required_session_count?: number;
}

export interface DeleteProviderAccountParams {
  id: string;
  /** For api_key accounts: if true, also delete the underlying providers row. */
  delete_provider?: boolean;
}

export interface ProviderAccountLoginResponse {
  account_id: string;
  login_id?: string;
  auth_url?: string;
  device_code?: string;
  status: string;
}

export interface TestProviderAccountRequest {
  model?: string;
}

export interface TestProviderAccountResponse {
  account_id: string;
  ok: boolean;
  status: string;
  latency_ms?: number;
  message: string;
  model?: string;
}
