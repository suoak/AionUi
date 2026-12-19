/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { extensions as extensionsIpc, type IExtensionSettingsTab } from '@/common/adapter/ipcBridge';

type NestedRecord = Record<string, unknown>;

/**
 * Deeply resolve a dot-separated key path from a nested object.
 * e.g. resolve('settingsTabs.ext-feishu.name', { settingsTabs: { 'ext-feishu': { name: 'Feishu' } } })
 */
function deepGet(obj: unknown, keyPath: string): string | undefined {
  const parts = keyPath.split('.');
  let current: unknown = obj;
  for (const part of parts) {
    if (current == null || typeof current !== 'object') return undefined;
    current = (current as NestedRecord)[part];
  }
  return typeof current === 'string' ? current : undefined;
}

/**
 * Hook that provides resolvers for extension settings tab names and package
 * display copy (displayName / description) with i18n support.
 */
function getLocalSettingsTabId(tab: IExtensionSettingsTab): string {
  const globalPrefix = `ext-${tab.extensionName}-`;
  return tab.id.startsWith(globalPrefix) ? tab.id.slice(globalPrefix.length) : tab.id;
}

export function useExtI18n(): {
  resolveExtTabName: (tab: IExtensionSettingsTab) => string;
  resolveExtDisplayName: (extensionName: string, fallback: string) => string;
  resolveExtDescription: (extensionName: string, fallback?: string) => string | undefined;
} {
  const { i18n } = useTranslation();
  const [extI18nData, setExtI18nData] = useState<Record<string, unknown>>({});

  useEffect(() => {
    const locale = i18n?.language;
    // Older hosts / partial test doubles may not expose the extension i18n IPC;
    // fall back to the manifest copy instead of throwing during render.
    const request = extensionsIpc?.getExtI18nForLocale;
    if (!locale || !request) return;
    void request
      .invoke({ locale })
      .then((data) => setExtI18nData(data ?? {}))
      .catch((err) => console.error('[useExtI18n] Failed to load ext i18n:', err));
  }, [i18n?.language]);

  const resolveExtTabName = useCallback(
    (tab: IExtensionSettingsTab): string => {
      const nsData = extI18nData[tab.extensionName] as NestedRecord | undefined;
      const localTabId = getLocalSettingsTabId(tab);
      if (nsData) {
        const translated =
          deepGet(nsData, `extension.settingsTabs.${localTabId}.name`) ?? deepGet(nsData, `settings.tab.${localTabId}`);
        if (translated) return translated;
      }
      return tab.label;
    },
    [extI18nData]
  );

  const resolveExtDisplayName = useCallback(
    (extensionName: string, fallback: string): string => {
      const nsData = extI18nData[extensionName] as NestedRecord | undefined;
      if (nsData) {
        const translated = deepGet(nsData, 'displayName') ?? deepGet(nsData, 'extension.displayName');
        if (translated) return translated;
      }
      return fallback;
    },
    [extI18nData]
  );

  const resolveExtDescription = useCallback(
    (extensionName: string, fallback?: string): string | undefined => {
      const nsData = extI18nData[extensionName] as NestedRecord | undefined;
      if (nsData) {
        const translated = deepGet(nsData, 'description') ?? deepGet(nsData, 'extension.description');
        if (translated) return translated;
      }
      return fallback;
    },
    [extI18nData]
  );

  return { resolveExtTabName, resolveExtDisplayName, resolveExtDescription };
}
