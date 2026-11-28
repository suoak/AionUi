/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { configService } from '@/common/config/configService';
import { isElectronDesktop } from '@/renderer/utils/platform';
import { useNeedsYou } from './needsYouStore';

const badgeApi = (): ((count: number) => void) | null => {
  if (!isElectronDesktop()) return null;
  const fn = window.electronAPI?.setAppBadgeCount;
  return typeof fn === 'function' ? fn : null;
};

/**
 * 3.0 V9: mirror the shared "needs you" count on the Dock / launcher icon
 * (desktop only, `system.appBadgeEnabled`, default on). Cleared when off.
 */
export const useAppBadge = (): void => {
  const supported = badgeApi() !== null;
  const [enabled, setEnabled] = useState(() => configService.get('system.appBadgeEnabled') !== false);

  useEffect(() => configService.subscribe('system.appBadgeEnabled', (value) => setEnabled(value !== false)), []);

  const { count } = useNeedsYou(supported && enabled);

  useEffect(() => {
    const set = badgeApi();
    if (!set) return;
    set(enabled ? count : 0);
  }, [enabled, count]);

  useEffect(
    () => () => {
      badgeApi()?.(0);
    },
    []
  );
};
