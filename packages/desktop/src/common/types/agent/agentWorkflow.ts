/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import type {
  AgentWorkflowDefinition,
  AgentWorkflowNodeDefinition,
  AgentWorkflowNodeKind,
  AgentWorkflowNodeRun,
  AgentWorkflowOutputFieldDefinition,
  AgentWorkflowOutputFormat,
  AgentWorkflowRun,
} from './agentCenterTypes';

const ACTIVE_WORKFLOW_STATUSES = new Set<AgentWorkflowRun['status']>(['running', 'waiting_approval']);
export const MAX_WORKFLOW_NODE_ATTEMPTS = 3;

export const DEFAULT_PLAYBOOK_APPROVAL_MESSAGE = 'Please review the agent output before this run is marked complete.';

export type AgentPlaybookSettings = {
  inputPlaceholder: string;
  outputFormat: AgentWorkflowOutputFormat;
  outputSchema: AgentWorkflowOutputFieldDefinition[];
  requireReview: boolean;
};

export type PipelineStageId = 'input' | 'running' | 'review' | 'done';

export const PIPELINE_STAGE_ORDER: PipelineStageId[] = ['input', 'running', 'review', 'done'];

export const hasActiveWorkflowRuns = (
  runs: ReadonlyArray<Pick<AgentWorkflowRun, 'status' | 'cancellation_status'>>
): boolean =>
  runs.some(
    (run) =>
      ACTIVE_WORKFLOW_STATUSES.has(run.status) ||
      (run.status === 'cancelled' && run.cancellation_status === 'requested')
  );

export const getWorkflowNodeDurationMs = (
  node: Pick<AgentWorkflowNodeRun, 'started_at' | 'completed_at'>
): number | undefined => {
  if (node.started_at === undefined || node.completed_at === undefined || node.completed_at < node.started_at) {
    return undefined;
  }
  return node.completed_at - node.started_at;
};

export const formatWorkflowNodeOutput = (output: unknown): string =>
  typeof output === 'string' ? output : (JSON.stringify(output, null, 2) ?? '');

export const canRetryWorkflowNode = (
  node: Pick<AgentWorkflowNodeRun, 'kind' | 'status' | 'attempt'> | undefined
): boolean =>
  (node?.kind === 'agent' || node?.kind === 'tool') &&
  node.status === 'failed' &&
  (node.attempt ?? 1) < MAX_WORKFLOW_NODE_ATTEMPTS;

export const createDefaultWorkflowNodes = (): AgentWorkflowNodeDefinition[] => [
  { id: 'start', kind: 'start' },
  { id: 'agent', kind: 'agent' },
  { id: 'output', kind: 'output' },
];

export const buildLinearWorkflowEdges = (nodes: AgentWorkflowNodeDefinition[]) =>
  nodes.slice(0, -1).map((node, index) => ({ source: node.id, target: nodes[index + 1].id }));

export const createDefaultAgentWorkflow = (): AgentWorkflowDefinition => ({
  schema_version: 1,
  trigger: 'manual',
  input: { kind: 'text', required: true },
  output: { format: 'markdown' },
  nodes: createDefaultWorkflowNodes(),
  edges: buildLinearWorkflowEdges(createDefaultWorkflowNodes()),
});

/** Playbook graph: start → agent → [approval] → output. No tool/condition canvas. */
export const createPlaybookNodes = (
  requireReview: boolean,
  approvalMessage: string = DEFAULT_PLAYBOOK_APPROVAL_MESSAGE
): AgentWorkflowNodeDefinition[] => {
  if (!requireReview) return createDefaultWorkflowNodes();
  return [
    { id: 'start', kind: 'start' },
    { id: 'agent', kind: 'agent' },
    {
      id: 'approval',
      kind: 'approval',
      config: { message: approvalMessage.trim() || DEFAULT_PLAYBOOK_APPROVAL_MESSAGE },
    },
    { id: 'output', kind: 'output' },
  ];
};

export const playbookRequiresReview = (nodes: ReadonlyArray<Pick<AgentWorkflowNodeDefinition, 'kind'>>): boolean =>
  nodes.some((node) => node.kind === 'approval');

export const playbookHasAdvancedNodes = (nodes: ReadonlyArray<Pick<AgentWorkflowNodeDefinition, 'kind'>>): boolean =>
  nodes.some((node) => node.kind === 'tool' || node.kind === 'condition');

export const getPlaybookSettings = (
  workflow: AgentWorkflowDefinition
): AgentPlaybookSettings & {
  hasAdvancedNodes: boolean;
} => ({
  inputPlaceholder: workflow.input.placeholder ?? '',
  outputFormat: workflow.output.format,
  outputSchema: workflow.output.schema ?? [],
  requireReview: playbookRequiresReview(workflow.nodes),
  hasAdvancedNodes: playbookHasAdvancedNodes(workflow.nodes),
});

export const createAgentWorkflow = (
  inputPlaceholder: string,
  outputFormat: AgentWorkflowOutputFormat,
  nodes: AgentWorkflowNodeDefinition[] = createDefaultWorkflowNodes(),
  outputSchema: AgentWorkflowOutputFieldDefinition[] = []
): AgentWorkflowDefinition => ({
  ...createDefaultAgentWorkflow(),
  input: {
    kind: 'text',
    required: true,
    placeholder: inputPlaceholder.trim() || undefined,
  },
  output: {
    format: outputFormat,
    schema: outputFormat === 'json' && outputSchema.length > 0 ? outputSchema : undefined,
  },
  nodes,
  edges: buildLinearWorkflowEdges(nodes),
});

