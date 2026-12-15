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

export type PipelineRunStageState =
  | 'pending'
  | 'active'
  | 'waiting'
  | 'completed'
  | 'skipped'
  | 'failed'
  | 'rejected'
  | 'cancelled';

export type PipelineRunStage = { stage: PipelineStageId; state: PipelineRunStageState };

type RunForPipeline = Pick<AgentWorkflowRun, 'status' | 'nodes' | 'current_node_index'>;

const EXECUTION_KINDS: ReadonlySet<string> = new Set(['agent', 'tool', 'condition']);

/**
 * Maps a run onto the four pipeline stages (input, running, review, done) for the run history.
 * Works for simple playbooks and for legacy definitions with tool or condition steps.
 */
export const getPipelineStagesForRun = (run: RunForPipeline): PipelineRunStage[] => {
  const nodes = run.nodes ?? [];
  const execution = nodes.filter((node) => EXECUTION_KINDS.has(node.kind));
  const approvals = nodes.filter((node) => node.kind === 'approval');
  const start = nodes.find((node) => node.kind === 'start');
  const current = nodes[run.current_node_index];
  const hasReview = approvals.length > 0;

  const input: PipelineRunStageState = start && start.status === 'pending' ? 'active' : 'completed';

  let running: PipelineRunStageState;
  if (execution.some((node) => node.status === 'failed')) running = 'failed';
  else if (execution.some((node) => node.status === 'running')) running = 'active';
  else if (execution.length > 0 && execution.every((node) => node.status === 'completed' || node.status === 'skipped'))
    running = 'completed';
  else if (execution.some((node) => node.status === 'cancelled')) running = 'cancelled';
  else running = run.status === 'cancelled' ? 'cancelled' : 'pending';

  let review: PipelineRunStageState;
  if (!hasReview) review = 'skipped';
  else if (approvals.some((node) => node.status === 'rejected')) review = 'rejected';
  else if (approvals.some((node) => node.status === 'waiting_approval')) review = 'waiting';
  else if (approvals.every((node) => node.status === 'completed')) review = 'completed';
  else if (approvals.some((node) => node.status === 'cancelled')) review = 'cancelled';
  else review = 'pending';

  let done: PipelineRunStageState;
  if (run.status === 'completed') done = 'completed';
  else if (run.status === 'failed') done = 'failed';
  else if (run.status === 'rejected') done = 'rejected';
  else if (run.status === 'cancelled') done = 'cancelled';
  else done = 'pending';

  // A run cancelled before execution finished stops at the stage it reached.
  if (run.status === 'cancelled' && current && EXECUTION_KINDS.has(current.kind) && running !== 'completed') {
    running = 'cancelled';
  }
  return [
    { stage: 'input', state: input },
    { stage: 'running', state: running },
    { stage: 'review', state: review },
    { stage: 'done', state: done },
  ];
};

const READABLE_OUTPUT_KEYS = ['content', 'text', 'result', 'message', 'output'] as const;
const OUTPUT_METADATA_KEYS: ReadonlySet<string> = new Set(['conversation_id', 'turn_id', 'execution_id', 'message_id']);

/** Strip local-provider wrappers and collapse clearly duplicated filler words for the default view. */
export const presentWorkflowOutputText = (raw: string): string => {
  let text = raw.trim();
  if (!text) return text;
  text = text.replace(/^Local test endpoint reply to:\s*/i, '');
  // Collapse a single word/token repeated many times (e.g. "counting counting …").
  text = text.replace(
    /(?:^|[\s.])((?:[A-Za-z\u4e00-\u9fff]{2,}|[A-Za-z]{3,}))(?:\s+\1){4,}(?=$|[\s.])/g,
    (match, word) => {
      const prefix = match.startsWith(' ') || match.startsWith('.') ? match[0] : '';
      const count = match
        .trim()
        .split(/\s+/)
        .filter((part) => part === word).length;
      return `${prefix}${word} ×${count}`;
    }
  );
  // Drop a trailing collapsed filler block the local stub appends after the real reply.
  text = text.replace(/\s*\.\s+\S+\s*×\d+\s*$/, '');
  return text.trim();
};

export const getReadableWorkflowOutput = (output: unknown): string | undefined => {
  if (output === undefined || output === null) return undefined;
  if (typeof output === 'string') return output.trim() ? presentWorkflowOutputText(output) : undefined;
  if (typeof output === 'number' || typeof output === 'boolean') return String(output);
  if (Array.isArray(output)) return output.length ? JSON.stringify(output, null, 2) : undefined;
  if (typeof output === 'object') {
    const record = output as Record<string, unknown>;
    for (const key of READABLE_OUTPUT_KEYS) {
      const value = record[key];
      if (typeof value === 'string' && value.trim()) return presentWorkflowOutputText(value);
    }
    const rest = Object.fromEntries(Object.entries(record).filter(([key]) => !OUTPUT_METADATA_KEYS.has(key)));
    if ('decision' in rest && Object.keys(rest).every((key) => key === 'decision' || key === 'comment')) {
      return undefined;
    }
    return Object.keys(rest).length ? JSON.stringify(rest, null, 2) : undefined;
  }
  return undefined;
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
