/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

import {
  HeaderMenuButton,
  HeaderMenuProvider,
  useHeaderMenuItem,
  useInHeaderMenu,
  type HeaderMenuItem,
} from '@/renderer/pages/conversation/components/ChatLayout/HeaderMenu';

const Item: React.FC<{ item: HeaderMenuItem | null }> = ({ item }) => {
  useHeaderMenuItem(item);
  return null;
};

const Probe: React.FC = () => <span data-testid='probe'>{String(useInHeaderMenu())}</span>;

const openMenu = () => {
  fireEvent.click(screen.getByTestId('conversation-header-more'));
};

describe('HeaderMenu', () => {
  it('renders nothing without registered items and reports header context', () => {
    render(
      <HeaderMenuProvider>
        <Probe />
        <HeaderMenuButton />
      </HeaderMenuProvider>
    );
    expect(screen.queryByTestId('conversation-header-more')).not.toBeInTheDocument();
    expect(screen.getByTestId('probe').textContent).toBe('true');
  });

  it('is a no-op outside a header', () => {
    render(
      <>
        <Probe />
        <Item item={{ key: 'a', label: 'A', order: 1, onSelect: () => {} }} />
      </>
    );
    expect(screen.getByTestId('probe').textContent).toBe('false');
  });

  it('lists items by order, runs the latest handler and drops unregistered items', async () => {
    const first = vi.fn();
    const second = vi.fn();
    const Harness: React.FC = () => {
      const [handler, setHandler] = useState<'first' | 'second'>('first');
      const [showRestart, setShowRestart] = useState(true);
      return (
        <HeaderMenuProvider>
          <button data-testid='swap' onClick={() => setHandler('second')} />
          <button data-testid='drop' onClick={() => setShowRestart(false)} />
          <Item item={showRestart ? { key: 'restart', label: 'Restart', order: 90, onSelect: () => {} } : null} />
          <Item
            item={{
              key: 'review',
              label: 'Review',
              order: 10,
              testId: 'menu-review',
              onSelect: handler === 'first' ? first : second,
            }}
          />
          <Item item={{ key: 'tools', label: 'Tools', order: 40, tone: 'warning', onSelect: () => {} }} />
          <HeaderMenuButton />
        </HeaderMenuProvider>
      );
    };
    render(<Harness />);
    openMenu();
    const labels = await screen.findAllByRole('menuitem');
    expect(labels.map((el) => el.textContent)).toEqual(['Review', 'Tools', 'Restart']);
    expect(screen.getByRole('separator')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('swap'));
    fireEvent.click(screen.getByTestId('menu-review'));
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();

    act(() => {
      fireEvent.click(screen.getByTestId('drop'));
    });
    openMenu();
    const after = await screen.findAllByRole('menuitem');
    expect(after.map((el) => el.textContent)).toEqual(['Review', 'Tools']);
    expect(screen.queryByRole('separator')).not.toBeInTheDocument();
  });
});
