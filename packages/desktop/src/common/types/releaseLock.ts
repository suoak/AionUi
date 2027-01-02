/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Release lock API types mirroring `aionui-api-types/src/release_lock.rs` (Core #340).
 * Optional on conversation and task-board responses so older Cores (≤ v0.6.2) degrade cleanly.
 */

export type ReleaseLockActionKind = 'push' | 'merge' | 'publish' | 'outbound_message' | 'pr_create' | 'deploy';

export type ReleaseLockDecision = 'blocked' | 'allowed_by_user' | 'allowed_by_explicit_request' | 'denied';

export type ReleaseLockBackendSupport = 'supported' | 'mode_dependent' | 'unsupported';

export type ReleaseLockCapability = {
  backend: string;
  support: ReleaseLockBackendSupport;
  note: string;
};

export type ReleaseLockEvent = {
  id: string;
  conversation_id: string;
  task_session_id?: string;
  team_id?: string;
  backend: string;
  action_kind: ReleaseLockActionKind;
  command_digest: string;
  matched_rule: string;
  decision: ReleaseLockDecision;
  approval_request_id?: string;
  user_message_id?: string;
  created_at: number;
  decided_at?: number;
};

export type ReleaseLockSummary = {
  enabled: boolean;
  capability: ReleaseLockCapability;
  pending_count: number;
  recent_events?: ReleaseLockEvent[];
};
