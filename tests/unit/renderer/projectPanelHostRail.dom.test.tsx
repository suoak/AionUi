/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const catalog = vi.hoisted(() => ({
  current: {
    panels: [] as Array<{ extensionName: string; id: string; title: string; entryPoint: string }>,
    views: [] as Array<{ extensionName: string; id: string; title: string; entryPoint: string; placement?: string }>,
  },
}));

vi.mock('@/renderer/pages/conversation/explorer/ExplorerContainer', () => ({
  ExplorerContainer: ({ projectId, view }: { projectId: string; view?: string }) => (
    <div data-testid='explorer' data-view={view}>
      {projectId}
    </div>
  ),
}));
vi.mock('@/renderer/hooks/system/useExtensionAssetSessionUrl', () => ({
  useExtensionAssetSessionUrl: (url?: string) => url,
}));
vi.mock('@/renderer/hooks/system/useExtensionAssetProbe', () => ({
  useExtensionAssetProbe: () => ({ status: 'ready' as const }),
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, fallback?: string) => fallback ?? key, i18n: { language: 'en' } }),
}));
vi.mock('@/renderer/hooks/system/useExtensionPanelCatalog', () => ({
  useExtensionPanelCatalog: () => catalog.current,
}));

import { ProjectPanelHost } from '@/renderer/components/layout/ProjectPanelHost';
import { ExtensionPanelSessionProvider } from '@/renderer/hooks/system/ExtensionPanelSessionContext';
import {
  resetCurrentProjectForTest,
  setCurrentProject,
} from '@/renderer/pages/conversation/explorer/currentProjectStore';
import { WORKSPACE_TOGGLE_EVENT } from '@/renderer/utils/workspace/workspaceEvents';

const WORK_VIEW = {
  extensionName: 'hello',
  id: 'ext-hello-work',
  title: 'Plan checklist',
  entryPoint: '/api/extensions/hello/assets/work.html',
  placement: 'secondary',
};

const renderHost = (collapsed = false) =>
  render(
    <ExtensionPanelSessionProvider>
      <ProjectPanelHost widthPx={320} collapsed={collapsed} />
    </ExtensionPanelSessionProvider>
  );

let toggles = 0;
const onToggle = () => {
  toggles += 1;
};

beforeEach(() => {
  localStorage.clear();
  resetCurrentProjectForTest();
  setCurrentProject('proj-1');
  catalog.current = { panels: [], views: [WORK_VIEW] };
  toggles = 0;
  window.addEventListener(WORKSPACE_TOGGLE_EVENT, onToggle);
});
afterEach(() => {
  window.removeEventListener(WORKSPACE_TOGGLE_EVENT, onToggle);
  cleanup();
});

describe('ProjectPanelHost icon rail', () => {
  it('lists Files, Changes and one icon per plugin view, Files selected by default', () => {
    renderHost();
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.getAttribute('aria-label'))).toEqual([
      'conversation.explorer.tabs.files',
      'conversation.explorer.tabs.changes',
      'Plan checklist',
    ]);
    expect(screen.getByTestId('session-workspace-tab-files')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('explorer')).toHaveAttribute('data-view', 'files');
  });

  it('switches Files / Changes through the explorer and remembers the choice', () => {
    renderHost();
    fireEvent.click(screen.getByTestId('session-workspace-tab-changes'));
    expect(screen.getByTestId('explorer')).toHaveAttribute('data-view', 'changes');
    expect(screen.getByTestId('session-workspace-tab-changes')).toHaveAttribute('aria-selected', 'true');
    expect(toggles).toBe(0);
    cleanup();
    renderHost();
    expect(screen.getByTestId('explorer')).toHaveAttribute('data-view', 'changes');
  });

  it('remembers a plugin view and restores it once the catalog lists it', () => {
    renderHost();
    fireEvent.click(screen.getByTestId('session-workspace-tab-ext-hello-work'));
    expect(screen.getByTestId('session-workspace-panel-ext-hello-work')).not.toHaveAttribute('hidden');
    expect(screen.getByTestId('session-workspace-files')).toHaveAttribute('hidden');
    cleanup();
    renderHost();
    expect(screen.getByTestId('session-workspace-panel-ext-hello-work')).not.toHaveAttribute('hidden');
    expect(screen.getByTestId('session-workspace-tab-ext-hello-work')).toHaveAttribute('aria-selected', 'true');
  });

  it('clicking the open view collapses; clicking a collapsed rail opens that view', () => {
    renderHost();
    fireEvent.click(screen.getByTestId('session-workspace-tab-files'));
    expect(toggles).toBe(1);
    cleanup();
    renderHost(true);
    expect(screen.getByTestId('session-workspace-tab-files')).toHaveAttribute('aria-selected', 'false');
    fireEvent.click(screen.getByTestId('session-workspace-tab-changes'));
    expect(toggles).toBe(2);
    expect(screen.getByTestId('explorer')).toHaveAttribute('data-view', 'changes');
  });
});
