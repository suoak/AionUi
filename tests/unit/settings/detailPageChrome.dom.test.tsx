/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import SettingsPageHeader from '@/renderer/pages/settings/components/SettingsPageHeader';
import AppPageShell from '@/renderer/components/layout/AppPageShell';

afterEach(cleanup);

describe('SettingsPageHeader detail-page back control', () => {
  it('renders no back control unless onBack is provided', () => {
    render(<SettingsPageHeader sticky={false} title='Plain' />);
    expect(screen.queryByTestId('wm-page-header-back')).toBeNull();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Plain');
  });

  it('renders a labelled back control that calls onBack and keeps a custom test id', () => {
    const onBack = vi.fn();
    render(
      <SettingsPageHeader
        sticky={false}
        title='Detail'
        onBack={onBack}
        backLabel='All items'
        backTestId='detail-back'
        actions={<button type='button'>Run</button>}
      />
    );
    const back = screen.getByTestId('detail-back');
    expect(back.textContent).toContain('All items');
    fireEvent.click(back);
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Detail');
    expect(screen.getByText('Run')).toBeTruthy();
  });
});

describe('AppPageShell', () => {
  it('renders children inside a scrollable page column and forwards the test id', () => {
    render(
      <AppPageShell data-testid='shell'>
        <span data-testid='child'>Body</span>
      </AppPageShell>
    );
    const shell = screen.getByTestId('shell');
    expect(shell.className).toContain('overflow-hidden');
    expect(shell.contains(screen.getByTestId('child'))).toBe(true);
  });
});
