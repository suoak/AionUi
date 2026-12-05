/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Layout-level session workspace host. This is the right-side panel column: it
 * owns the column's width, border and lifecycle, and mounts project or plugin
 * surfaces inside.
 *
 * Historically this hosted only the Explorer ({@link ExplorerContainer}) for a
 * bound project. It now also hosts extension work-panel views (honoring
 * placement) and standalone plugin panels the user opened from the sidebar,
 * so those contributions sit next to preview / the project explorer in the
 * conversation layout. When a plugin tab is selected the Explorer stays
 * mounted (hidden) so tree and WS state survive the switch, matching collapse.
 *
 * 3.0 V4: the column ends in an icon rail (Files, Changes, one icon per plugin
 * view). The rail stays visible when the panel collapses; the chosen view and
 * the open/closed state are remembered (view in localStorage, open state per
 * project via `useProjectPanelCollapse`, width via `useProjectExplorerColumnWidth`).
 *
 * Seam for the explorer: the host passes `projectId` and the rail's Files /
 * Changes choice down. Plugin
 * frames load through the verified asset-token channel in
 * {@link ExtensionPanelFrame}.
 *
 * Rendered as a sibling of the route `<Outlet>`, above the per-conversation
 * subtree, so switching conversations within the same project does NOT remount it
 * — WS subscriptions, tree and preview stay live (no teardown, no flicker).
 * Collapsing shrinks the column to width 0 (kept mounted) rather than
 * unmounting, so collapse/expand also preserves state. `data-mount-id` (once per
 * mount) is the live-test proof it is not remounted across switches or collapse.
 */

