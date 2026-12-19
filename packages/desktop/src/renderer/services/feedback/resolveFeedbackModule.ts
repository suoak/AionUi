/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { AGENT_LIBRARY_BASE } from '@renderer/pages/agent-center/agentLibraryRoutes';
import type { FeedbackModuleTag } from '@/common/types/feedbackDiagnostics';

/**
 * Ordered route-prefix → feedback-module mapping used by the titlebar report
 * button, so the feedback modal pre-selects the module matching the page the
 * user is on. Tags must exist in FEEDBACK_MODULES (feedbackDiagnostics.ts).
 *
 * More specific prefixes must come before shorter ones (e.g. `/settings/agent`
 * before the `/settings` fallback). Legacy redirect-only routes (like
 * `/settings/display`) never appear here because the router replaces them
 * before the user can click the report button.
 */
const ROUTE_MODULE_MAP: ReadonlyArray<readonly [prefix: string, tag: FeedbackModuleTag]> = [
  ['/conversation', 'conversation-session'],
  // Fan-out groups (M7 E3-5) are parallel conversations of one task.
  ['/fanout', 'conversation-session'],
  // Tasks board (M8 E6-4) lists task sessions, i.e. conversations.
  ['/tasks', 'conversation-session'],
  // Batch jobs (M8 E8-5) fan one template out to task sessions.
  ['/batch', 'conversation-session'],
  ['/team', 'agent-team'],
  ['/scheduled', 'scheduled-task'],
  [`${AGENT_LIBRARY_BASE}/assistants`, 'assistant-preset'],
  ['/assistants', 'assistant-preset'],
  ['/skill-evolution', 'skills-plugin'],
  [AGENT_LIBRARY_BASE, 'assistant-preset'],
  // Legacy Agent Center URLs still resolve while redirects settle.
  ['/agents/assistants', 'assistant-preset'],
  ['/agents', 'assistant-preset'],
  ['/agent-center', 'assistant-preset'],
  ['/settings/agent', 'agent-detection'],
  ['/settings/model', 'model-auth'],
  ['/settings/provider-accounts', 'model-auth'],
  ['/settings/skills', 'skills-plugin'],
  ['/settings/tools', 'mcp-tools'],
  ['/settings/appearance', 'display-desktop'],
  ['/settings/pet', 'display-desktop'],
  ['/settings/webui', 'webui-remote'],
  ['/settings/devices', 'webui-remote'],
  ['/settings/governance', 'system-settings'],
  // Extension-contributed settings tabs are channel plugins (Telegram/Slack/
  // Feishu…) today, so route their reports to the channel module.
  ['/settings/ext', 'channel'],
  // Remaining settings routes (system, about, unknown future tabs).
  ['/settings', 'system-settings'],
];

/**
 * Map the current route to a feedback module tag. Unknown routes (e.g. the
 * home page) return undefined, letting the user pick the module themselves.
 */
export const resolveFeedbackModule = (pathname: string): FeedbackModuleTag | undefined => {
  return ROUTE_MODULE_MAP.find(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`))?.[1];
};
