/**
 * @license
 * Copyright 2026 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */
import { act, render, screen, fireEvent } from '@testing-library/react';
import React, { useEffect, type PropsWithChildren } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { transformMessage, type IConfirmation, type TMessage } from '@/common/chat/chatLib';
import type { IResponseMessage } from '@/common/adapter/ipcBridge';
import MessageAcpPermission from '@/renderer/pages/conversation/Messages/acp/MessageAcpPermission';
import {
  MessageListProvider,
  buildMessageIndex,
  composeMessageWithIndex,
  useMergeLiveMessage,
  useMessageList,
} from '@/renderer/pages/conversation/Messages/hooks';
import {
  buildPendingConfirmationMessage,
  hasPermissionMessageForCallId,
  reconcilePendingConfirmations,
  removePermissionMessage,
  usePendingConfirmationsRecovery,
} from '@/renderer/pages/conversation/Messages/usePendingConfirmationsRecovery';

const events = vi.hoisted(() => {
  // oxlint-disable-next-line unicorn/consistent-function-scoping -- vi.mock factories run before module initialization.
  const channel = <T,>() => {
    const listeners = new Set<(event: T) => void>();
    return {
      on(callback: (event: T) => void) {
        listeners.add(callback);
        return () => listeners.delete(callback);
      },
      emit(event: T) {
        listeners.forEach((listener) => listener(event));
      },
    };
  };
  return {
    stream: channel<import('@/common/adapter/ipcBridge').IResponseMessage>(),
    remove: channel<{ conversation_id: string; id: string }>(),
    reconnect: channel<undefined>(),
    resumed: channel<undefined>(),
    list: vi.fn(),
    confirm: vi.fn(),
  };
});

