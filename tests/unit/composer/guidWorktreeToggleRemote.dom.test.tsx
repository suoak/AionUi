/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

import GuidWorktreeToggle from '@/renderer/pages/guid/components/GuidWorktreeToggle';

const renderToggle = (reason?: string) => {
  const onModeChange = vi.fn();
  render(
    <GuidWorktreeToggle
      mode='local'
      onModeChange={onModeChange}
      baseRef=''
      onBaseRefChange={vi.fn()}
      branch=''
      onBranchChange={vi.fn()}
      branchPlaceholder='wm/x'
      fanoutSupported
      isolationDisabledReason={reason}
    />
  );
  return onModeChange;
};

const radio = (label: string) => screen.getByText(label).closest('label') as HTMLElement;

describe('GuidWorktreeToggle on a remote Host (D7)', () => {
  it('disables the separate copy and fan-out choices', () => {
    const onModeChange = renderToggle('remote runs in the folder');
    fireEvent.click(radio('conversation.worktree.modeWorktree'));
    fireEvent.click(radio('conversation.fanout.mode'));
    expect(onModeChange).not.toHaveBeenCalled();
    expect(radio('conversation.worktree.modeWorktree').className).toContain('disabled');
  });

  it('offers them normally on this computer', () => {
    const onModeChange = renderToggle();
    fireEvent.click(radio('conversation.worktree.modeWorktree'));
    expect(onModeChange).toHaveBeenCalledWith('worktree');
  });
});
