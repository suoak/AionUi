/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Secondary "Agent library" lives under Settings (not primary nav).
 * Keep path helpers here so list/detail/wizard/redirects stay in sync.
 */
export const AGENT_LIBRARY_BASE = '/settings/agent-library';

export const agentLibraryPath = {
  list: AGENT_LIBRARY_BASE,
  create: `${AGENT_LIBRARY_BASE}/new`,
  detail: (id: string) => `${AGENT_LIBRARY_BASE}/${encodeURIComponent(id)}`,
  edit: (id: string) => `${AGENT_LIBRARY_BASE}/${encodeURIComponent(id)}/edit`,
  assistants: `${AGENT_LIBRARY_BASE}/assistants`,
  squads: `${AGENT_LIBRARY_BASE}/squads`,
} as const;
