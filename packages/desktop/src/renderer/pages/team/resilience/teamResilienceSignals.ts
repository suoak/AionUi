/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import type { I18nKey } from '@/renderer/services/i18n/i18n-keys';

/**
 * Parsers for the team resilience notices Core writes (AionCore #330 / #336 / #338).
 *
 * Core emits plain text, so the UI matches its exact wording:
 * - Leader conversation system bubbles (sender `team_system`) and linked work-item
 *   agent comments:
 *   - `[Leader Truncation Warning] {leader} reached the output token limit (max_tokens) ...`
 *   - `[Host-Side Continuation] {leader} ({backend}) hit a context limit ... ({n} active task(s), {m} team member(s)) ...`
 *   - `[Host-Side Continuation Failed] {leader} ({backend}) hit a context limit and could not recover automatically ({reason}). ...`
 *   - `[Leader Context Compacted] {leader} ({backend}) proactively compacted context before wake (~{pct}% usage) to prevent overflow.`
 *   - `[Leader Context Compacted] {leader} ({backend}) hit a context limit, compacted the conversation, and replayed the wake turn.`
 *   - `[Leader Mailbox Deferred] {leader} received {delivered} message(s) this turn and deferred {deferred} older/excess message(s) to the next wake.`
 * - Linked work-item agent comments for teammate delivery failures, which start with
 *   the Chinese marker below followed by `成员：` / `原因：` / optional `消息：` / `结果：` lines.
 *
 * Anything that does not match exactly is left untouched and rendered as before.
 */

export type LeaderResilienceKind =
  | 'truncation'
  | 'continuation'
  | 'continuationFailed'
  | 'proactiveCompact'
  | 'overflowCompactReplay'
  | 'mailboxDeferred';

export type LeaderResilienceNotice = {
  kind: LeaderResilienceKind;
  leaderName: string;
  /** Backend name, only present on continuation notices. */
  backend: string | null;
  activeTaskCount: number | null;
  memberCount: number | null;
  /** Failure reason Core reported, only present on `continuationFailed`. */
  reason: string | null;
  /** Context usage percent Core reported, only present on `proactiveCompact`. */
  usagePercent: number | null;
  /** Messages the leader received this turn, only present on `mailboxDeferred`. */
  deliveredCount: number | null;
  /** Older/excess messages deferred to the next wake, only present on `mailboxDeferred`. */
  deferredCount: number | null;
  /** The original Core text, shown verbatim under "technical details". */
  raw: string;
};

export const LEADER_TRUNCATION_PREFIX = '[Leader Truncation Warning] ';
export const LEADER_CONTINUATION_PREFIX = '[Host-Side Continuation] ';
export const LEADER_CONTINUATION_FAILED_PREFIX = '[Host-Side Continuation Failed] ';
export const LEADER_CONTEXT_COMPACTED_PREFIX = '[Leader Context Compacted] ';
export const LEADER_MAILBOX_DEFERRED_PREFIX = '[Leader Mailbox Deferred] ';

const TRUNCATION_RE =
  /^\[Leader Truncation Warning\] (.+?) reached the output token limit \(max_tokens\) before producing an actionable reply or tool call\./;
const CONTINUATION_RE =
  /^\[Host-Side Continuation\] (.+?) \((.+?)\) hit a context limit on a non-compactable backend and rolled over to a fresh session\.(?: Durable team state was preserved outside the transcript \((\d+) active task\(s\), (\d+) team member\(s\)\))?/;
const CONTINUATION_FAILED_RE =
  /^\[Host-Side Continuation Failed\] (.+?) \((.+?)\) hit a context limit and could not recover automatically \(([\s\S]*?)\)\. Host-side continuation failed closed/;
const PROACTIVE_COMPACT_RE =
  /^\[Leader Context Compacted\] (.+?) \((.+?)\) proactively compacted context before wake \(~(\d+)% usage\) to prevent overflow\.$/;
const OVERFLOW_COMPACT_REPLAY_RE =
  /^\[Leader Context Compacted\] (.+?) \((.+?)\) hit a context limit, compacted the conversation, and replayed the wake turn\.$/;
const MAILBOX_DEFERRED_RE =
  /^\[Leader Mailbox Deferred\] (.+?) received (\d+) message\(s\) this turn and deferred (\d+) older\/excess message\(s\) to the next wake\.$/;

