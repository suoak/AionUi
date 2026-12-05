/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  enqueue: vi.fn(),
  remove: vi.fn(),
  prioritize: vi.fn(),
  resetActiveExecution: vi.fn(),
  clearFiles: vi.fn(),
  info: vi.fn(),
}));

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@arco-design/web-react', () => ({ Message: { info: h.info } }));
vi.mock('@/renderer/pages/conversation/platforms/useConversationCommandQueue', () => ({
  useConversationCommandQueue: () => ({
    items: [],
    enqueue: h.enqueue,
    remove: h.remove,
    prioritize: h.prioritize,
    resetActiveExecution: h.resetActiveExecution,
  }),
}));
vi.mock('@/renderer/hooks/chat/useSendBoxFiles', () => ({
  createSetUploadFile:
    (mutate: (fn: (prev: Record<string, unknown>) => Record<string, unknown>) => void) => (next: string[]) =>
      mutate((prev) => ({ ...prev, uploadFile: next })),
  useSendBoxFiles: () => ({ handleFilesAdded: vi.fn(), clearFiles: h.clearFiles }),
}));
vi.mock('@/renderer/hooks/file/useOpenFileSelector', () => ({
  useOpenFileSelector: () => ({ openFileSelector: vi.fn(), onSlashBuiltinCommand: vi.fn() }),
}));
vi.mock('@/renderer/pages/conversation/Preview/context/PreviewContext', () => ({
  useOptionalPreviewContext: () => null,
}));

import {
  useComposerController,
  type ComposerControllerArgs,
} from '@/renderer/components/composer/useComposerController';
import { emitter, type SendBoxRetryRequest } from '@/renderer/utils/emitter';

const wrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{children}</SWRConfig>
);

let seq = 0;
const setup = (over: Partial<ComposerControllerArgs> = {}) => {
  seq += 1;
  const args: ComposerControllerArgs = {
    conversationId: `composer-test-${seq}`,
    platform: 'acp',
    execute: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn().mockResolvedValue(undefined),
    supportsMidturnDelivery: false,
    isBusy: false,
    runtimeGate: { hydrated: true, canSendMessage: true, isProcessing: false },
    ...over,
  };
  const view = renderHook((props: ComposerControllerArgs) => useComposerController(props), {
    wrapper,
    initialProps: args,
  });
  return { args, ...view };
};

const queueItem = { id: 'q1', input: 'later', files: [], createdAt: 0 } as never;

beforeEach(() => {
  Object.values(h).forEach((fn) => fn.mockReset());
  h.enqueue.mockImplementation((command: object) => ({ id: 'restored', ...command }));
});

