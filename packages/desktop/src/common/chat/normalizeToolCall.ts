import type { IMessageAcpToolCall, IMessageToolCall, IMessageToolGroup } from './chatLib';
import { getAcpImagePath } from './acpToolCallOutput';
import { parseRetainedToolOutput, type RetainedToolOutput } from './retainedToolOutput';

export type NormalizedToolStatus = 'pending' | 'running' | 'completed' | 'error' | 'canceled';

export interface NormalizedToolCall {
  key: string;
  name: string;
  status: NormalizedToolStatus;
  description?: string;
  /** What kind of action this is when the backend says (ACP kind, or a Gemini confirmation type). */
  kind?: string;
  /** The main argument (path, command, pattern, URL) when the call has no description. */
  target?: string;
  input?: string;
  output?: string;
  truncated?: boolean;
  messageId?: string;
  conversationId?: string;
  imagePath?: string;
  /** Present when AionCore spilled the full tool body to retained storage. */
  retainedOutput?: RetainedToolOutput;
  outcomeUnconfirmed?: true;
}

const TOOL_PREVIEW_FIELD_LIMIT = 8 * 1024;
const TOOL_GROUP_PREVIEW_BUDGET = 256 * 1024;
const TOOL_PREVIEW_TRUNCATED_MARKER = '\n...[truncated]';

const formatValue = (value: unknown): string => {
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
};

// ===== tool_group → NormalizedToolCall[] =====

function normalizeToolGroupStatus(status: string): NormalizedToolStatus {
  switch (status) {
    case 'Success':
      return 'completed';
    case 'Error':
      return 'error';
    case 'Canceled':
      return 'canceled';
    case 'Pending':
      return 'pending';
    case 'Executing':
    case 'Confirming':
    default:
      return 'running';
  }
}

const getResultDisplayText = (
  result_display: IMessageToolGroup['content'][0]['result_display']
): string | undefined => {
  if (!result_display) return undefined;
  if (typeof result_display === 'string') return result_display;
  if ('file_diff' in result_display) return result_display.file_diff;
  if ('img_url' in result_display) return result_display.relative_path || result_display.img_url;
  return undefined;
};

export function normalizeToolGroup(message: IMessageToolGroup): NormalizedToolCall[] {
  if (!Array.isArray(message.content)) return [];
  return message.content.map(
    ({ name, call_id, description, confirmationDetails, status, result_display, recovery_outcome }) => {
      let desc = typeof description === 'string' ? description.slice(0, 100) : '';
      const type = confirmationDetails?.type;
      if (type === 'edit') desc = confirmationDetails.file_name;
      if (type === 'exec') desc = confirmationDetails.command;
      if (type === 'info') desc = confirmationDetails.urls?.join(';') || confirmationDetails.title;
      if (type === 'mcp') desc = confirmationDetails.server_name + ':' + confirmationDetails.tool_name;

      const kind =
        type === 'edit'
          ? 'edit'
          : type === 'exec'
            ? 'execute'
            : type === 'info'
              ? 'fetch'
              : type === 'mcp'
                ? 'mcp'
                : undefined;

      let input: string | undefined;
      if (confirmationDetails) {
        const { title: _title, type: _type, ...rest } = confirmationDetails;
        if (Object.keys(rest).length) input = formatValue(rest);
      } else if (description) {
        input = description;
      }

      return {
        key: call_id,
        name,
        status: normalizeToolGroupStatus(status),
        ...(status === 'Canceled' && recovery_outcome === 'unconfirmed' && { outcomeUnconfirmed: true as const }),
        description: desc,
        ...(kind && { kind }),
        input,
        output: getResultDisplayText(result_display),
      };
    }
  );
}

// ===== acp_tool_call → NormalizedToolCall =====

function normalizeAcpStatus(status: string): NormalizedToolStatus {
  switch (status) {
    case 'completed':
      return 'completed';
    case 'failed':
      return 'error';
    case 'in_progress':
      return 'running';
    case 'pending':
    default:
      return 'pending';
  }
}

