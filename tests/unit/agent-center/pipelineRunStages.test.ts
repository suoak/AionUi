import { describe, expect, it } from 'vitest';
import { getPipelineStagesForRun, getReadableWorkflowOutput } from '@/common/types/agent/agentWorkflow';
import type { AgentWorkflowNodeRun, AgentWorkflowRunStatus } from '@/common/types/agent/agentCenterTypes';

const run = (status: AgentWorkflowRunStatus, nodes: AgentWorkflowNodeRun[], current = 1) => ({
  status,
  nodes,
  current_node_index: current,
});
const states = (stages: ReturnType<typeof getPipelineStagesForRun>) =>
  stages.map((s) => `${s.stage}:${s.state}`).join(' ');

const start: AgentWorkflowNodeRun = { node_id: 'start', kind: 'start', status: 'completed' };
const output: AgentWorkflowNodeRun = { node_id: 'output', kind: 'output', status: 'pending' };

describe('getPipelineStagesForRun', () => {
  it('keeps failed, rejected, cancelled and completed runs distinct', () => {
    expect(
      states(
        getPipelineStagesForRun(
          run('failed', [
            start,
            { node_id: 'agent', kind: 'agent', status: 'failed' },
            { node_id: 'approval', kind: 'approval', status: 'pending' },
            output,
          ])
        )
      )
    ).toBe('input:completed running:failed review:pending done:failed');
    expect(
      states(
        getPipelineStagesForRun(
          run(
            'rejected',
            [
              start,
              { node_id: 'agent', kind: 'agent', status: 'completed' },
              { node_id: 'approval', kind: 'approval', status: 'rejected' },
              output,
            ],
            2
          )
        )
      )
    ).toBe('input:completed running:completed review:rejected done:rejected');
    expect(
      states(
        getPipelineStagesForRun(
          run(
            'cancelled',
            [
              start,
              { node_id: 'agent', kind: 'agent', status: 'completed' },
              { node_id: 'approval', kind: 'approval', status: 'cancelled' },
              output,
            ],
            2
          )
        )
      )
    ).toBe('input:completed running:completed review:cancelled done:cancelled');
    expect(
      states(
        getPipelineStagesForRun(
          run(
            'completed',
            [
              start,
              { node_id: 'agent', kind: 'agent', status: 'completed' },
              { node_id: 'approval', kind: 'approval', status: 'completed' },
              { ...output, status: 'completed' },
            ],
            3
          )
        )
      )
    ).toBe('input:completed running:completed review:completed done:completed');
  });

  it('marks review as skipped when the playbook has no approval step', () => {
    expect(
      states(
        getPipelineStagesForRun(run('running', [start, { node_id: 'agent', kind: 'agent', status: 'running' }, output]))
      )
    ).toBe('input:completed running:active review:skipped done:pending');
  });

  it('marks review as waiting while approval is pending', () => {
    expect(
      states(
        getPipelineStagesForRun(
          run(
            'waiting_approval',
            [
              start,
              { node_id: 'agent', kind: 'agent', status: 'completed' },
              { node_id: 'approval', kind: 'approval', status: 'waiting_approval' },
              output,
            ],
            2
          )
        )
      )
    ).toBe('input:completed running:completed review:waiting done:pending');
  });
});

describe('getReadableWorkflowOutput', () => {
  it('shows only the content of an agent step output', () => {
    expect(getReadableWorkflowOutput({ conversation_id: 'c1', turn_id: 't1', content: 'Hello' })).toBe('Hello');
  });

  it('returns nothing when an output only carries ids', () => {
    expect(getReadableWorkflowOutput({ conversation_id: 'c1', turn_id: 't1' })).toBeUndefined();
  });

  it('returns nothing for an approval decision record', () => {
    expect(getReadableWorkflowOutput({ decision: 'reject', comment: null })).toBeUndefined();
  });

  it('keeps plain text and structured JSON results', () => {
    expect(getReadableWorkflowOutput('plain')).toBe('plain');
    expect(getReadableWorkflowOutput({ severity: 'high' })).toBe('{\n  "severity": "high"\n}');
  });

  it('strips local-test wrappers and collapses duplicated filler', () => {
    expect(
      getReadableWorkflowOutput({
        content:
          'Local test endpoint reply to: 第五次审查：等待验收 . counting counting counting counting counting counting',
      })
    ).toBe('第五次审查：等待验收');
  });
});