import { Button, Tooltip } from '@arco-design/web-react';
import { BranchOne, Close, FolderClose, Info, PreviewOpen, Puzzle, Terminal } from '@icon-park/react';
import React, { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { RailNav, WmIcon, formatKeys, type RailItem } from '@/renderer/components/design';
import { toggleTerminalDrawer, useTerminalDrawer } from '@/renderer/components/worktree-terminal/terminalDrawerStore';
import { isElectronDesktop } from '@/renderer/utils/platform';
import { ExtensionPanelFrame } from '@/renderer/components/extensions/ExtensionPanelFrame';
import {
  SESSION_WORKSPACE_FILES_TAB_ID,
  useExtensionPanelSession,
} from '@/renderer/hooks/system/ExtensionPanelSessionContext';
import { ExplorerContainer, type ExplorerView } from '@/renderer/pages/conversation/explorer/ExplorerContainer';
import { useCurrentProject } from '@/renderer/pages/conversation/explorer/currentProjectStore';
import { useCurrentConversation } from '@/renderer/pages/conversation/explorer/currentConversationStore';
import ConversationDetailsPanel from '@/renderer/pages/conversation/details/ConversationDetailsPanel';
import { useConversationDetails } from '@/renderer/pages/conversation/details/useConversationDetails';
import { useOptionalPreviewContext } from '@/renderer/pages/conversation/Preview/context/PreviewContext';
import { dispatchWorkspaceToggleEvent } from '@/renderer/utils/workspace/workspaceEvents';

/** Width of the icon rail on the column's inline-end edge; it stays visible when the panel is collapsed. */
export const SESSION_RAIL_PX = 40;

const EXPLORER_VIEW_STORAGE_KEY = 'session-workspace-explorer-view';

/** Built-in views of the column: the conversation's Details, or the explorer's Files / Changes. */
type LocalView = ExplorerView | 'details';

const readStoredLocalView = (): LocalView => {
  try {
    const value = localStorage.getItem(EXPLORER_VIEW_STORAGE_KEY);
    return value === 'changes' || value === 'details' ? value : 'files';
  } catch {
    return 'files';
  }
};

/** Details / Files / Changes choice, remembered across reloads (the open/closed state is remembered per project by Layout). */
const useLocalView = (): [LocalView, (view: LocalView) => void] => {
  const [view, setView] = useState<LocalView>(readStoredLocalView);
  const update = useCallback((next: LocalView) => {
    setView(next);
    try {
      localStorage.setItem(EXPLORER_VIEW_STORAGE_KEY, next);
    } catch {
      // ignore persistence errors
    }
  }, []);
  return [view, update];
};

export type ProjectPanelHostProps = {
  /** Panel width in px (clamped by Layout against the chat+preview reserve); the rail adds {@link SESSION_RAIL_PX}. */
  widthPx: number;
  /** Collapsed → only the icon rail shows; panels stay mounted at width 0 (no remount). */
  collapsed: boolean;
  /** Left-edge resize handle from Layout's `useResizableSplit`. */
  dragHandle?: React.ReactNode;
};

export const ProjectPanelHost: React.FC<ProjectPanelHostProps> = ({ widthPx, collapsed, dragHandle }) => {
  const { t } = useTranslation();
  const projectId = useCurrentProject();
  const { workspaceTabs, activeWorkspaceTabId, setActiveWorkspaceTab, closeOpenedPanel } = useExtensionPanelSession();
  const [storedView, setLocalView] = useLocalView();
  const { open: terminalOpen } = useTerminalDrawer();
  const conversationId = useCurrentConversation();
  const preview = useOptionalPreviewContext();
  const mountIdRef = useRef<string>('');
  if (mountIdRef.current === '') mountIdRef.current = `pec-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const hasFiles = Boolean(projectId);
  const hasPluginTabs = workspaceTabs.length > 0;

  // Details needs data before it can be offered, so its presence is computed
  // even while another view is open; the full outline loads only while it shows.
  const [detailsActiveHint, setDetailsActiveHint] = useState(false);
  const details = useConversationDetails(conversationId, detailsActiveHint);
  const hasDetails = details.available;

  // A remembered view that is not available here falls back to the next built-in one.
  const localView: LocalView | null =
    storedView === 'details'
      ? hasDetails
        ? 'details'
        : hasFiles
          ? 'files'
          : null
      : hasFiles
        ? storedView
        : hasDetails
          ? 'details'
          : null;
  const explorerView: ExplorerView = localView === 'changes' ? 'changes' : 'files';

  // Default to the built-in views when the user has not picked a plugin tab.
  // Without them, the first workspace tab is active on first paint (no effect flash).
  const pluginTabActive = Boolean(activeWorkspaceTabId && workspaceTabs.some((tab) => tab.id === activeWorkspaceTabId));
  const localActive = localView !== null && (!pluginTabActive || !hasPluginTabs);
  const filesActive = localActive && localView !== 'details';
  const detailsActive = localActive && localView === 'details';
  const activePluginId = pluginTabActive ? activeWorkspaceTabId : localActive ? null : (workspaceTabs[0]?.id ?? null);
  const activeKey = localActive ? localView : activePluginId;
  const detailsVisible = detailsActive && !collapsed;
  if (detailsVisible !== detailsActiveHint) setDetailsActiveHint(detailsVisible);

  // No active project and no plugin workspace tabs → no host (legacy gating).
  if (!hasFiles && !hasPluginTabs) return null;

  const canTogglePreview = Boolean(preview && hasFiles && preview.tabs.length > 0);

  const railItems: RailItem[] = [
    ...(hasDetails
      ? [
          {
            key: 'details',
            icon: Info,
            label: t('conversation.details.title'),
            testId: 'session-workspace-tab-details',
          },
        ]
      : []),
    ...(hasFiles
      ? [
          {
            key: 'files',
            icon: FolderClose,
            label: t('conversation.explorer.tabs.files'),
            testId: 'session-workspace-tab-files',
          },
          {
            key: 'changes',
            icon: BranchOne,
            label: t('conversation.explorer.tabs.changes'),
            testId: 'session-workspace-tab-changes',
          },
        ]
      : []),
    ...workspaceTabs.map((tab) => ({
      key: tab.id,
      icon: Puzzle,
      label: tab.title,
      testId: `session-workspace-tab-${tab.id}`,
    })),
  ];

  // Clicking the open view collapses the panel to the rail; any click on a
  // collapsed rail opens that view. The toggle event persists the choice per project.
  const handleSelect = (key: string) => {
    if (!collapsed && key === activeKey) {
      dispatchWorkspaceToggleEvent();
      return;
    }
    if (key === 'files' || key === 'changes' || key === 'details') {
      setLocalView(key);
      setActiveWorkspaceTab(SESSION_WORKSPACE_FILES_TAB_ID);
    } else {
      setActiveWorkspaceTab(key);
    }
    if (collapsed) dispatchWorkspaceToggleEvent();
  };

  return (
    <div
      data-project-panel-host
      data-explorer-column
      data-session-workspace
      data-mount-id={mountIdRef.current}
      data-collapsed={collapsed ? 'true' : 'false'}
      className='!bg-1 h-full flex-shrink-0 overflow-hidden relative flex'
      style={{
        width: collapsed ? `${SESSION_RAIL_PX}px` : `${widthPx + SESSION_RAIL_PX}px`,
        borderInlineStart: '1px solid var(--bg-3)',
      }}
    >
      {!collapsed && dragHandle}
      <div className='h-full flex flex-col min-h-0 min-w-0 flex-1' inert={collapsed}>
        {hasDetails && conversationId && detailsActive && (
          <div className='flex-1 min-h-0 overflow-hidden' data-testid='session-workspace-details'>
            <ConversationDetailsPanel conversationId={conversationId} details={details} />
          </div>
        )}

        {hasFiles && (
          <div className='flex-1 min-h-0 overflow-hidden' hidden={!filesActive} data-testid='session-workspace-files'>
            <ExplorerContainer projectId={projectId as string} view={explorerView} />
          </div>
        )}

        {workspaceTabs.map((tab) => {
          const isActive = tab.id === activePluginId;
          // Closable = opened from the sidebar (not a placement-pinned workspace view).
          const canClose = tab.kind === 'panel' || (tab.kind === 'work-panel-view' && !isWorkspacePinned(tab));
          return (
            <div
              key={tab.id}
              className={isActive ? 'flex-1 min-h-0 overflow-hidden flex flex-col' : undefined}
              hidden={!isActive}
              data-testid={`session-workspace-panel-${tab.id}`}
            >
              <div className='flex items-center gap-4px ps-20px pe-8px py-4px h-36px flex-shrink-0 border-b border-[var(--bg-3)]'>
                <span className='flex-1 min-w-0 truncate text-14px font-medium text-t-primary'>{tab.title}</span>
                {canClose && (
                  <Button
                    type='text'
                    size='small'
                    className='flex-shrink-0'
                    aria-label={t('common.extensionPanels.closeTab', 'Close panel')}
                    data-testid={`session-workspace-tab-close-${tab.id}`}
                    icon={<Close theme='outline' size='14' />}
                    onClick={() => closeOpenedPanel(tab.id)}
                  />
                )}
              </div>
              <div className='flex-1 min-h-0 overflow-hidden'>
                <ExtensionPanelFrame
                  id={tab.id}
                  title={tab.title}
                  extensionName={tab.extensionName}
                  entryPoint={tab.entryPoint}
                />
              </div>
            </div>
          );
        })}
      </div>
      <RailNav
        items={railItems}
        activeKey={collapsed ? null : activeKey}
        onSelect={handleSelect}
        label={t('conversation.workspace.rail')}
        footer={
          canTogglePreview || isElectronDesktop() ? (
            <>
              {canTogglePreview ? (
                <RailToggleButton
                  open={Boolean(preview?.isOpen)}
                  label={t('conversation.details.preview')}
                  icon={PreviewOpen}
                  testId='session-workspace-preview-toggle'
                  onClick={() => (preview?.isOpen ? preview.closePreview() : preview?.reopenPreview())}
                />
              ) : null}
              {isElectronDesktop() ? (
                <RailToggleButton
                  open={terminalOpen}
                  label={t('conversation.worktreeTerminal.title')}
                  tooltip={`${t('conversation.worktreeTerminal.title')} (${formatKeys(['Mod', 'J'])})`}
                  icon={Terminal}
                  testId='session-workspace-terminal-toggle'
                  onClick={toggleTerminalDrawer}
                />
              ) : null}
            </>
          ) : undefined
        }
        className={collapsed ? 'flex-shrink-0 h-full !border-s-0' : 'flex-shrink-0 h-full'}
      />
    </div>
  );
};

/** A rail toggle for something outside the column (preview region, terminal drawer). */
const RailToggleButton: React.FC<{
  open: boolean;
  label: string;
  tooltip?: string;
  icon: RailItem['icon'];
  testId: string;
  onClick: () => void;
}> = ({ open, label, tooltip, icon, testId, onClick }) => (
  <Tooltip content={tooltip ?? label} position='left' mini>
    <Button
      type='text'
      size='small'
      aria-label={label}
      aria-pressed={open}
      data-testid={testId}
      onClick={onClick}
      className={open ? '!bg-wm-accent-subtle !text-wm-accent' : '!text-t-secondary'}
      icon={<WmIcon icon={icon} />}
    />
  </Tooltip>
);

function isWorkspacePinned(tab: { kind: string; placement?: string }): boolean {
  if (tab.kind !== 'work-panel-view') return false;
  const value = (tab.placement ?? '').trim().toLowerCase();
  // Sidebar-like placements were opened from the sider, so they are dismissible.
  return value !== 'sidebar' && value !== 'sider' && value !== 'primary' && value !== 'left';
}

export default ProjectPanelHost;