const buildParamSummary = (kind: string, rawInput?: Record<string, unknown>): string | undefined => {
  if (!rawInput) return undefined;

  if (kind === 'read' || kind === 'edit') {
    return (rawInput.file_path as string) || (rawInput.path as string) || (rawInput.file_name as string);
  }
  if (kind === 'execute') {
    return rawInput.command as string;
  }
  if (kind === 'search' || kind === 'grep') {
    const parts: string[] = [];
    if (rawInput.pattern) parts.push(`"${rawInput.pattern}"`);
    if (rawInput.path) parts.push(`in ${rawInput.path}`);
    else if (rawInput.glob) parts.push(`in ${rawInput.glob}`);
    return parts.length > 0 ? parts.join(' ') : undefined;
  }
  if (kind === 'glob') {
    const parts: string[] = [];
    if (rawInput.pattern) parts.push(`${rawInput.pattern}`);
    if (rawInput.path) parts.push(`in ${rawInput.path}`);
    return parts.length > 0 ? parts.join(' ') : undefined;
  }
  if (kind === 'write') {
    return (rawInput.file_path as string) || (rawInput.path as string);
  }

  for (const key of ['file_path', 'command', 'path', 'pattern', 'query', 'url']) {
    if (rawInput[key] && typeof rawInput[key] === 'string') return rawInput[key] as string;
  }
  return undefined;
};

type AcpToolCallUpdateCompat = IMessageAcpToolCall['content']['update'] & {
  session_update?: string;
  raw_input?: Record<string, unknown>;
};

type AcpToolCallContentCompat = IMessageAcpToolCall['content'] & {
  _compact?: {
    truncated?: boolean;
    original_size?: number;
    preview_chars?: number;
  };
  update?: AcpToolCallUpdateCompat;
};

export function normalizeAcpToolCall(message: IMessageAcpToolCall): NormalizedToolCall | undefined {
  const content = message.content as AcpToolCallContentCompat | undefined;
  const update = content?.update;
  if (!update) return undefined;

  const rawInput = update.rawInput ?? update.raw_input;
  const input = rawInput ? formatValue(rawInput) : undefined;

  let output: string | undefined;
  if (Array.isArray(update.content) && update.content.length) {
    output = update.content
      .map((item) => {
        if (typeof item !== 'object' || item === null) return '';
        if (item.type === 'content' && item.content?.text) return item.content.text;
        if (item.type === 'diff' && 'path' in item) return `[diff] ${item.path}`;
        return '';
      })
      .filter(Boolean)
      .join('\n');
  }

  // Prefer content-text spill envelopes; fall back to raw_output spill object.
  const retainedFromContent = parseRetainedToolOutput(output);
  const retainedFromRaw = parseRetainedToolOutput(
    (update as { raw_output?: unknown; rawOutput?: unknown }).raw_output ??
      (update as { rawOutput?: unknown }).rawOutput
  );
  const retainedOutput = retainedFromContent ?? retainedFromRaw;
  if (retainedOutput) {
    output = retainedOutput.preview;
  }

  const keyParam = buildParamSummary(update.kind, rawInput);

  return {
    key: update.tool_call_id,
    name: update.title,
    status: normalizeAcpStatus(update.status),
    description: keyParam || (rawInput?.command as string) || update.kind,
    ...(update.kind && { kind: update.kind }),
    input,
    output,
    truncated: content?._compact?.truncated === true || Boolean(retainedOutput),
    messageId: message.id,
    conversationId: message.conversation_id,
    imagePath: getAcpImagePath(update),
    retainedOutput: retainedOutput ?? undefined,
  };
}

// ===== tool_call → NormalizedToolCall =====

const TARGET_KEYS = ['file_path', 'path', 'cmd', 'command', 'pattern', 'query', 'url', 'skill'] as const;

/** The argument a reader cares about: what file, command, pattern or URL the call acted on. */
export const pickToolTarget = (args: unknown): string | undefined => {
  let value: unknown = args;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return undefined;
    }
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const pattern = typeof record.pattern === 'string' ? record.pattern : undefined;
  const path = typeof record.path === 'string' ? record.path : undefined;
  // A search reads best as 「pattern in path」.
  if (pattern && !record.file_path) return path && path !== '.' ? `${pattern} · ${path}` : pattern;
  for (const key of TARGET_KEYS) {
    const candidate = record[key];
    if (typeof candidate === 'string' && candidate.trim()) return candidate.slice(0, 300);
  }
  return undefined;
};

const LOCAL_IMAGE_PATH_RE = /\.(?:png|jpe?g|webp|gif)$/i;

const getToolCallImagePath = (name: string, output?: string): string | undefined => {
  if (name !== 'imageGeneration' || !output) return undefined;
  const path = output.trim();
  const isAbsoluteLocalPath = /^[A-Za-z]:[\\/]/.test(path) || path.startsWith('\\\\') || path.startsWith('/');
  return isAbsoluteLocalPath && LOCAL_IMAGE_PATH_RE.test(path) ? path : undefined;
};

