/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

import type { SendBoxActionsApi } from '@/renderer/components/chat/SendBox';
import ComposerSendControl from '@/renderer/components/composer/ComposerSendControl';

const makeApi = (over: Partial<SendBoxActionsApi> = {}): SendBoxActionsApi => ({
  send: vi.fn(),
  stop: vi.fn().mockResolvedValue(undefined),
  queue: vi.fn(),
  hasDraft: true,
  sending: false,
  uploading: false,
  sendDisabled: false,
  queueDisabled: false,
  ...over,
});

describe('ComposerSendControl', () => {
  it('idle: one send button, no ▾ without extra actions', () => {
    const api = makeApi();
    render(<ComposerSendControl state={{ kind: 'send' }} api={api} actions={[]} />);
    fireEvent.click(screen.getByTestId('composer-send'));
    expect(api.send).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('composer-send-menu-trigger')).toBeNull();
  });

  it('idle: the ▾ offers the extra actions and runs the picked one', async () => {
    const onSelect = vi.fn();
    render(
      <ComposerSendControl
        state={{ kind: 'send' }}
        api={makeApi()}
        actions={[{ key: 'task', label: 'Start as task', onSelect }]}
      />
    );
    fireEvent.click(screen.getByTestId('composer-send-menu-trigger'));
    const item = await screen.findByText('Start as task');
    fireEvent.click(item);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('disables send while the box says so', () => {
    render(<ComposerSendControl state={{ kind: 'send' }} api={makeApi({ sendDisabled: true })} actions={[]} />);
    expect((screen.getByTestId('composer-send') as HTMLButtonElement).disabled).toBe(true);
  });

  it('running with nothing typed: stop calls the box stop', async () => {
    const api = makeApi({ hasDraft: false });
    render(<ComposerSendControl state={{ kind: 'stop' }} api={api} actions={[]} />);
    expect(screen.queryByTestId('composer-send')).toBeNull();
    fireEvent.click(screen.getByTestId('composer-stop'));
    await waitFor(() => expect(api.stop).toHaveBeenCalledTimes(1));
  });

  it('running with a draft: queue / send now / stop', () => {
    const api = makeApi();
    render(<ComposerSendControl state={{ kind: 'split', canInterject: true }} api={api} actions={[]} />);
    fireEvent.click(screen.getByTestId('composer-queue'));
    expect(api.queue).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('composer-interject'));
    expect(api.send).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('composer-stop')).toBeTruthy();
  });

  it('send now is disabled for agents that cannot take a message mid-turn', () => {
    const api = makeApi();
    render(<ComposerSendControl state={{ kind: 'split', canInterject: false }} api={api} actions={[]} />);
    const interject = screen.getByTestId('composer-interject') as HTMLButtonElement;
    expect(interject.disabled).toBe(true);
    fireEvent.click(interject);
    expect(api.send).not.toHaveBeenCalled();
    expect((screen.getByTestId('composer-queue') as HTMLButtonElement).disabled).toBe(false);
  });
});
