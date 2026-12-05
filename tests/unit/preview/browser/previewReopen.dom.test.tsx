/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/common', () => ({
  ipcBridge: {
    fileStream: { contentUpdate: { on: () => () => {} } },
    preview: { open: { on: () => () => {} } },
    conversation: { responseStream: { on: () => () => {} } },
    fs: { getFileContent: { invoke: vi.fn() }, writeFile: { invoke: vi.fn() } },
  },
}));
vi.mock('@/renderer/pages/conversation/Preview/browser/firstUseNotice', () => ({
  maybeNotifyFirstAgentBrowserUse: vi.fn(),
}));

import {
  PreviewProvider,
  usePreviewContext,
  type PreviewContextValue,
} from '@/renderer/pages/conversation/Preview/context/PreviewContext';

let ctx: PreviewContextValue;
const Probe: React.FC = () => {
  ctx = usePreviewContext();
  return null;
};
const renderProvider = () =>
  render(
    <PreviewProvider>
      <Probe />
    </PreviewProvider>
  );

beforeEach(() => localStorage.clear());

describe('PreviewContext reopenPreview', () => {
  it('does nothing when there are no tabs', () => {
    renderProvider();
    act(() => ctx.reopenPreview());
    expect(ctx.isOpen).toBe(false);
  });

  it('shows the closed panel again with its tabs and active tab kept', () => {
    renderProvider();
    act(() => ctx.openBrowserTab('https://a.example'));
    act(() => ctx.openBrowserTab('https://b.example'));
    const activeId = ctx.activeTabId;
    act(() => ctx.closePreview());
    expect(ctx.isOpen).toBe(false);
    expect(ctx.tabs).toHaveLength(2);

    act(() => ctx.reopenPreview());
    expect(ctx.isOpen).toBe(true);
    expect(ctx.activeTabId).toBe(activeId);
    expect(ctx.tabs).toHaveLength(2);
  });
});