function normalizeToolCallStatus(status?: string): NormalizedToolStatus {
  switch (status) {
    case 'completed':
      return 'completed';
    case 'error':
      return 'error';
    case 'running':
      return 'running';
    case 'canceled':
      return 'canceled';
    default:
      return 'pending';
  }
}

// aionrs stores its execution envelope ({"execution_id":…,"phase":…}) in
// `description`; that is bookkeeping, not something to show a reader.
const isJsonEnvelope = (value: string): boolean => {
  const trimmed = value.trim();
  if (!trimmed.startsWith('{')) return false;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return typeof parsed === 'object' && parsed !== null;
  } catch {
    return false;
  }
};

export function normalizeToolCall(message: IMessageToolCall): NormalizedToolCall | undefined {
  const { call_id, name, status, input, output, args } = message.content;
  const description =
    message.content.description && !isJsonEnvelope(message.content.description)
      ? message.content.description
      : undefined;
  if (!call_id) return undefined;

  const displayInput = input
    ? formatValue(input)
    : args && Object.keys(args).length > 0
      ? formatValue(args)
      : undefined;

  const retainedOutput = parseRetainedToolOutput(output) ?? undefined;
  const displayOutput = retainedOutput?.preview ?? output;

  return {
    key: call_id,
    name,
    status: normalizeToolCallStatus(status),
    ...(status === 'canceled' && message.content.recovery_outcome === 'unconfirmed' && { outcomeUnconfirmed: true }),
    description: description || undefined,
    ...(!description && { target: pickToolTarget(input ?? args) }),
    input: displayInput,
    output: displayOutput,
    truncated: Boolean(retainedOutput),
    messageId: message.id,
    conversationId: message.conversation_id,
    imagePath: getToolCallImagePath(name, displayOutput),
    retainedOutput,
  };
}

// ===== Unified entry =====

export type ToolMessage = IMessageToolGroup | IMessageAcpToolCall | IMessageToolCall;

const truncatePreviewText = (value: string, maxLength: number): string => {
  if (value.length <= maxLength) return value;
  const bodyLength = Math.max(0, maxLength - TOOL_PREVIEW_TRUNCATED_MARKER.length);
  let end = bodyLength;
  const lastCodeUnit = value.charCodeAt(end - 1);
  if (lastCodeUnit >= 0xd800 && lastCodeUnit <= 0xdbff) end -= 1;
  return `${value.slice(0, end)}${TOOL_PREVIEW_TRUNCATED_MARKER}`;
};

const applyToolGroupPreviewBudget = (items: NormalizedToolCall[]): NormalizedToolCall[] => {
  let remaining = TOOL_GROUP_PREVIEW_BUDGET;
  return items.map((item) => {
    let truncated = item.truncated === true;
    const consume = (value?: string): string | undefined => {
      if (!value) return value;
      const fieldPreview = truncatePreviewText(value, TOOL_PREVIEW_FIELD_LIMIT);
      if (fieldPreview.length < value.length) truncated = true;
      if (fieldPreview.length <= remaining) {
        remaining -= fieldPreview.length;
        return fieldPreview;
      }
      truncated = true;
      if (remaining <= TOOL_PREVIEW_TRUNCATED_MARKER.length) {
        remaining = 0;
        return undefined;
      }
      const preview = truncatePreviewText(fieldPreview, remaining);
      remaining -= preview.length;
      return preview;
    };

    const description = consume(item.description);
    const input = consume(item.input);
    const output = consume(item.output);
    return {
      ...item,
      description,
      input,
      output,
      truncated,
    };
  });
};

export function normalizeToolMessages(messages: ToolMessage[]): NormalizedToolCall[] {
  const normalized = messages
    .flatMap((m) => {
      if (m.type === 'tool_group') return normalizeToolGroup(m);
      if (m.type === 'acp_tool_call') return normalizeAcpToolCall(m);
      if (m.type === 'tool_call') return normalizeToolCall(m);
      return undefined;
    })
    .filter((item): item is NormalizedToolCall => item !== undefined);
  return applyToolGroupPreviewBudget(normalized);
}

export function hasRunningToolMessages(messages: ToolMessage[]): boolean {
  return messages.some((m) => {
    if (m.type === 'tool_group') {
      return Array.isArray(m.content) && m.content.some((t) => normalizeToolGroupStatus(t.status) === 'running');
    }
    if (m.type === 'acp_tool_call') {
      return m.content?.update && normalizeAcpStatus(m.content.update.status) === 'running';
    }
    if (m.type === 'tool_call') {
      return normalizeToolCallStatus(m.content?.status) === 'running';
    }
    return false;
  });
}
