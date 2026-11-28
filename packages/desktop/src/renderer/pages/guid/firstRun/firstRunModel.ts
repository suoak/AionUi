/**
 * @license
 * Copyright 2026 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

export type FirstRunMode = 'onboarding' | 'whatsNew';

export type FirstRunSignals = {
  /** `onboarding.v3Shown`: the guide or "What's new" already ran once. */
  shown: boolean;
  /** Conversations already on this machine; `null` when the probe failed. */
  conversationCount: number | null;
  /** The 3.0 theme notice ran in an earlier build. */
  themeNoticeShown: boolean;
  /** An assistant was picked on the home before. */
  hasLastAssistant: boolean;
};

/**
 * 3.0 V6: new users get the first-run guide, people who already used the
 * app get "What's new" once. Nothing when either ran, or when the history
 * probe failed (try again next launch rather than guess).
 */
export const decideFirstRunMode = (signals: FirstRunSignals): FirstRunMode | null => {
  if (signals.shown) return null;
  if (signals.conversationCount === null) return null;
  const returning = signals.conversationCount > 0 || signals.themeNoticeShown || signals.hasLastAssistant;
  return returning ? 'whatsNew' : 'onboarding';
};

/** At least one agent passes the preflight's ready bar. */
export const anyAgentReady = (rows: Iterable<{ ready: boolean }>): boolean => {
  for (const row of rows) if (row.ready) return true;
  return false;
};