export const createAgentPlaybook = (
  settings: AgentPlaybookSettings,
  approvalMessage: string = DEFAULT_PLAYBOOK_APPROVAL_MESSAGE
): AgentWorkflowDefinition =>
  createAgentWorkflow(
    settings.inputPlaceholder,
    settings.outputFormat,
    createPlaybookNodes(settings.requireReview, approvalMessage),
    settings.outputSchema
  );

export const getPipelineStageForRun = (run: Pick<AgentWorkflowRun, 'status'>): PipelineStageId => {
  switch (run.status) {
    case 'running':
      return 'running';
    case 'waiting_approval':
      return 'review';
    case 'completed':
    case 'rejected':
    case 'failed':
    case 'cancelled':
      return 'done';
    default:
      return 'input';
  }
};

export const getPipelineStageIndex = (stage: PipelineStageId): number => PIPELINE_STAGE_ORDER.indexOf(stage);

/** @deprecated Node canvas mutators — kept for legacy definitions / tests; UI no longer edits free-form nodes. */
export const insertWorkflowNode = (
  nodes: AgentWorkflowNodeDefinition[],
  kind: Exclude<AgentWorkflowNodeKind, 'start' | 'agent' | 'output'>,
  id: string
): AgentWorkflowNodeDefinition[] => {
  const outputIndex = nodes.findIndex((node) => node.kind === 'output');
  const insertAt = outputIndex < 0 ? nodes.length : outputIndex;
  const node: AgentWorkflowNodeDefinition = { id, kind, config: {} };
  return [...nodes.slice(0, insertAt), node, ...nodes.slice(insertAt)];
};

export const updateWorkflowNode = (
  nodes: AgentWorkflowNodeDefinition[],
  id: string,
  patch: Pick<AgentWorkflowNodeDefinition, 'config'>
): AgentWorkflowNodeDefinition[] => nodes.map((node) => (node.id === id ? { ...node, ...patch } : node));

export const moveWorkflowNode = (
  nodes: AgentWorkflowNodeDefinition[],
  id: string,
  direction: -1 | 1
): AgentWorkflowNodeDefinition[] => {
  const index = nodes.findIndex((node) => node.id === id);
  const target = index + direction;
  if (index <= 1 || target <= 1 || target >= nodes.length - 1) return nodes;
  const result = [...nodes];
  [result[index], result[target]] = [result[target], result[index]];
  return result;
};

export const removeWorkflowNode = (nodes: AgentWorkflowNodeDefinition[], id: string): AgentWorkflowNodeDefinition[] =>
  nodes.filter((node) => node.id !== id || ['start', 'agent', 'output'].includes(node.kind));

export type WorkflowNodeIssue = {
  nodeId: string;
  field: 'mcpServerId' | 'toolName' | 'toolArguments' | 'approvalMessage' | 'expression';
};

const hasValidToolArguments = (raw: string | undefined): boolean => {
  if (!raw?.trim()) return true;
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  } catch {
    return false;
  }
};

export const getWorkflowNodeIssues = (
  nodes: AgentWorkflowNodeDefinition[],
  allowedToolIds?: readonly string[]
): WorkflowNodeIssue[] =>
  nodes.flatMap<WorkflowNodeIssue>((node) => {
    if (node.kind === 'tool') {
      const serverId = node.config?.mcp_server_id?.trim() || node.config?.tool_id?.trim();
      const issues: WorkflowNodeIssue[] = [];
      if (!serverId || (allowedToolIds && !allowedToolIds.includes(serverId))) {
        issues.push({ nodeId: node.id, field: 'mcpServerId' });
      }
      if (!node.config?.tool_name?.trim()) {
        issues.push({ nodeId: node.id, field: 'toolName' });
      }
      if (!hasValidToolArguments(node.config?.arguments_json)) {
        issues.push({ nodeId: node.id, field: 'toolArguments' });
      }
      return issues;
    }
    if (node.kind === 'approval' && !node.config?.message?.trim()) {
      return [{ nodeId: node.id, field: 'approvalMessage' as const }];
    }
    if (node.kind === 'condition' && !node.config?.expression?.trim()) {
      return [{ nodeId: node.id, field: 'expression' as const }];
    }
    return [];
  });

export type AgentPublishReadiness = {
  key: 'name' | 'instructions' | 'input' | 'nodes' | 'output';
  ready: boolean;
};

export const hasValidWorkflowOutputSchema = (
  format: AgentWorkflowOutputFormat,
  schema: readonly AgentWorkflowOutputFieldDefinition[]
): boolean => {
  if (format !== 'json') return true;
  if (schema.length > 20) return false;
  const names = new Set<string>();
  return schema.every((field) => {
    const name = field.name;
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(name) || names.has(name)) return false;
    names.add(name);
    return !field.description || [...field.description].length <= 200;
  });
};

/** Required checks are intentionally small so drafts remain flexible. */
export const getAgentPublishReadiness = (values: {
  name: string;
  instructions: string;
  inputPlaceholder: string;
  nodes: AgentWorkflowNodeDefinition[];
  outputFormat?: AgentWorkflowOutputFormat;
  outputSchema?: AgentWorkflowOutputFieldDefinition[];
  allowedToolIds?: readonly string[];
}): AgentPublishReadiness[] => [
  { key: 'name', ready: values.name.trim().length > 0 },
  { key: 'instructions', ready: values.instructions.trim().length > 0 },
  { key: 'input', ready: values.inputPlaceholder.trim().length > 0 },
  { key: 'nodes', ready: getWorkflowNodeIssues(values.nodes, values.allowedToolIds).length === 0 },
  ...(values.outputFormat === undefined
    ? []
    : [
        {
          key: 'output' as const,
          ready: hasValidWorkflowOutputSchema(values.outputFormat, values.outputSchema ?? []),
        },
      ]),
];