export const parseLeaderResilienceNotice = (content: unknown): LeaderResilienceNotice | null => {
  if (typeof content !== 'string') return null;
  const text = content.trim();
  if (text.startsWith(LEADER_CONTEXT_COMPACTED_PREFIX)) {
    const proactive = PROACTIVE_COMPACT_RE.exec(text);
    if (proactive) {
      return {
        kind: 'proactiveCompact',
        leaderName: proactive[1],
        backend: proactive[2],
        activeTaskCount: null,
        memberCount: null,
        reason: null,
        usagePercent: Number(proactive[3]),
        deliveredCount: null,
        deferredCount: null,
        raw: text,
      };
    }
    const replay = OVERFLOW_COMPACT_REPLAY_RE.exec(text);
    if (!replay) return null;
    return {
      kind: 'overflowCompactReplay',
      leaderName: replay[1],
      backend: replay[2],
      activeTaskCount: null,
      memberCount: null,
      reason: null,
      usagePercent: null,
      deliveredCount: null,
      deferredCount: null,
      raw: text,
    };
  }
  if (text.startsWith(LEADER_MAILBOX_DEFERRED_PREFIX)) {
    const match = MAILBOX_DEFERRED_RE.exec(text);
    if (!match) return null;
    return {
      kind: 'mailboxDeferred',
      leaderName: match[1],
      backend: null,
      activeTaskCount: null,
      memberCount: null,
      reason: null,
      usagePercent: null,
      deliveredCount: Number(match[2]),
      deferredCount: Number(match[3]),
      raw: text,
    };
  }
  if (text.startsWith(LEADER_CONTINUATION_FAILED_PREFIX)) {
    const match = CONTINUATION_FAILED_RE.exec(text);
    if (!match) return null;
    return {
      kind: 'continuationFailed',
      leaderName: match[1],
      backend: match[2],
      activeTaskCount: null,
      memberCount: null,
      reason: match[3].trim() || null,
      usagePercent: null,
      deliveredCount: null,
      deferredCount: null,
      raw: text,
    };
  }
  if (text.startsWith(LEADER_CONTINUATION_PREFIX)) {
    const match = CONTINUATION_RE.exec(text);
    if (!match) return null;
    return {
      kind: 'continuation',
      leaderName: match[1],
      backend: match[2],
      activeTaskCount: match[3] !== undefined ? Number(match[3]) : null,
      memberCount: match[4] !== undefined ? Number(match[4]) : null,
      reason: null,
      usagePercent: null,
      deliveredCount: null,
      deferredCount: null,
      raw: text,
    };
  }
  if (text.startsWith(LEADER_TRUNCATION_PREFIX)) {
    const match = TRUNCATION_RE.exec(text);
    if (!match) return null;
    return {
      kind: 'truncation',
      leaderName: match[1],
      backend: null,
      activeTaskCount: null,
      memberCount: null,
      reason: null,
      usagePercent: null,
      deliveredCount: null,
      deferredCount: null,
      raw: text,
    };
  }
  return null;
};

export type DeliveryFailureReason = 'turnStartFailed' | 'turnFailed' | 'other';

export type MemberDeliveryFailure = {
  /** Display name as Core wrote it: `Name（slot）` or the bare slot id. */
  member: string;
  reason: DeliveryFailureReason;
  /** Raw reason text when Core passed an unknown classification through. */
  rawReason: string;
  messageCount: number | null;
  attempt: number | null;
  maxAttempts: number | null;
  exhausted: boolean;
  raw: string;
};

/** Core's marker line for a teammate delivery failure (AionCore #330). */
export const MEMBER_DELIVERY_FAILURE_MARKER = '成员投递失败：';

const MEMBER_LINE_RE = /^成员[：:]\s*(.+)$/;
const REASON_LINE_RE = /^原因[：:]\s*(.+)$/;
const MESSAGES_LINE_RE = /^消息[：:]\s*(\d+)\s*条(?:（第\s*(\d+)\s*\/\s*(\d+)\s*次投递）)?/;
const RESULT_LINE_RE = /^结果[：:]\s*(.+)$/;

