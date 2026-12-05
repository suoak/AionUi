/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';

import {
  buildMentionChips,
  removeMentionChip,
  resolveSendControl,
  resolveSubmitIntent,
  runtimeSummary,
} from '@/renderer/components/composer/composerModel';
import { shouldUseUnifiedComposer } from '@/renderer/components/composer/composerSetting';

describe('resolveSendControl', () => {
  it('shows send when idle, whatever is typed', () => {
    expect(resolveSendControl({ running: false, hasDraft: false, canInterject: true })).toEqual({ kind: 'send' });
    expect(resolveSendControl({ running: false, hasDraft: true, canInterject: false })).toEqual({ kind: 'send' });
  });

  it('turns into stop during a run with nothing typed', () => {
    expect(resolveSendControl({ running: true, hasDraft: false, canInterject: true })).toEqual({ kind: 'stop' });
  });

  it('splits into queue / send now once the user typed more during a run', () => {
    expect(resolveSendControl({ running: true, hasDraft: true, canInterject: true })).toEqual({
      kind: 'split',
      canInterject: true,
    });
    expect(resolveSendControl({ running: true, hasDraft: true, canInterject: false })).toEqual({
      kind: 'split',
      canInterject: false,
    });
  });
});

describe('resolveSubmitIntent', () => {
  it('sends when idle', () => {
    expect(resolveSubmitIntent({ busy: false, supportsMidturnDelivery: false })).toBe('send');
  });
  it('sends mid-turn to agents that accept it', () => {
    expect(resolveSubmitIntent({ busy: true, supportsMidturnDelivery: true })).toBe('send');
  });
  it('queues mid-turn for agents that cannot take a message', () => {
    expect(resolveSubmitIntent({ busy: true, supportsMidturnDelivery: false })).toBe('queue');
  });
});

describe('mention chips', () => {
  const atPath = [
    '/repo/src/auth.ts',
    { path: '/repo/docs', name: 'docs', isFile: false },
    '/repo/src/auth.ts',
    { path: '/repo/a.md', name: '', isFile: true },
  ];
  const sessions = [{ id: 'abcdef1234567' }, { id: 'known' }];
  const name = (id: string) => (id === 'known' ? 'Release notes' : undefined);

  it('builds one chip per reference in pick order, deduped', () => {
    const chips = buildMentionChips(atPath, sessions, name);
    expect(chips.map((chip) => [chip.kind, chip.label])).toEqual([
      ['file', 'auth.ts'],
      ['folder', 'docs'],
      ['file', 'a.md'],
      ['session', 'abcdef12'],
      ['session', 'Release notes'],
    ]);
  });

  it('removes exactly the reference behind a chip', () => {
    const chips = buildMentionChips(atPath, sessions, name);
    const withoutDocs = removeMentionChip(chips[1], atPath, sessions);
    expect(withoutDocs.atPath).toHaveLength(3);
    expect(withoutDocs.sessions).toEqual(sessions);
    const withoutSession = removeMentionChip(chips[4], atPath, sessions);
    expect(withoutSession.sessions).toEqual([{ id: 'abcdef1234567' }]);
    expect(withoutSession.atPath).toHaveLength(4);
  });
});

describe('runtimeSummary', () => {
  it('joins only the parts the agent reports', () => {
    expect(runtimeSummary(['GPT-5', null, ' ', 'Ask'])).toBe('GPT-5 · Ask');
    expect(runtimeSummary([undefined])).toBe('');
  });
});

describe('shouldUseUnifiedComposer', () => {
  it('is off unless the preview setting is on', () => {
    expect(shouldUseUnifiedComposer({ enabled: false, team: false, isMobile: false })).toBe(false);
    expect(shouldUseUnifiedComposer({ enabled: true, team: false, isMobile: false })).toBe(true);
  });
  it('keeps team columns and mobile on the existing send box', () => {
    expect(shouldUseUnifiedComposer({ enabled: true, team: true, isMobile: false })).toBe(false);
    expect(shouldUseUnifiedComposer({ enabled: true, team: false, isMobile: true })).toBe(false);
  });
});
