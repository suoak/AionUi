/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';

/**
 * The preview panel pulls in every viewer/editor (CodeMirror, diff2html,
 * presentation studio, office watch, ...). The app shell and chat layout only
 * mount it once a preview is actually open, so load it on demand instead of
 * shipping it with the first paint.
 */
export const LazyPreviewPanel = React.lazy(async () => {
  const mod = await import('./PreviewPanel');
  return { default: mod.default };
});

/** Neutral classic-gray placeholder that fills the preview region without layout shift. */
export const PreviewPanelFallback: React.FC = () => (
  <div aria-hidden='true' data-testid='preview-panel-loading' className='h-full w-full bg-fill-1' />
);
