/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ExtensionAssetRefusal } from '@/renderer/components/extensions/ExtensionReasonMessage';
import { useExtensionAssetProbe } from '@/renderer/hooks/system/useExtensionAssetProbe';
import { useExtensionAssetSessionUrl } from '@/renderer/hooks/system/useExtensionAssetSessionUrl';
import {
  EXTENSION_PANEL_IFRAME_SANDBOX,
  isLocalExtensionAssetPath,
} from '@/renderer/hooks/system/extensionPanelCatalog';
import { useExtensionHostBridge } from '@/renderer/hooks/system/useExtensionHostBridge';

export type ExtensionPanelFrameProps = {
  id: string;
  title: string;
  extensionName: string;
  entryPoint: string;
};

/**
 * Product host for a plugin panel / work-panel view.
 *
 * Loads the entry through the verified asset-token / asset-serve channel
 * (`useExtensionAssetSessionUrl`). The iframe is an opaque origin
 * (`sandbox="allow-scripts"` only): no `allow-same-origin`, no top navigation.
 * Locale + host design tokens are posted via `aion:init` / `aion:theme`
 * (`useExtensionHostBridge`). Remote / non-asset entries are refused.
 */
export const ExtensionPanelFrame: React.FC<ExtensionPanelFrameProps> = ({ id, title, extensionName, entryPoint }) => {
  const { t } = useTranslation();
  const hostable = isLocalExtensionAssetPath(entryPoint);
  const resolvedUrl = useExtensionAssetSessionUrl(hostable ? entryPoint : undefined, extensionName);
  const probe = useExtensionAssetProbe(resolvedUrl);
  const [loading, setLoading] = useState(true);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const ready = !loading && probe.status === 'ready';

  useExtensionHostBridge({
    iframeRef,
    extensionName,
    disabled: !hostable || probe.status === 'refused',
    ready,
  });

  useEffect(() => {
    setLoading(true);
  }, [resolvedUrl]);

  if (!hostable) {
    return (
      <div
        className='w-full h-full flex items-center justify-center px-16px text-center text-t-secondary text-13px'
        data-testid='extension-panel-frame'
        data-panel-id={id}
        data-panel-unavailable='true'
      >
        {t(
          'common.extensionPanels.unavailable',
          "This panel isn't available. CSBU WorkMate can only host a verified extension asset."
        )}
      </div>
    );
  }

  if (probe.status === 'refused') {
    return (
      <div
        className='w-full h-full'
        data-testid='extension-panel-frame'
        data-panel-id={id}
        data-panel-unavailable='true'
      >
        <ExtensionAssetRefusal raw={probe.raw} />
      </div>
    );
  }

  const showLoading = loading || probe.status !== 'ready';

  return (
    <div
      className='relative w-full h-full min-h-0 bg-[var(--wm-surface-panel,var(--bg-1))]'
      data-testid='extension-panel-frame'
      data-panel-id={id}
    >
      {showLoading && (
        <div className='absolute inset-0 flex items-center justify-center text-t-secondary text-13px'>
          <span className='animate-pulse'>{t('common.extensionPanels.loading', 'Loading panel…')}</span>
        </div>
      )}
      {probe.status === 'ready' && (
        <iframe
          ref={iframeRef}
          key={id}
          src={resolvedUrl}
          title={title}
          sandbox={EXTENSION_PANEL_IFRAME_SANDBOX}
          referrerPolicy='no-referrer'
          onLoad={() => {
            if (resolvedUrl) setLoading(false);
          }}
          className='w-full h-full border-none bg-[var(--wm-surface-panel,var(--bg-1))]'
          style={{
            opacity: showLoading ? 0 : 1,
            transition: 'opacity 150ms ease-in',
          }}
          data-testid='extension-panel-iframe'
        />
      )}
    </div>
  );
};

export default ExtensionPanelFrame;