export const parseMemberDeliveryFailure = (content: unknown): MemberDeliveryFailure | null => {
  if (typeof content !== 'string') return null;
  const text = content.trim();
  const lines = text.split(/\r?\n/).map((line) => line.trim());
  if (lines[0] !== MEMBER_DELIVERY_FAILURE_MARKER) return null;
  let member: string | null = null;
  let rawReason: string | null = null;
  let messageCount: number | null = null;
  let attempt: number | null = null;
  let maxAttempts: number | null = null;
  let result: string | null = null;
  for (const line of lines.slice(1)) {
    const memberMatch = MEMBER_LINE_RE.exec(line);
    if (memberMatch && member === null) {
      member = memberMatch[1].trim();
      continue;
    }
    const reasonMatch = REASON_LINE_RE.exec(line);
    if (reasonMatch && rawReason === null) {
      rawReason = reasonMatch[1].trim();
      continue;
    }
    const messagesMatch = MESSAGES_LINE_RE.exec(line);
    if (messagesMatch && messageCount === null) {
      messageCount = Number(messagesMatch[1]);
      attempt = messagesMatch[2] !== undefined ? Number(messagesMatch[2]) : null;
      maxAttempts = messagesMatch[3] !== undefined ? Number(messagesMatch[3]) : null;
      continue;
    }
    const resultMatch = RESULT_LINE_RE.exec(line);
    if (resultMatch && result === null) result = resultMatch[1].trim();
  }
  if (!member || !rawReason || result === null) return null;
  return {
    member,
    reason: rawReason === '回合启动失败' ? 'turnStartFailed' : rawReason === '回合执行失败' ? 'turnFailed' : 'other',
    rawReason,
    messageCount,
    attempt,
    maxAttempts,
    exhausted: result.includes('已达重试上限'),
    raw: text,
  };
};

type MaybeTeamMessage = {
  type?: string;
  position?: string;
  created_at?: number;
  content?: unknown;
};

const readTextContent = (message: MaybeTeamMessage): { text: string; teamSystem: boolean } | null => {
  if (message.type !== 'text' || !message.content || typeof message.content !== 'object') return null;
  const content = message.content as Record<string, unknown>;
  const text = typeof content.content === 'string' ? content.content : null;
  if (text === null) return null;
  const teammate = content.teammateMessage === true || content.teammate_message === true;
  const sender = content.senderName ?? content.sender_name ?? content.from_name;
  return { text, teamSystem: teammate && sender === 'team_system' };
};

/**
 * Latest leader resilience notice among a leader conversation's messages
 * (persisted rows may be raw snake_case or already normalized camelCase).
 */
export const latestLeaderResilienceNotice = (
  messages: readonly MaybeTeamMessage[]
): { notice: LeaderResilienceNotice; createdAt: number | null } | null => {
  let latest: { notice: LeaderResilienceNotice; createdAt: number | null } | null = null;
  let latestIndex = -1;
  messages.forEach((message, index) => {
    const content = readTextContent(message);
    if (!content?.teamSystem) return;
    const notice = parseLeaderResilienceNotice(content.text);
    if (!notice) return;
    const createdAt = typeof message.created_at === 'number' ? message.created_at : null;
    if (
      latest === null ||
      (createdAt !== null && latest.createdAt !== null ? createdAt >= latest.createdAt : index > latestIndex)
    ) {
      latest = { notice, createdAt };
      latestIndex = index;
    }
  });
  return latest;
};

/** Explicit, statically known i18n keys per leader notice kind (no concatenated key strings). */
export const LEADER_RESILIENCE_TITLE_KEYS: Record<LeaderResilienceKind, I18nKey> = {
  truncation: 'team.resilience.leader.truncation.title',
  continuation: 'team.resilience.leader.continuation.title',
  continuationFailed: 'team.resilience.leader.continuationFailed.title',
  proactiveCompact: 'team.resilience.leader.proactiveCompact.title',
  overflowCompactReplay: 'team.resilience.leader.overflowCompactReplay.title',
  mailboxDeferred: 'team.resilience.leader.mailboxDeferred.title',
};

export const LEADER_RESILIENCE_DESCRIPTION_KEYS: Record<LeaderResilienceKind, I18nKey> = {
  truncation: 'team.resilience.leader.truncation.description',
  continuation: 'team.resilience.leader.continuation.description',
  continuationFailed: 'team.resilience.leader.continuationFailed.description',
  proactiveCompact: 'team.resilience.leader.proactiveCompact.description',
  overflowCompactReplay: 'team.resilience.leader.overflowCompactReplay.description',
  mailboxDeferred: 'team.resilience.leader.mailboxDeferred.description',
};

/** Localized reason keys for the known Core delivery failure classifications. */
export const DELIVERY_FAILURE_REASON_KEYS: Record<Exclude<DeliveryFailureReason, 'other'>, I18nKey> = {
  turnStartFailed: 'team.resilience.delivery.reason.turnStartFailed',
  turnFailed: 'team.resilience.delivery.reason.turnFailed',
};
