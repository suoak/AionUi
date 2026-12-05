/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

import ComposerRuntimeButton, { type RuntimeSection } from '@/renderer/components/composer/ComposerRuntimeButton';

const model = (over: Partial<RuntimeSection> = {}): RuntimeSection => ({
  key: 'model',
  title: 'Model',
  current: 'p1::gpt',
  options: [
    { value: 'p1::gpt', label: 'GPT', group: 'Provider 1' },
    { value: 'p2::claude', label: 'Claude', group: 'Provider 2' },
  ],
  onSelect: vi.fn(),
  ...over,
});

describe('ComposerRuntimeButton', () => {
  it('stays hidden when the agent reports nothing to change', () => {
    const { container } = render(<ComposerRuntimeButton sections={[]} summary='' />);
    expect(container.innerHTML).toBe('');
  });

  it('shows the summary and sets a choice from one panel', async () => {
    const section = model();
    const tier: RuntimeSection = {
      key: 'tier',
      title: 'Effort',
      current: 'high',
      options: [
        { value: 'low', label: 'Low' },
        { value: 'high', label: 'High' },
      ],
      onSelect: vi.fn(),
    };
    render(<ComposerRuntimeButton sections={[section, tier]} summary='GPT · High' />);
    expect(screen.getByTestId('composer-runtime-button').textContent).toContain('GPT · High');
    fireEvent.click(screen.getByTestId('composer-runtime-button'));
    await screen.findByTestId('composer-runtime-panel');
    expect(screen.getByText('Provider 1')).toBeTruthy();
    fireEvent.click(screen.getByText('Claude'));
    expect(section.onSelect).toHaveBeenCalledWith('p2::claude');
    fireEvent.click(screen.getByText('High'));
    expect(tier.onSelect).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Low'));
    expect(tier.onSelect).toHaveBeenCalledWith('low');
  });

  it('with no models yet it still opens, offering the real way to add one', async () => {
    const onSelect = vi.fn();
    render(
      <ComposerRuntimeButton
        sections={[model({ current: null, options: [], action: { label: 'Add model', onSelect } })]}
        summary=''
      />
    );
    fireEvent.click(screen.getByTestId('composer-runtime-button'));
    fireEvent.click(await screen.findByTestId('composer-runtime-action-model'));
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('reads a current value that is not listed with its label', async () => {
    render(<ComposerRuntimeButton sections={[model({ options: [], currentLabel: 'GPT (retired)' })]} summary='GPT' />);
    fireEvent.click(screen.getByTestId('composer-runtime-button'));
    expect(await screen.findByText('GPT (retired)')).toBeTruthy();
  });
});
