/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import type { IMessageAcpToolCall, IMessageToolGroup } from '@/common/chat/chatLib';
import {
  normalizeAcpToolCall,
  normalizeToolCall,
  normalizeToolGroup,
  pickToolTarget,
} from '@/common/chat/normalizeToolCall';
import type { IMessageToolCall } from '@/common/chat/chatLib';
import { toToolStep, toolStepVerb } from '@/common/chat/toolStep';

describe('3.0 V8 tool step model', () => {
  it('trusts the backend kind first', () => {
    expect(toolStepVerb({ name: 'anything', kind: 'read' })).toBe('read');
    expect(toolStepVerb({ name: 'anything', kind: 'execute' })).toBe('execute');
    expect(toolStepVerb({ name: 'anything', kind: 'move' })).toBe('edit');
    expect(toolStepVerb({ name: 'anything', kind: 'fetch' })).toBe('fetch');
  });

  it('falls back to the tool name', () => {
    expect(toolStepVerb({ name: 'ReadFile' })).toBe('read');
    expect(toolStepVerb({ name: 'run_shell_command' })).toBe('execute');
    expect(toolStepVerb({ name: 'WebSearch' })).toBe('search');
    expect(toolStepVerb({ name: 'WebFetch' })).toBe('fetch');
    expect(toolStepVerb({ name: 'apply_patch' })).toBe('edit');
    expect(toolStepVerb({ name: 'WriteFile' })).toBe('write');
    expect(toolStepVerb({ name: 'mcp__github__list_issues' })).toBe('mcp');
    expect(toolStepVerb({ name: 'github:list_issues' })).toBe('mcp');
    expect(toolStepVerb({ name: 'imageGeneration' })).toBe('other');
  });

  it('shows what the verb acted on, never just the tool id again', () => {
    expect(toToolStep({ name: 'ReadFile', description: 'src/auth.ts' })).toEqual({
      verb: 'read',
      object: 'src/auth.ts',
    });
    expect(toToolStep({ name: 'Write' })).toEqual({ verb: 'write', object: undefined });
    expect(toToolStep({ name: 'rg', kind: 'search', description: 'search' })).toEqual({
      verb: 'search',
      object: undefined,
    });
    expect(toToolStep({ name: 'Image generation', kind: 'execute', description: 'execute' })).toEqual({
      verb: 'execute',
      object: 'Image generation',
    });
    expect(toToolStep({ name: 'imageGeneration', description: 'a cat' })).toEqual({
      verb: 'other',
      label: 'imageGeneration',
      object: 'a cat',
    });
    expect(toToolStep({ name: 'Shell', description: 'npm  test\n --watch' }).object).toBe('npm test --watch');
  });

  it('carries the kind through normalisation', () => {
    const acp = normalizeAcpToolCall({
      id: 'm',
      conversation_id: 'c',
      type: 'acp_tool_call',
      content: {
        update: {
          sessionUpdate: 'tool_call',
          tool_call_id: 't',
          status: 'failed',
          title: 'npm test',
          kind: 'execute',
          rawInput: { command: 'npm test' },
        },
      },
    } as unknown as IMessageAcpToolCall);
    expect(acp?.kind).toBe('execute');
    expect(acp && toToolStep(acp)).toEqual({ verb: 'execute', object: 'npm test' });

    const [exec] = normalizeToolGroup({
      id: 'g',
      conversation_id: 'c',
      type: 'tool_group',
      content: [
        {
          call_id: 'x',
          name: 'Shell',
          description: 'run tests',
          status: 'Error',
          confirmationDetails: { type: 'exec', title: 'Run', command: 'npm test', rootCommand: 'npm' },
        },
      ],
    } as unknown as IMessageToolGroup);
    expect(exec.kind).toBe('execute');
    expect(toToolStep(exec)).toEqual({ verb: 'execute', object: 'npm test' });
  });

  it('reads the target from an aionrs call that has only arguments', () => {
    expect(pickToolTarget({ file_path: 'notes.txt' })).toBe('notes.txt');
    expect(pickToolTarget({ cmd: 'npm test' })).toBe('npm test');
    expect(pickToolTarget({ pattern: 'hello', path: '.' })).toBe('hello');
    expect(pickToolTarget({ pattern: 'TODO', path: 'src' })).toBe('TODO · src');
    expect(pickToolTarget('{"query":"auth"}')).toBe('auth');
    expect(pickToolTarget('not json')).toBeUndefined();
    expect(pickToolTarget({})).toBeUndefined();

    const call = normalizeToolCall({
      id: 'm',
      conversation_id: 'c',
      type: 'tool_call',
      content: { call_id: 'x', name: 'ExecCommand', status: 'error', input: { cmd: 'npm test' } },
    } as unknown as IMessageToolCall);
    expect(call && toToolStep(call)).toEqual({ verb: 'execute', object: 'npm test' });

    // aionrs keeps an execution envelope in `description`; the line ignores it.
    const enveloped = normalizeToolCall({
      id: 'm2',
      conversation_id: 'c',
      type: 'tool_call',
      content: {
        call_id: 'y',
        name: 'Grep',
        status: 'completed',
        args: { pattern: 'hello', path: '.' },
        input: { pattern: 'hello', path: '.' },
        description: '{"execution_id":"tool_exec_1","phase":"finalize"}',
      },
    } as unknown as IMessageToolCall);
    expect(enveloped?.description).toBeUndefined();
    expect(enveloped && toToolStep(enveloped)).toEqual({ verb: 'search', object: 'hello' });
  });
});