describe('useComposerController', () => {
  it('sends right away when idle', async () => {
    const { args, result } = setup();
    await act(async () => {
      await result.current.submit('hello');
    });
    expect(args.execute).toHaveBeenCalledWith({ input: 'hello', files: [] });
    expect(h.enqueue).not.toHaveBeenCalled();
  });

  it('queues instead of refusing while an agent without mid-turn delivery is busy', async () => {
    const { args, result } = setup({ isBusy: true, supportsMidturnDelivery: false });
    await act(async () => {
      await result.current.submit('more');
    });
    expect(args.execute).not.toHaveBeenCalled();
    expect(h.enqueue).toHaveBeenCalledWith({ input: 'more', files: [] });
    expect(h.info).toHaveBeenCalledWith('conversation.composer.queued');
  });

  it('delivers mid-turn when the agent supports it (立即插话)', async () => {
    const { args, result } = setup({ isBusy: true, supportsMidturnDelivery: true });
    await act(async () => {
      await result.current.submit('now');
    });
    expect(args.execute).toHaveBeenCalledWith({ input: 'now', files: [] });
  });

  it('collects @ files and @@ sessions with the message, then clears them', async () => {
    const { args, result } = setup();
    const cleared = vi.fn();
    emitter.on('acp.selected.file.clear', cleared);
    act(() => {
      result.current.setAtPath([{ path: '/repo/a.ts', name: 'a.ts', isFile: true }]);
      result.current.setSessions([{ id: 'other-session' } as never]);
    });
    await waitFor(() => expect(result.current.atPath).toHaveLength(1));
    await act(async () => {
      await result.current.submit('with refs');
    });
    expect(args.execute).toHaveBeenCalledWith({
      input: 'with refs',
      files: [{ kind: 'upload', path: '/repo/a.ts' }],
      sessions: [{ id: 'other-session' }],
    });
    expect(h.clearFiles).toHaveBeenCalled();
    expect(cleared).toHaveBeenCalled();
    expect(result.current.sessions).toEqual([]);
    emitter.off('acp.selected.file.clear', cleared);
  });

  it('a failed send keeps the text (box restores on false) and puts the picks back', async () => {
    const execute = vi.fn().mockRejectedValue(new Error('provider down'));
    const { result } = setup({ execute });
    act(() => {
      result.current.setAtPath([{ path: '/repo/a.ts', name: 'a.ts', isFile: true }]);
      result.current.setSessions([{ id: 'other-session' } as never]);
    });
    await waitFor(() => expect(result.current.atPath).toHaveLength(1));
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.submit('keep me');
    });
    expect(outcome).toBe(false);
    await waitFor(() => expect(result.current.atPath).toHaveLength(1));
    expect(result.current.sessions).toEqual([{ id: 'other-session' }]);
  });

  it('排队 keeps the typed draft for after the run and empties the box', async () => {
    const { result } = setup({ isBusy: true });
    act(() => result.current.setContent('follow-up'));
    await waitFor(() => expect(result.current.content).toBe('follow-up'));
    act(() => result.current.queueDraft());
    expect(h.enqueue).toHaveBeenCalledWith({ input: 'follow-up', files: [] });
    await waitFor(() => expect(result.current.content).toBe(''));
  });

  it('does not queue an empty draft', () => {
    const { result } = setup({ isBusy: true });
    act(() => result.current.queueDraft());
    expect(h.enqueue).not.toHaveBeenCalled();
  });

  it('stop always releases the queue, even when the stop call fails', async () => {
    const stop = vi.fn().mockRejectedValue(new Error('gone'));
    const { result } = setup({ stop });
    await act(async () => {
      await result.current.stopRun().catch(() => undefined);
    });
    expect(stop).toHaveBeenCalled();
    expect(h.resetActiveExecution).toHaveBeenCalledWith('stop');
  });

  it('send-now on a queued item: mid-turn agents get it directly', async () => {
    const { args, result } = setup({ isBusy: true, supportsMidturnDelivery: true });
    await act(async () => {
      await result.current.sendQueuedNow(queueItem);
    });
    expect(h.remove).toHaveBeenCalledWith('q1');
    expect(args.execute).toHaveBeenCalledWith({ input: 'later', files: [], sessions: undefined });
    expect(args.stop).not.toHaveBeenCalled();
  });

  it('send-now on a queued item: a failed delivery puts it back at the front', async () => {
    const execute = vi.fn().mockRejectedValue(new Error('busy'));
    const { result } = setup({ isBusy: true, supportsMidturnDelivery: true, execute });
    await act(async () => {
      await result.current.sendQueuedNow(queueItem);
    });
    expect(h.enqueue).toHaveBeenCalled();
    expect(h.prioritize).toHaveBeenCalledWith('restored');
  });

  it('send-now on a queued item: other agents stop the reply, then promote it', async () => {
    const { args, result } = setup({ isBusy: true, supportsMidturnDelivery: false });
    await act(async () => {
      await result.current.sendQueuedNow(queueItem);
    });
    expect(args.stop).toHaveBeenCalled();
    expect(h.prioritize).toHaveBeenCalledWith('q1');
    expect(args.execute).not.toHaveBeenCalled();
  });

  it('editing a queued item brings it back into the box', async () => {
    const { result } = setup();
    act(() => result.current.editQueued(queueItem));
    expect(h.remove).toHaveBeenCalledWith('q1');
    await waitFor(() => expect(result.current.content).toBe('later'));
  });

  it('claims retries for its own conversation only', async () => {
    const { args, result } = setup();
    void result;
    const mine: SendBoxRetryRequest = {
      conversationId: args.conversationId,
      conversationType: 'acp',
      input: 'again',
      claimed: false,
      onAccepted: vi.fn(),
      onRejected: vi.fn(),
    };
    const other: SendBoxRetryRequest = { ...mine, conversationId: 'someone-else', onAccepted: vi.fn() };
    act(() => {
      emitter.emit('sendbox.retry', other);
      emitter.emit('sendbox.retry', mine);
    });
    expect(other.claimed).toBe(false);
    expect(mine.claimed).toBe(true);
    await waitFor(() => expect(mine.onAccepted).toHaveBeenCalled());
    expect(args.execute).toHaveBeenCalledWith({ input: 'again', files: [] });
  });

  it('appends text from sendbox.fill', async () => {
    const { result } = setup();
    act(() => result.current.setContent('a'));
    await waitFor(() => expect(result.current.content).toBe('a'));
    act(() => emitter.emit('sendbox.fill', 'b'));
    await waitFor(() => expect(result.current.content).toBe('ab'));
  });
});