vi.mock('@/common', () => ({
  ipcBridge: {
    conversation: {
      responseStream: events.stream,
      confirmation: { list: { invoke: events.list }, remove: events.remove },
    },
    realtime: { reconnected: events.reconnect, resumeComplete: events.resumed },
  },
}));
vi.mock('@/common/adapter/ipcBridge', () => ({
  conversation: { confirmMessage: { invoke: events.confirm } },
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const pending: IConfirmation<string> = {
  id: 'tool-1',
  call_id: 'tool-1',
  title: 'Confirm the fixture',
  description: 'Read a synthetic note',
  command_type: 'read',
  options: [
    { label: 'Allow once', value: 'opaque-allow', params: { acp_kind: 'allow_once' } },
    { label: 'Decline', value: 'opaque-no', params: { acp_kind: 'reject_once' } },
  ],
};
const push: IResponseMessage = {
  type: 'acp_permission',
  msg_id: 'turn-1',
  conversation_id: 'conv-1',
  data: {
    session_id: 'session-1',
    tool_call: { tool_call_id: 'tool-1', title: pending.title, kind: 'read' },
    options: pending.options.map(({ value, label, params }) => ({
      option_id: value,
      name: label,
      kind: params?.acp_kind,
    })),
  },
};
const empty: TMessage[] = [];
const Wrapper = ({ children }: PropsWithChildren) => (
  <MessageListProvider value={empty}>{children}</MessageListProvider>
);
const Harness = ({ id }: { id: string }) => {
  usePendingConfirmationsRecovery(id);
  const merge = useMergeLiveMessage();
  const messages = useMessageList();
  useEffect(
    () =>
      events.stream.on((message) => {
        if (message.conversation_id === id) merge(transformMessage(message));
      }),
    [id, merge]
  );
  return messages.map((message) =>
    message.type === 'acp_permission' ? <MessageAcpPermission key={message.id} message={message} /> : null
  );
};
const App = ({ id = 'conv-1' }: { id?: string }) => (
  <Wrapper>
    <Harness id={id} />
  </Wrapper>
);
const approval = () => screen.queryAllByTestId('message-acp-permission-card');
const waitSnapshot = () => {
  let resolve!: (value: IConfirmation<string>[]) => void;
  events.list.mockImplementationOnce(
    () =>
      new Promise<IConfirmation<string>[]>((done) => {
        resolve = done;
      })
  );
  return async (rows: IConfirmation<string>[]) => act(async () => resolve(rows));
};

describe('pending approvals through reconnect and replay', () => {
  beforeEach(() => {
    events.list.mockReset().mockResolvedValue([]);
    events.confirm.mockReset().mockResolvedValue(undefined);
  });

  it('rehydrates a missed request, merges its replay, and sends the opaque ID once only on click', async () => {
    render(<App />);
    await act(async () => {});
    events.list.mockResolvedValue([pending]);
    await act(async () => events.reconnect.emit(undefined));
    expect(approval()).toHaveLength(1);
    await act(async () => events.stream.emit(push));
    expect(approval()).toHaveLength(1);
    expect(events.confirm).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(screen.getByTestId('message-acp-permission-option-opaque-allow')));
    expect(events.confirm).toHaveBeenCalledExactlyOnceWith({
      confirm_key: 'opaque-allow',
      call_id: 'tool-1',
      conversation_id: 'conv-1',
      msg_id: 'confirmation:tool-1',
    });
    await act(async () => events.remove.emit({ conversation_id: 'conv-1', id: 'tool-1' }));
    expect(approval()).toHaveLength(0);
  });

  it('lets live removal win over a delayed REST response and ignores other conversations', async () => {
    const resolve = waitSnapshot();
    render(<App />);
    await act(async () => events.stream.emit(push));
    expect(approval()).toHaveLength(1);
    await act(async () => events.remove.emit({ conversation_id: 'conv-2', id: 'tool-1' }));
    expect(approval()).toHaveLength(1);
    await act(async () => events.remove.emit({ conversation_id: 'conv-1', id: 'tool-1' }));
    await resolve([pending]);
    expect(approval()).toHaveLength(0);
    expect(events.confirm).not.toHaveBeenCalled();
  });

  it('preserves a newer incoming approval but removes it if replay finishes with no pending request', async () => {
    const resolve = waitSnapshot();
    render(<App />);
    await act(async () => events.stream.emit(push));
    await resolve([]);
    expect(approval()).toHaveLength(1);
    await act(async () => events.resumed.emit(undefined));
    expect(approval()).toHaveLength(0);
  });

  it('ignores superseded reads and late results after switching conversations', async () => {
    const outdated = waitSnapshot();
    const view = render(<App />);
    const interrupted = waitSnapshot();
    await act(async () => events.reconnect.emit(undefined));
    await outdated([pending]);
    expect(approval()).toHaveLength(0);
    view.rerender(<App id='conv-2' />);
    await interrupted([pending]);
    expect(approval()).toHaveLength(0);
  });

  it('does not let a same-tick removal overtake a live frame', async () => {
    render(<App />);
    await act(async () => {});
    await act(async () => {
      events.stream.emit(push);
      events.remove.emit({ conversation_id: 'conv-1', id: 'tool-1' });
    });
    expect(approval()).toHaveLength(0);
  });
});

const confirmation: IConfirmation<string> = {
  id: 'tool-1',
  call_id: 'tool-1',
  title: 'Write file',
  description: 'Write /tmp/current_time.txt',
  command_type: 'edit',
  options: [{ label: 'Allow', value: 'allow_once' }],
};

describe('pending confirmations recovery', () => {
  it('builds a permission message with stable msg_id from confirmation id', () => {
    const message = buildPendingConfirmationMessage('conv-1', confirmation);

    expect(message.type).toBe('permission');
    expect(message.conversation_id).toBe('conv-1');
    expect(message.msg_id).toBe('confirmation:tool-1');
    expect(message.type === 'permission' && message.content.call_id).toBe('tool-1');
  });

  it('detects existing permission messages by call_id', () => {
    const list = [buildPendingConfirmationMessage('conv-1', confirmation)];

    expect(hasPermissionMessageForCallId(list, 'tool-1')).toBe(true);
    expect(hasPermissionMessageForCallId(list, 'tool-2')).toBe(false);
  });

  it('removes recovered permission messages by confirmation id or call_id', () => {
    const list = [
      buildPendingConfirmationMessage('conv-1', confirmation),
      { id: 'text-1', type: 'text', conversation_id: 'conv-1', content: { content: 'hello' } },
    ] as TMessage[];

    const result = removePermissionMessage(list, { id: 'tool-1', call_id: 'tool-1' });

    expect(result).toHaveLength(1);
    expect(result[0].type).toBe('text');
  });
});

const typed: IConfirmation<string> = {
  ...confirmation,
  options: [
    { label: 'First', value: 'reject_once', params: { acp_kind: 'allow_once' } },
    { label: 'Second', value: 'allow_once', params: { acp_kind: 'reject_once' } },
  ],
};
const recover = (list: TMessage[], snapshot: IConfirmation<unknown>[]) =>
  reconcilePendingConfirmations(list, 'conv-1', snapshot, new Set(), new Set());

it('builds typed ACP options without inferring intent from IDs or text', () => {
  const [message] = recover([], [typed]);
  expect(message).toMatchObject({
    type: 'acp_permission',
    content: {
      tool_call: { tool_call_id: 'tool-1', raw_input: { description: confirmation.description } },
      options: [
        { option_id: 'reject_once', name: 'First', kind: 'allow_once' },
        { option_id: 'allow_once', name: 'Second', kind: 'reject_once' },
      ],
    },
  });
});

it('never renders a selectable typed option with missing or invalid metadata', () => {
  const [message] = recover(
    [],
    [
      {
        ...typed,
        options: [
          { value: 'allow_once', label: 'Looks valid', params: { acp_kind: 'unknown' } },
          { value: '', label: 'Missing ID', params: { acp_kind: 'allow_once' } },
          { value: 'allow_always', label: 'No metadata' },
        ],
      },
    ]
  );
  expect(message).toMatchObject({ type: 'acp_permission', content: { options: [] } });
});

it('still recovers questions on the dedicated ask route', () => {
  const [message] = recover(
    [],
    [
      {
        ...typed,
        questions: [{ question: 'Pick one', options: [{ label: 'A' }] }] as IConfirmation['questions'],
      },
    ]
  );
  expect(message).toMatchObject({ type: 'ask', content: { request_id: 'tool-1' } });
});

it('merges live and REST in both orders without losing details or adjacent chat', () => {
  const recovered = buildPendingConfirmationMessage('conv-1', typed);
  if (recovered.type !== 'acp_permission') throw new Error('Expected typed recovery');
  const chat: TMessage = {
    id: 'text',
    msg_id: 'turn',
    type: 'text',
    position: 'left',
    conversation_id: 'conv-1',
    content: { content: 'unchanged' },
  };
  const live = {
    ...recovered,
    id: 'live',
    msg_id: 'turn',
    content: {
      ...recovered.content,
      tool_call: { ...recovered.content.tool_call, raw_input: { command: 'read-only fixture' } },
    },
  };
  const second = {
    ...live,
    id: 'live-2',
    content: { ...live.content, tool_call: { ...live.content.tool_call, tool_call_id: 'tool-2' } },
  };
  const mergeLive = (list: TMessage[], message: TMessage) =>
    composeMessageWithIndex(message, list, buildMessageIndex(list));
  expect(recover([chat, live], [typed])).toEqual([chat, live]);
  const merged = mergeLive([chat, recovered], live);
  expect(merged).toEqual([chat, { ...live, id: recovered.id }]);
  expect(mergeLive(merged, second)).toEqual([...merged, second]);
  const chatEdit: TMessage = { ...chat, content: { content: 'updated' } };
  expect(mergeLive(merged, chatEdit)).toEqual([chat, merged[1], chatEdit]);
  expect(removePermissionMessage(merged, { id: 'tool-1', conversation_id: 'conv-1' })).toEqual([chat]);
});

it('preserves other conversations and a newer push but does not resurrect a removed request', () => {
  const other = buildPendingConfirmationMessage('conv-2', typed);
  const live = buildPendingConfirmationMessage('conv-1', { ...typed, id: 'late', call_id: 'late' });
  const later = reconcilePendingConfirmations([other, live], 'conv-1', [typed], new Set(['late']), new Set(['tool-1']));
  expect(later).toEqual([other, live]);
  expect(recover(later, [])).toEqual([other]);
});
