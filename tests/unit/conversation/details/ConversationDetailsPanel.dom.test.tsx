/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const navigate = vi.hoisted(() => vi.fn());
vi.mock('react-router-dom', () => ({ useNavigate: () => navigate }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options && 'done' in options ? `${key}:${String(options.done)}/${String(options.total)}` : key,
    i18n: { language: 'en-US' },
  }),
}));

import type { TaskSession } from '@/common/types/agent/taskSession';
import ConversationDetailsPanel from '@/renderer/pages/conversation/details/ConversationDetailsPanel';
import type { ConversationDetails } from '@/renderer/pages/conversation/details/useConversationDetails';
import { EMPTY_OUTLINE } from '@/renderer/pages/conversation/details/detailsModel';
import { CHAT_MESSAGE_JUMP_EVENT } from '@/renderer/utils/chat/chatMinimapEvents';

const task = {
  id: 'task_1',
  title: 'Ship it',
  objective: 'Ship the release notes',
  acceptance_criteria: ['Notes merged'],
  status: 'failed',
  mode: 'autonomous',
  created_at: 1_700_000_000_000,
  updated_at: 1_700_000_100_000,
} as unknown as TaskSession;

const base: ConversationDetails = {
  task: null,
  boardItem: null,
  hasMessages: false,
  outline: EMPTY_OUTLINE,
  outlineLoading: false,
  available: false,
};

afterEach(() => {
  cleanup();
  navigate.mockReset();
});

describe('ConversationDetailsPanel', () => {
  it('leaves out every section Core has no data for', () => {
    render(<ConversationDetailsPanel conversationId='c1' details={base} />);
    expect(screen.queryByTestId('conversation-details-task')).toBeNull();
    expect(screen.queryByTestId('conversation-details-plan')).toBeNull();
    expect(screen.queryByTestId('conversation-details-messages')).toBeNull();
  });

  it('shows the task with its run status, objective and criteria, and opens it on the board', () => {
    render(<ConversationDetailsPanel conversationId='c1' details={{ ...base, task, available: true }} />);
    const section = screen.getByTestId('conversation-details-task');
    expect(section).toHaveTextContent('Ship it');
    expect(section).toHaveTextContent('conversation.taskSession.status.failed');
    expect(section).toHaveTextContent('Ship the release notes');
    expect(section).toHaveTextContent('Notes merged');
    fireEvent.click(screen.getByTestId('conversation-details-open-task'));
    expect(navigate).toHaveBeenCalledWith('/tasks?task=task_1');
  });

  it('shows plan steps and progress from the latest plan message', () => {
    render(
      <ConversationDetailsPanel
        conversationId='c1'
        details={{
          ...base,
          hasMessages: true,
          available: true,
          outline: {
            turns: [],
            planEntries: [
              { content: 'Read', status: 'completed' },
              { content: 'Fix', status: 'in_progress' },
              { content: 'Test', status: 'pending' },
            ],
          },
        }}
      />
    );
    expect(screen.getByTestId('conversation-details-plan-count')).toHaveTextContent('1/3');
    expect(screen.getByTestId('conversation-details-plan-steps').querySelectorAll('li')).toHaveLength(3);
  });

  it('jumps to a user turn when it is clicked', () => {
    const onJump = vi.fn();
    window.addEventListener(CHAT_MESSAGE_JUMP_EVENT, onJump);
    render(
      <ConversationDetailsPanel
        conversationId='c1'
        details={{
          ...base,
          hasMessages: true,
          available: true,
          outline: {
            turns: [
              { index: 1, question: 'Hi', answer: '', questionRaw: 'Hi', answerRaw: '', messageId: 'u1', msgId: 'm1' },
            ],
            planEntries: [],
          },
        }}
      />
    );
    // User text keeps its own direction, so an English question truncates at its end in an RTL locale.
    expect(screen.getByText('Hi')).toHaveAttribute('dir', 'auto');
    fireEvent.click(screen.getByTestId('conversation-details-turn'));
    expect(onJump).toHaveBeenCalledTimes(1);
    expect((onJump.mock.calls[0][0] as CustomEvent).detail).toMatchObject({ conversation_id: 'c1', messageId: 'u1' });
    window.removeEventListener(CHAT_MESSAGE_JUMP_EVENT, onJump);
  });
});
