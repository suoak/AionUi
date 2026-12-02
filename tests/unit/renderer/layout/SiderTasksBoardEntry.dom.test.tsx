/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SiderTasksBoardEntry from '@/renderer/components/layout/Sider/SiderNav/SiderTasksBoardEntry';

// The needs-you badge has its own test (tests/unit/tasks/siderTasksNeedsYou); here it
// must not open a real board fetch / WebSocket that logs after the file tears down.
vi.mock('@/renderer/hooks/system/needsYou/needsYouStore', () => ({ useNeedsYou: () => ({ count: 0, entries: [] }) }));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

describe('SiderTasksBoardEntry', () => {
  afterEach(() => cleanup());

  it('renders the label when expanded and fires onClick', () => {
    const onClick = vi.fn();
    render(
      <SiderTasksBoardEntry
        isMobile={false}
        isActive={false}
        collapsed={false}
        siderTooltipProps={{}}
        onClick={onClick}
      />
    );
    expect(screen.getByText('common.primaryNav.tasks')).toBeTruthy();
    fireEvent.click(screen.getByTestId('sider-tasks-board-entry'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('exposes the active page and can be reached and opened by keyboard when collapsed', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<SiderTasksBoardEntry isMobile={false} isActive collapsed siderTooltipProps={{}} onClick={onClick} />);
    const entry = screen.getByRole('button', { name: 'common.primaryNav.tasks' });
    expect(entry).toHaveAttribute('aria-current', 'page');
    await user.tab();
    expect(entry).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
