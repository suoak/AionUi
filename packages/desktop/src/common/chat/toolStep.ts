/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import type { NormalizedToolCall } from './normalizeToolCall';

/**
 * 3.0 V8: what a tool call did, as a verb the message stream can show on one
 * compact line (「读取 src/auth.ts」, 「运行 npm test · 失败」).
 */
export type ToolStepVerb =
  | 'read'
  | 'edit'
  | 'write'
  | 'delete'
  | 'execute'
  | 'search'
  | 'fetch'
  | 'think'
  | 'mcp'
  | 'other';

export type ToolStep = {
  verb: ToolStepVerb;
  /** What the verb acts on (path, command, pattern, URL); absent when unknown. */
  object?: string;
  /** For `other`, the tool's own name stands in for the verb. */
  label?: string;
};

const KIND_TO_VERB: Record<string, ToolStepVerb> = {
  read: 'read',
  edit: 'edit',
  move: 'edit',
  write: 'write',
  delete: 'delete',
  execute: 'execute',
  search: 'search',
  grep: 'search',
  glob: 'search',
  fetch: 'fetch',
  think: 'think',
  mcp: 'mcp',
};

// Checked in order: a token from an earlier group wins (WebSearch is a search,
// not a fetch; run_shell_command runs rather than reads).
const NAME_TOKENS: Array<[ToolStepVerb, ReadonlySet<string>]> = [
  ['search', new Set(['grep', 'glob', 'search', 'find', 'rg'])],
  ['execute', new Set(['shell', 'bash', 'exec', 'execute', 'command', 'terminal', 'run', 'sh', 'powershell'])],
  ['edit', new Set(['edit', 'multiedit', 'replace', 'patch', 'apply', 'str'])],
  ['write', new Set(['write', 'create', 'save'])],
  ['delete', new Set(['delete', 'remove', 'rm', 'unlink'])],
  ['read', new Set(['read', 'view', 'cat', 'ls', 'list'])],
  ['fetch', new Set(['fetch', 'web', 'http', 'url', 'browse', 'browser', 'download'])],
  ['think', new Set(['think', 'thinking'])],
];

const nameTokens = (name: string): string[] =>
  name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

export function toolStepVerb(item: Pick<NormalizedToolCall, 'name' | 'kind'>): ToolStepVerb {
  const fromKind = item.kind ? KIND_TO_VERB[item.kind] : undefined;
  if (fromKind) return fromKind;
  const name = item.name ?? '';
  if (name.startsWith('mcp__') || /^[\w-]+:[\w-]+$/.test(name)) return 'mcp';
  const tokens = nameTokens(name);
  for (const [verb, set] of NAME_TOKENS) {
    if (tokens.some((token) => set.has(token))) return verb;
  }
  return 'other';
}

const oneLine = (value: string): string => value.replace(/\s+/g, ' ').trim();

export function toToolStep(item: Pick<NormalizedToolCall, 'name' | 'kind' | 'description' | 'target'>): ToolStep {
  const verb = toolStepVerb(item);
  const name = oneLine(item.name ?? '');
  const description = item.description ? oneLine(item.description) : item.target ? oneLine(item.target) : '';
  // A description that only repeats the kind or the name says nothing new.
  const usefulDescription = description && description !== name && description !== item.kind ? description : '';
  if (verb === 'other') {
    return { verb, label: name || undefined, object: usefulDescription || undefined };
  }
  // A bare tool id (Write, ReadFile, rg) only repeats the verb; a titled call
  // ("Image generation", "Read src/a.ts") says what it acted on.
  const titledName = /\s|[/\\`.]/.test(name) ? name : '';
  return { verb, object: usefulDescription || titledName || undefined };
}
