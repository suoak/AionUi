import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ipcBridge } from '@/common';
import type { TMessage } from '@/common/chat/chatLib';
import type { ToolMessage } from '@/common/chat/normalizeToolCall';
import MessageToolGroupSummary from '@/renderer/pages/conversation/Messages/components/MessageToolGroupSummary';

vi.mock('@/common', () => ({
  ipcBridge: {
    database: {
      getConversationMessage: {
        invoke: vi.fn(),
      },
    },
  },
}));

describe('MessageToolGroupSummary', () => {
  it('shows startup uncertainty even when the recovered tool group is collapsed', () => {
    const canceled = {
      id: 'm1',
      conversation_id: 'c1',
      type: 'tool_call',
      content: { name: 'Write', call_id: 'one', status: 'canceled', recovery_outcome: 'unconfirmed' },
    } as ToolMessage;
    const { rerender } = render(<MessageToolGroupSummary messages={[canceled]} />);
    expect(screen.getByTestId('tool-recovery-unconfirmed')).toBeVisible();
    // A lone call is one line: verb plus how it ended.
    expect(screen.getByTestId('tool-step-line')).toHaveAttribute('data-verb', 'write');
    expect(screen.getByTestId('tool-step-status')).toBeInTheDocument();
    const ordinary = {
      ...canceled,
      content: { name: 'Write', call_id: 'one', status: 'canceled' },
    } as ToolMessage;
    rerender(<MessageToolGroupSummary messages={[ordinary]} />);
    expect(screen.queryByTestId('tool-recovery-unconfirmed')).not.toBeInTheDocument();
  });

  it('loads full tool content when expanding a compact history item', async () => {
    const invoke = vi.mocked(ipcBridge.database.getConversationMessage.invoke);
    invoke.mockResolvedValue({
      id: 'message-1',
      conversation_id: 'conversation-1',
      type: 'acp_tool_call',
      content: {
        update: {
          session_update: 'tool_call',
          tool_call_id: 'tool-1',
          status: 'completed',
          title: 'rg',
          kind: 'search',
          raw_input: { pattern: 'needle', path: '.' },
          content: [{ type: 'content', content: { type: 'text', text: 'full output' } }],
        },
      },
    } as unknown as TMessage);

    render(
      <MessageToolGroupSummary
        messages={[
          {
            id: 'message-1',
            conversation_id: 'conversation-1',
            type: 'acp_tool_call',
            content: {
              _compact: {
                truncated: true,
                original_size: 90000,
                preview_chars: 4096,
              },
              update: {
                session_update: 'tool_call',
                tool_call_id: 'tool-1',
                status: 'completed',
                title: 'rg',
                kind: 'search',
                raw_input: { pattern: 'needle', path: '.' },
                content: [{ type: 'content', content: { type: 'text', text: 'preview' } }],
              },
            },
          } as unknown as ToolMessage,
        ]}
      />
    );

    fireEvent.click(screen.getByTestId('tool-step-line'));

    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith({
        conversation_id: 'conversation-1',
        message_id: 'message-1',
      });
    });
    expect(await screen.findByText('full output')).toBeInTheDocument();
  });

  describe('3.0 V8 compact steps', () => {
    const call = (id: string, name: string, status: string, description?: string) =>
      ({
        id,
        conversation_id: 'c1',
        type: 'tool_call',
        content: { name, call_id: id, status, description, input: { cmd: description } },
      }) as unknown as ToolMessage;

    it('folds a finished run of tools into one 「N steps」 line with the failure count', () => {
      render(
        <MessageToolGroupSummary
          messages={[
            call('a', 'ReadFile', 'completed', 'src/auth.ts'),
            call('b', 'Shell', 'error', 'npm test'),
            call('c', 'Grep', 'completed', 'needle'),
          ]}
        />
      );
      const toggle = screen.getByTestId('tool-steps-toggle');
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      expect(toggle).toHaveTextContent('messages.toolStep.steps');
      expect(screen.getByTestId('tool-steps-failed')).toBeInTheDocument();
      expect(screen.queryByTestId('tool-step-line')).not.toBeInTheDocument();

      fireEvent.click(toggle);
      const lines = screen.getAllByTestId('tool-step-line');
      expect(lines.map((line) => line.dataset.verb)).toEqual(['read', 'execute', 'search']);
      expect(lines[0]).toHaveTextContent('src/auth.ts');
      expect(lines[1]).toHaveAttribute('data-status', 'error');
      expect(lines[1]).toHaveTextContent('npm test');
      expect(lines[1]).toHaveTextContent('messages.toolStep.failed');
    });

    it('keeps a running run open so the current step is visible', () => {
      render(
        <MessageToolGroupSummary
          messages={[call('a', 'ReadFile', 'completed', 'a.ts'), call('b', 'Shell', 'running', 'npm test')]}
        />
      );
      expect(screen.getByTestId('tool-steps-toggle')).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getAllByTestId('tool-step-line')).toHaveLength(2);
    });

    it('shows a lone call as its line, expandable by keyboard', () => {
      render(<MessageToolGroupSummary messages={[call('a', 'Shell', 'completed', 'ls -la')]} />);
      expect(screen.queryByTestId('tool-steps-toggle')).not.toBeInTheDocument();
      const line = screen.getByTestId('tool-step-line');
      expect(line).toHaveAttribute('aria-expanded', 'false');
      fireEvent.keyDown(line, { key: 'Enter' });
      expect(line).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByText('messages.toolStep.input')).toBeInTheDocument();
    });
  });
});
