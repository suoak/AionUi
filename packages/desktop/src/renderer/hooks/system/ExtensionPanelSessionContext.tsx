/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { IExtensionPanel, IExtensionWorkPanelView } from '@/common/adapter/ipcBridge';
import { partitionPanelCatalog, sessionWorkspaceTabs, type ExtensionPanelEntry } from './extensionPanelCatalog';

/** Reserved tab id for the project Files explorer in the session workspace column. */
export const SESSION_WORKSPACE_FILES_TAB_ID = 'workmate-files';
import { useAuthStatusSafe } from '@/renderer/hooks/context/AuthContext';
import { refreshExtensionPanelCatalogIfFailed, useExtensionPanelCatalog } from './useExtensionPanelCatalog';

export type ExtensionPanelSessionValue = {
  panels: IExtensionPanel[];
  views: IExtensionWorkPanelView[];
  sidebarEntries: ExtensionPanelEntry[];
  workspaceTabs: ExtensionPanelEntry[];
  activeWorkspaceTabId: string | null;
  /** Bumps each time a panel is opened from outside the column (sider, Cmd+K) so the host can reveal it. */
  revealRequest: number;
  /** True when the session-workspace column should appear even without a project. */
  workspaceColumnRequested: boolean;
  openPanel: (id: string) => void;
  setActiveWorkspaceTab: (id: string) => void;
  closeOpenedPanel: (id: string) => void;
  /** Drop opened plugin tabs (call when leaving a conversation / team workspace). */
  clearSessionPanels: () => void;
};

const EMPTY_SESSION: ExtensionPanelSessionValue = {
  panels: [],
  views: [],
  sidebarEntries: [],
  workspaceTabs: [],
  activeWorkspaceTabId: null,
  revealRequest: 0,
  workspaceColumnRequested: false,
  openPanel: () => undefined,
  setActiveWorkspaceTab: () => undefined,
  closeOpenedPanel: () => undefined,
  clearSessionPanels: () => undefined,
};

/** Last chosen session-workspace view (Files or a plugin view id), restored on reload. */
const ACTIVE_TAB_STORAGE_KEY = 'session-workspace-active-tab';

const readStoredActiveTab = (): string | null => {
  try {
    return typeof window === 'undefined' ? null : localStorage.getItem(ACTIVE_TAB_STORAGE_KEY);
  } catch {
    return null;
  }
};

const storeActiveTab = (id: string | null): void => {
  try {
    if (id) localStorage.setItem(ACTIVE_TAB_STORAGE_KEY, id);
    else localStorage.removeItem(ACTIVE_TAB_STORAGE_KEY);
  } catch {
    // ignore persistence errors
  }
};

const ExtensionPanelSessionContext = createContext<ExtensionPanelSessionValue>(EMPTY_SESSION);

export const ExtensionPanelSessionProvider: React.FC<React.PropsWithChildren> = ({ children }) => {
  const { panels, views } = useExtensionPanelCatalog();
  const authStatus = useAuthStatusSafe();
  useEffect(() => {
    if (authStatus === 'authenticated') void refreshExtensionPanelCatalogIfFailed();
  }, [authStatus]);
  const [openSidebarId, setOpenSidebarId] = useState<string | null>(null);
  // A stored plugin id stays unresolved (Files shows) until the catalog lists it.
  const [activeWorkspaceTabId, setActiveWorkspaceTabIdState] = useState<string | null>(readStoredActiveTab);
  const [revealRequest, setRevealRequest] = useState(0);
  useEffect(() => {
    storeActiveTab(activeWorkspaceTabId);
  }, [activeWorkspaceTabId]);

  const { sidebarEntries, workspaceEntries } = useMemo(() => partitionPanelCatalog(panels, views), [panels, views]);

  const workspaceTabs = useMemo(
    () => sessionWorkspaceTabs(workspaceEntries, sidebarEntries, openSidebarId),
    [workspaceEntries, sidebarEntries, openSidebarId]
  );

  const resolvedActiveId = useMemo(() => {
    if (activeWorkspaceTabId === SESSION_WORKSPACE_FILES_TAB_ID) {
      return activeWorkspaceTabId;
    }
    if (activeWorkspaceTabId && workspaceTabs.some((tab) => tab.id === activeWorkspaceTabId)) {
      return activeWorkspaceTabId;
    }
    // Leave unset so the host can default to Files when a project is bound.
    return null;
  }, [activeWorkspaceTabId, workspaceTabs]);

  const openPanel = useCallback((id: string) => {
    setOpenSidebarId(id);
    setActiveWorkspaceTabIdState(id);
    setRevealRequest((n) => n + 1);
  }, []);

  const setActiveWorkspaceTab = useCallback((id: string) => {
    setActiveWorkspaceTabIdState(id);
  }, []);

  const closeOpenedPanel = useCallback(
    (id: string) => {
      // Workspace-placed views stay in the column (they honor placement); only
      // sidebar-opened contributions can be dismissed from the workspace tabs.
      const isPinned = workspaceEntries.some((entry) => entry.id === id);
      if (isPinned) return;
      setOpenSidebarId((current) => (current === id ? null : current));
      setActiveWorkspaceTabIdState((current) => (current === id ? null : current));
    },
    [workspaceEntries]
  );

  const clearSessionPanels = useCallback(() => {
    setOpenSidebarId(null);
    setActiveWorkspaceTabIdState((current) => {
      if (!current || current === SESSION_WORKSPACE_FILES_TAB_ID) return current;
      // Drop plugin / work-panel tab ids; keep Files preference if that was stored.
      return null;
    });
  }, []);

  const value = useMemo<ExtensionPanelSessionValue>(
    () => ({
      panels,
      views,
      sidebarEntries,
      workspaceTabs,
      activeWorkspaceTabId: resolvedActiveId,
      revealRequest,
      workspaceColumnRequested: workspaceTabs.length > 0,
      openPanel,
      setActiveWorkspaceTab,
      closeOpenedPanel,
      clearSessionPanels,
    }),
    [
      panels,
      views,
      sidebarEntries,
      workspaceTabs,
      resolvedActiveId,
      revealRequest,
      openPanel,
      setActiveWorkspaceTab,
      closeOpenedPanel,
      clearSessionPanels,
    ]
  );

  return <ExtensionPanelSessionContext.Provider value={value}>{children}</ExtensionPanelSessionContext.Provider>;
};

/**
 * Safe outside the provider (empty catalog, no-op actions) so existing Layout /
 * ProjectPanelHost tests keep working without a wrapper.
 */
export function useExtensionPanelSession(): ExtensionPanelSessionValue {
  return useContext(ExtensionPanelSessionContext);
}
