/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/** External channels supported by copy-only reply drafts. `github` is the Core PR-10 alias for PR comments. */
export type TaskDraftReviewChannel = 'email' | 'slack' | 'im' | 'pr_comment' | 'github' | 'other' | (string & {});

/** An external reply draft for human review and manual copying only. */
export type TaskDraftReviewItem = {
  id: string;
  channel: TaskDraftReviewChannel;
  recipient?: string;
  subject?: string;
  body: string;
  /** Always true: WorkMate never sends these drafts. */
  copy_only: true;
  tone_applied?: boolean;
  edited?: boolean;
  updated_at?: string | number;
};

export type TaskDraftReviewSavePayload = {
  id: string;
  /** Trimmed subject; an empty string clears the subject. */
  subject: string;
  body: string;
};

/** Formats a draft for the clipboard, prefixing the subject when one is present. */
export const formatDraftForClipboard = (draft: Pick<TaskDraftReviewItem, 'subject' | 'body'>): string => {
  const subject = draft.subject?.trim();
  return subject ? `Subject: ${subject}\n\n${draft.body}` : draft.body;
};
