/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const bridge = vi.hoisted(() => ({
  agentCenter: {
    getWorkflowRun: { invoke: vi.fn() },
    decideWorkflowApproval: { invoke: vi.fn() },
    cancelWorkflowRun: { invoke: vi.fn() },
    retryWorkflowRun: { invoke: vi.fn() },
  },
}));

vi.mock('@/common', () => ({ ipcBridge: bridge }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key}:${JSON.stringify(opts)}` : key),
  }),
}));

import ConversationWorkflowRunPill, {
  workflowRunIdOf,
} from '@/renderer/pages/conversation/components/ConversationWorkflowRunPill';

const nodes = (agent: string, approval?: string) => [
  { node_id: 'start', kind: 'start', status: 'completed' },
  { node_id: 'agent', kind: 'agent', status: agent, attempt: 1 },
  ...(approval ? [{ node_id: 'approval', kind: 'approval', status: approval }] : []),
  { node_id: 'output', kind: 'output', status: 'pending' },
];

const run = (over: Record<string, unknown> = {}) => ({
  id: 'awrun_1',
  assistant_id: 'asst_1',
  revision: 1,
  preview_mode: 'published',
  status: 'running',
  current_node_index: 1,
  workflow: { nodes: [], edges: [] },
  nodes: nodes('running'),
  variables: {},
  created_at: 1,
  updated_at: 2,
  ...over,
});

describe('workflowRunIdOf', () => {
  it('reads the run id Core stores on the conversation extra', () => {
    expect(workflowRunIdOf({ agent_workflow_run_id: 'awrun_1' })).toBe('awrun_1');
    expect(workflowRunIdOf({ workspace: '/tmp' })).toBeNull();
    expect(workflowRunIdOf({ agent_workflow_run_id: '' })).toBeNull();
    expect(workflowRunIdOf(undefined)).toBeNull();
  });
});

describe('ConversationWorkflowRunPill', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(cleanup);

  it('renders nothing and calls no API for conversations outside a workflow run', () => {
    const { container } = render(<ConversationWorkflowRunPill conversationId='c1' extra={{ workspace: '/tmp' }} />);
    expect(container.innerHTML).toBe('');
    expect(bridge.agentCenter.getWorkflowRun.invoke).not.toHaveBeenCalled();
  });

  it('shows the run status and pipeline for a workflow conversation', async () => {
    bridge.agentCenter.getWorkflowRun.invoke.mockResolvedValue(run());
    render(<ConversationWorkflowRunPill conversationId='c1' extra={{ agent_workflow_run_id: 'awrun_1' }} />);
    const pill = await screen.findByTestId('conversation-workflow-run-pill');
    expect(bridge.agentCenter.getWorkflowRun.invoke).toHaveBeenCalledWith({ id: 'awrun_1' });
    expect(pill.getAttribute('data-status')).toBe('running');
    expect(pill.textContent).toContain('agent.agentCenter.workflowRuns.status.running');
    fireEvent.click(pill);
    const pipeline = await screen.findByTestId('conversation-workflow-run-pipeline');
    expect(pipeline.querySelector('[data-stage="running"]')?.getAttribute('data-state')).toBe('active');
    window.location.hash = '';
    fireEvent.click(screen.getByTestId('conversation-workflow-run-open'));
    expect(window.location.hash).toBe('#/settings/agent-library/asst_1');
  });

  it('approves a run waiting for review through the Core approval API', async () => {
    bridge.agentCenter.getWorkflowRun.invoke
      .mockResolvedValueOnce(
        run({
          status: 'waiting_approval',
          current_node_index: 2,
          nodes: nodes('completed', 'waiting_approval'),
          next_action: { kind: 'await_approval', message: '' },
        })
      )
      .mockResolvedValue(run({ status: 'completed', nodes: nodes('completed', 'completed') }));
    bridge.agentCenter.decideWorkflowApproval.invoke.mockResolvedValue(run({ status: 'completed' }));
    render(<ConversationWorkflowRunPill conversationId='c1' extra={{ agent_workflow_run_id: 'awrun_1' }} />);
    fireEvent.click(await screen.findByTestId('conversation-workflow-run-pill'));
    fireEvent.click(await screen.findByTestId('conversation-workflow-run-approve'));
    await waitFor(() =>
      expect(bridge.agentCenter.decideWorkflowApproval.invoke).toHaveBeenCalledWith({
        id: 'awrun_1',
        decision: 'approve',
      })
    );
    await waitFor(() =>
      expect(screen.getByTestId('conversation-workflow-run-pill').getAttribute('data-status')).toBe('completed')
    );
  });

  it('shows a readable error for a failed run and opens the run history in the Agent library', async () => {
    bridge.agentCenter.getWorkflowRun.invoke.mockResolvedValue(
      run({
        status: 'failed',
        nodes: [
          { node_id: 'start', kind: 'start', status: 'completed' },
          {
            node_id: 'agent',
            kind: 'agent',
            status: 'failed',
            attempt: 1,
            error: 'Provider error: API error 503: {"error":{"message":"overloaded"}}',
          },
          { node_id: 'output', kind: 'output', status: 'pending' },
        ],
      })
    );
    window.location.hash = '';
    render(<ConversationWorkflowRunPill conversationId='c1' extra={{ agent_workflow_run_id: 'awrun_1' }} />);
    fireEvent.click(await screen.findByTestId('conversation-workflow-run-pill'));
    const error = await screen.findByTestId('conversation-workflow-run-error');
    expect(error.textContent).toBe('agent.agentCenter.workflowRuns.providerErrors.overloaded');
    fireEvent.click(screen.getByTestId('conversation-workflow-run-open'));
    expect(window.location.hash).toBe('#/settings/agent-library/asst_1');
  });

  it('hides itself when the run cannot be loaded', async () => {
    bridge.agentCenter.getWorkflowRun.invoke.mockRejectedValue(new Error('404'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = render(
      <ConversationWorkflowRunPill conversationId='c1' extra={{ agent_workflow_run_id: 'missing' }} />
    );
    await waitFor(() => expect(bridge.agentCenter.getWorkflowRun.invoke).toHaveBeenCalled());
    expect(container.querySelector('[data-testid="conversation-workflow-run-pill"]')).toBeNull();
    warn.mockRestore();
  });
});
