/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import type { FileSelectionItem } from '@/renderer/utils/file/fileSelection';

/**
 * What the send slot shows.
 * - `send`: idle — the send button (plus its ▾ when there are extra actions).
 * - `stop`: a run is in progress and nothing new is typed.
 * - `split`: a run is in progress and the user typed more — 「排队 / 立即插话」
 *   next to stop. `canInterject` is false for agents that cannot take a message
 *   mid-turn; the interject half is then disabled with the reason.
 */
export type SendControlState = { kind: 'send' } | { kind: 'stop' } | { kind: 'split'; canInterject: boolean };

export const resolveSendControl = ({
  running,
  hasDraft,
  canInterject,
}: {
  running: boolean;
  hasDraft: boolean;
  canInterject: boolean;
}): SendControlState => {
  if (!running) return { kind: 'send' };
  if (!hasDraft) return { kind: 'stop' };
  return { kind: 'split', canInterject };
};

/**
 * What Enter (the box's own submit) does with a typed message.
 * While a run is in progress an agent that takes mid-turn messages gets it right
 * away; any other agent queues it instead of refusing it.
 */
export type SubmitIntent = 'send' | 'queue';

export const resolveSubmitIntent = ({
  busy,
  supportsMidturnDelivery,
}: {
  busy: boolean;
  supportsMidturnDelivery: boolean;
}): SubmitIntent => (busy && !supportsMidturnDelivery ? 'queue' : 'send');

export type MentionChip = {
  key: string;
  kind: 'file' | 'folder' | 'session';
  label: string;
  /** Full path or id, for the tooltip. */
  detail: string;
};

const baseName = (path: string): string => path.split(/[\\/]/).findLast(Boolean) || path;

/** One chip per `@` file / folder and `@@` conversation reference, in pick order. */
export const buildMentionChips = (
  atPath: readonly FileSelectionItem[],
  sessions: readonly { id: string }[],
  sessionName: (id: string) => string | undefined
): MentionChip[] => {
  const chips: MentionChip[] = [];
  const seen = new Set<string>();
  for (const item of atPath) {
    const path = typeof item === 'string' ? item : item.path;
    if (!path || seen.has(path)) continue;
    seen.add(path);
    const isFile = typeof item === 'string' ? true : item.isFile;
    chips.push({
      key: `p:${path}`,
      kind: isFile ? 'file' : 'folder',
      label: typeof item === 'string' ? baseName(item) : item.name || baseName(item.path),
      detail: path,
    });
  }
  for (const ref of sessions) {
    chips.push({
      key: `s:${ref.id}`,
      kind: 'session',
      label: sessionName(ref.id) ?? ref.id.slice(0, 8),
      detail: ref.id,
    });
  }
  return chips;
};

/** Removes the reference behind a chip. */
export const removeMentionChip = (
  chip: MentionChip,
  atPath: readonly FileSelectionItem[],
  sessions: readonly { id: string }[]
): { atPath: FileSelectionItem[]; sessions: { id: string }[] } => {
  if (chip.kind === 'session') {
    return { atPath: [...atPath], sessions: sessions.filter((ref) => ref.id !== chip.detail) };
  }
  return {
    atPath: atPath.filter((item) => (typeof item === 'string' ? item : item.path) !== chip.detail),
    sessions: [...sessions],
  };
};

/** 「模型 · 档位 · 权限」 — only the parts the agent really reports. */
export const runtimeSummary = (parts: Array<string | null | undefined>): string =>
  parts
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(' · ');
