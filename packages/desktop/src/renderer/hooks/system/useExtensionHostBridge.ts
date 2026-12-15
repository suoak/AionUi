/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { extensions as extensionsIpc } from '@/common/adapter/ipcBridge';
import { readPluginHostTheme } from './pluginHostTheme';

type BridgeOptions = {
  iframeRef: RefObject<HTMLIFrameElement | null>;
  extensionName: string | undefined;
  /** When true, skip posting (external https tabs). */
  disabled?: boolean;
  /** Re-post when this becomes false after load. */
  ready?: boolean;
};

/**
 * Shared opaque-iframe bridge: locale + host design tokens via `aion:init`,
 * and answers `aion:get-locale` / `aion:get-theme`.
 */
export function useExtensionHostBridge({ iframeRef, extensionName, disabled, ready = true }: BridgeOptions): void {
  const { i18n } = useTranslation();

  const postInit = useCallback(async () => {
    if (disabled || !extensionName) return;
    const frameWindow = iframeRef.current?.contentWindow;
    if (!frameWindow) return;
    try {
      const mergedI18n = await extensionsIpc.getExtI18nForLocale.invoke({ locale: i18n.language });
      const translations = (mergedI18n?.[extensionName] as Record<string, unknown> | undefined) ?? {};
      const theme = readPluginHostTheme();
      frameWindow.postMessage(
        {
          type: 'aion:init',
          locale: i18n.language,
          extensionName,
          translations,
          theme,
        },
        '*'
      );
    } catch (err) {
      console.error('[useExtensionHostBridge] Failed to post aion:init:', err);
    }
  }, [disabled, extensionName, i18n.language, iframeRef]);

  const postTheme = useCallback(() => {
    if (disabled) return;
    const frameWindow = iframeRef.current?.contentWindow;
    if (!frameWindow) return;
    frameWindow.postMessage({ type: 'aion:theme', theme: readPluginHostTheme() }, '*');
  }, [disabled, iframeRef]);

  useEffect(() => {
    if (disabled) return;
    const onMessage = (event: MessageEvent) => {
      const frameWindow = iframeRef.current?.contentWindow;
      if (!frameWindow || event.source !== frameWindow) return;
      const data = event.data as { type?: string } | undefined;
      if (!data?.type) return;
      if (data.type === 'aion:get-locale') {
        void postInit();
        return;
      }
      if (data.type === 'aion:get-theme') {
        postTheme();
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [disabled, iframeRef, postInit, postTheme]);

  useEffect(() => {
    if (!disabled && ready) void postInit();
  }, [disabled, ready, postInit]);

  // Re-push tokens when the host theme/appearance class changes.
  useEffect(() => {
    if (disabled) return;
    const root = document.documentElement;
    const obs = new MutationObserver(() => postTheme());
    obs.observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-color-scheme', 'class'] });
    return () => obs.disconnect();
  }, [disabled, postTheme]);
}
