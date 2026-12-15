/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import WebviewHost from '@/renderer/components/media/WebviewHost';
import { ExtensionAssetRefusal } from '@/renderer/components/extensions/ExtensionReasonMessage';
import { useExtensionAssetProbe } from '@/renderer/hooks/system/useExtensionAssetProbe';
import { useExtensionAssetSessionUrl } from '@/renderer/hooks/system/useExtensionAssetSessionUrl';
import { EXTENSION_SETTINGS_IFRAME_SANDBOX } from '@/renderer/hooks/system/extensionPanelCatalog';
import { useExtensionHostBridge } from '@/renderer/hooks/system/useExtensionHostBridge';

const isExternalSettingsUrl = (url?: string): boolean => /^https?:\/\//i.test(url || '');

interface ExtensionSettingsTabContentProps {
  /** Backend-served local page URL or external https:// URL */
  url: string;
  /** Tab ID for keying */
  tabId: string;
  /** Source extension name */
  extensionName: string;
}

/**
 * Renders an extension-contributed settings tab page.
 * - External URLs (https://) → WebviewHost with link interception, navigation, partition cache.
 * - Backend-served local URLs → sandboxed iframe with postMessage bridge (locale + host tokens).
 */
const ExtensionSettingsTabContent: React.FC<ExtensionSettingsTabContentProps> = ({ url, tabId, extensionName }) => {
  const { t } = useTranslation();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [loading, setLoading] = useState(true);
  const resolvedUrl = useExtensionAssetSessionUrl(url, extensionName);
  const isExternalTab = isExternalSettingsUrl(resolvedUrl);
  const probe = useExtensionAssetProbe(isExternalTab ? undefined : resolvedUrl);
  const ready = !loading && probe.status === 'ready';

  useExtensionHostBridge({
    iframeRef,
    extensionName,
    disabled: isExternalTab || probe.status === 'refused',
    ready,
  });

  useEffect(() => {
    setLoading(true);
  }, [resolvedUrl]);

  return (
    <div className='relative w-full h-full min-h-200px bg-[var(--wm-surface-panel,var(--bg-1))]'>
      {isExternalTab ? (
        <WebviewHost
          key={tabId}
          url={resolvedUrl ?? ''}
          id={tabId}
          partition={`persist:ext-settings-${tabId}`}
          style={{ minHeight: '200px' }}
        />
      ) : probe.status === 'refused' ? (
        <ExtensionAssetRefusal raw={probe.raw} />
      ) : (
        <>
          {(loading || probe.status !== 'ready') && (
            <div className='absolute inset-0 flex items-center justify-center text-t-secondary text-14px'>
              <span className='animate-pulse'>{t('settings.extensionSettings.loading')}</span>
            </div>
          )}
          {probe.status === 'ready' && (
            <iframe
              ref={iframeRef}
              key={tabId}
              src={resolvedUrl}
              onLoad={() => {
                if (resolvedUrl) setLoading(false);
              }}
              sandbox={EXTENSION_SETTINGS_IFRAME_SANDBOX}
              referrerPolicy='no-referrer'
              className='w-full h-full border-none bg-[var(--wm-surface-panel,var(--bg-1))]'
              style={{ opacity: loading ? 0 : 1, minHeight: '200px' }}
              title={tabId}
              data-testid='extension-settings-iframe'
            />
          )}
        </>
      )}
    </div>
  );
};

export default ExtensionSettingsTabContent;
