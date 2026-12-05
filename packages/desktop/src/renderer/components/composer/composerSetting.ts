/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { configService } from '@/common/config/configService';

export const UNIFIED_COMPOSER_CONFIG_KEY = 'ui.unifiedComposer' as const;

const read = (): boolean => configService.get(UNIFIED_COMPOSER_CONFIG_KEY) === true;

/**
 * 3.0 V5 preview switch for the unified Composer. Off by default: until it is
 * turned on, conversations keep the existing send boxes untouched.
 */
export const useUnifiedComposerEnabled = (): [boolean, (enabled: boolean) => Promise<void>] => {
  const [enabled, setEnabled] = useState<boolean>(read);

  useEffect(() => {
    let mounted = true;
    const sync = () => {
      if (mounted) setEnabled(read());
    };
    void configService
      .whenReady()
      .then(sync)
      .catch((): void => {});
    const off = configService.subscribe(UNIFIED_COMPOSER_CONFIG_KEY, sync);
    return () => {
      mounted = false;
      off();
    };
  }, []);

  const update = useCallback(async (next: boolean) => {
    try {
      await configService.set(UNIFIED_COMPOSER_CONFIG_KEY, next);
    } catch (error) {
      console.error('Failed to save the composer preference:', error);
    }
  }, []);

  return [enabled, update];
};

/**
 * Whether a conversation renders the new composer: only with the preview setting
 * on, for a single (non-team) conversation on a desktop-width layout. Team
 * columns and mobile keep the existing send box.
 */
export const shouldUseUnifiedComposer = ({
  enabled,
  team,
  isMobile,
}: {
  enabled: boolean;
  team: boolean;
  isMobile: boolean;
}): boolean => enabled && !team && !isMobile;
