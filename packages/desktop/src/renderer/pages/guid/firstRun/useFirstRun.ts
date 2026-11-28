/**
 * @license
 * Copyright 2026 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { ipcBridge } from '@/common';
import { configService } from '@/common/config/configService';
import { useCallback, useEffect, useState } from 'react';
import { decideFirstRunMode, type FirstRunMode } from './firstRunModel';

/**
 * Which one-time 3.0 intro to show on the home, if any. E2E runs never see
 * it so packaged acceptance keeps a clear home.
 */
export const useFirstRun = (): { mode: FirstRunMode | null; finish: () => void } => {
  const [mode, setMode] = useState<FirstRunMode | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.__workMateE2ETest) return;
    let cancelled = false;
    void (async () => {
      await configService.whenReady();
      if (cancelled || configService.get('onboarding.v3Shown') === true) return;
      const conversationCount = await ipcBridge.database.getUserConversations
        .invoke({ limit: 1 })
        .then((result): number | null => (Array.isArray(result?.items) ? result.items.length : null))
        .catch((): null => null);
      if (cancelled) return;
      setMode(
        decideFirstRunMode({
          shown: configService.get('onboarding.v3Shown') === true,
          conversationCount,
          themeNoticeShown: configService.get('theme.refreshNoticeShown') === true,
          hasLastAssistant: Boolean(configService.get('guid.lastAssistantId')),
        })
      );
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const finish = useCallback(() => {
    setMode(null);
    // Both intros cover the new look, so the old one-off theme notice is done too.
    void configService.set('onboarding.v3Shown', true);
    void configService.set('theme.refreshNoticeShown', true);
  }, []);

  return { mode, finish };
};
