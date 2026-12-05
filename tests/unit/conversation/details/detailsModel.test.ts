/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';

import type { TMessage } from '@/common/chat/chatLib';
import { buildConversationOutline } from '@/renderer/pages/conversation/details/detailsModel';

const text = (id: string, position: 'left' | 'right', content: string) =>
  ({ id, msg_id: `m-${id}`, conversation_id: 'c1', type: 'text', position, content: { content } }) as TMessage;
const plan = (id: string, entries: Array<{ content: string; status: string }>) =>
  ({ id, msg_id: `m-${id}`, conversation_id: 'c1', type: 'plan', position: 'left', content: { entries } }) as TMessage;

describe('buildConversationOutline', () => {
  it('returns nothing for an empty conversation', () => {
    expect(buildConversationOutline([])).toEqual({ turns: [], planEntries: [] });
  });

  it('lists user turns with their first reply line', () => {
    const outline = buildConversationOutline([
      text('1', 'right', 'Fix the build'),
      text('2', 'left', 'Looking at it'),
      text('3', 'right', 'Now add tests'),
    ]);
    expect(outline.turns.map((turn) => [turn.index, turn.question, turn.messageId])).toEqual([
      [1, 'Fix the build', '1'],
      [2, 'Now add tests', '3'],
    ]);
    expect(outline.turns[0].answer).toBe('Looking at it');
    expect(outline.planEntries).toEqual([]);
  });

  it('takes the newest plan snapshot and drops blank entries', () => {
    const outline = buildConversationOutline([
      plan('p1', [{ content: 'old', status: 'pending' }]),
      text('1', 'right', 'go'),
      plan('p2', [
        { content: 'Read code', status: 'completed' },
        { content: '  ', status: 'pending' },
        { content: 'Write fix', status: 'in_progress' },
      ]),
    ]);
    expect(outline.planEntries.map((entry) => entry.content)).toEqual(['Read code', 'Write fix']);
  });
});
