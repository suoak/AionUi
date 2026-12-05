/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  available: true,
  activeCalls: [] as boolean[],
  preview: null as null | {
    tabs: unknown[];
    isOpen: boolean;
    closePreview: () => void;
    reopenPreview: () => void;
  },
}));

vi.mock('@/renderer/pages/conversation/explorer/ExplorerContainer', () => ({
  ExplorerContainer: ({ view }: { view?: string }) => <div data-testid='explorer' data-view={view} />,
}));
vi.mock('@/renderer/hooks/system/useExtensionPanelCatalog', () => ({
  useExtensionPanelCatalog: () => ({ panels: [], views: [] }),
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));
vi.mock('@/renderer/pages/conversation/details/useConversationDetails', () => ({
  useConversationDetails: (_id: string | null, active: boolean) => {
    h.activeCalls.push(active);
    return { available: h.available };
  },
}));
vi.mock('@/renderer/pages/conversation/details/ConversationDetailsPanel', () => ({
  default: ({ conversationId }: { conversationId: string }) => <div data-testid='details-panel'>{conversationId}</div>,
}));
vi.mock('@/renderer/pages/conversation/Preview/context/PreviewContext', () => ({
  useOptionalPreviewContext: () => h.preview,
}));

import { ProjectPanelHost } from '@/renderer/components/layout/ProjectPanelHost';
import { ExtensionPanelSessionProvider } from '@/renderer/hooks/system/ExtensionPanelSessionContext';
import {
  resetCurrentProjectForTest,
  setCurrentProject,
} from '@/renderer/pages/conversation/explorer/currentProjectStore';
import {
  resetCurrentConversationForTest,
  setCurrentConversation,
} from '@/renderer/pages/conversation/explorer/currentConversationStore';

const renderHost = (collapsed = false) =>
  render(
    <ExtensionPanelSessionProvider>
      <ProjectPanelHost widthPx={320} collapsed={collapsed} />
    </ExtensionPanelSessionProvider>
  );

beforeEach(() => {
  localStorage.clear();
  resetCurrentProjectForTest();
  resetCurrentConversationForTest();
  setCurrentProject('proj-1');
  setCurrentConversation('conv-1');
  h.available = true;
  h.activeCalls = [];
  h.preview = null;
});
afterEach(cleanup);

describe('ProjectPanelHost Details view', () => {
  it('puts Details first in the rail when the conversation has data, Files still the default', () => {
    renderHost();
    expect(screen.getAllByRole('tab').map((tab) => tab.getAttribute('data-testid'))).toEqual([
      'session-workspace-tab-details',
      'session-workspace-tab-files',
      'session-workspace-tab-changes',
    ]);
    expect(screen.getByTestId('session-workspace-tab-files')).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByTestId('details-panel')).toBeNull();
    expect(h.activeCalls.every((active) => !active)).toBe(true);
  });

  it('opens Details, keeps the explorer mounted but hidden, and remembers the choice', () => {
    renderHost();
    fireEvent.click(screen.getByTestId('session-workspace-tab-details'));
    expect(screen.getByTestId('details-panel')).toHaveTextContent('conv-1');
    expect(screen.getByTestId('session-workspace-files')).toHaveAttribute('hidden');
    expect(h.activeCalls.at(-1)).toBe(true);
    cleanup();
    renderHost();
    expect(screen.getByTestId('session-workspace-tab-details')).toHaveAttribute('aria-selected', 'true');
  });

  it('hides the Details icon without data and falls back to Files', () => {
    localStorage.setItem('session-workspace-explorer-view', 'details');
    h.available = false;
    renderHost();
    expect(screen.queryByTestId('session-workspace-tab-details')).toBeNull();
    expect(screen.queryByTestId('details-panel')).toBeNull();
    expect(screen.getByTestId('session-workspace-tab-files')).toHaveAttribute('aria-selected', 'true');
  });

  it('does not load the outline while the column is collapsed', () => {
    localStorage.setItem('session-workspace-explorer-view', 'details');
    renderHost(true);
    expect(h.activeCalls.every((active) => !active)).toBe(true);
  });

  it('offers a Preview toggle only when the preview has tabs, wired to close / reopen', () => {
    renderHost();
    expect(screen.queryByTestId('session-workspace-preview-toggle')).toBeNull();
    cleanup();

    const closePreview = vi.fn();
    const reopenPreview = vi.fn();
    h.preview = { tabs: [{ id: 'a' }], isOpen: false, closePreview, reopenPreview };
    renderHost();
    const toggle = screen.getByTestId('session-workspace-preview-toggle');
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(toggle);
    expect(reopenPreview).toHaveBeenCalledTimes(1);
    cleanup();

    h.preview = { tabs: [{ id: 'a' }], isOpen: true, closePreview, reopenPreview };
    renderHost();
    fireEvent.click(screen.getByTestId('session-workspace-preview-toggle'));
    expect(closePreview).toHaveBeenCalledTimes(1);
  });
});
