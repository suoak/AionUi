/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { configService } from '@/common/config/configService';
import { ipcBridge } from '@/common';
import { classicDefaultMigrationTarget, resolveActiveTheme } from '@/common/theme/resolveTheme';
import { applyTheme, seedElectronTheme, setActiveTheme } from '@/renderer/utils/theme/applyTheme';
import { getSystemPrefersDark } from '@/renderer/utils/theme/systemAppearance';
import { startSystemThemeWatcher } from '@/renderer/utils/theme/systemThemeWatcher';
import { BUILTIN_THEMES } from '@renderer/theme/builtinThemes';
import { DEFAULT_THEME_ID } from '@/common/theme/constants';
import type { Theme } from '@/common/theme/types';
import { useCallback, useEffect, useState } from 'react';

const APPEARANCE_CACHE_KEY = '__csbu_workmate_theme';

function cacheAppearance(theme: Theme): void {
  try {
    localStorage.setItem(APPEARANCE_CACHE_KEY, theme.appearance);
  } catch {
    /* noop */
  }
}

function getPersistedActiveId(): string {
  return (configService.get('theme.activeId') as string) || DEFAULT_THEME_ID;
}

/**
 * One-time: users with no stored theme, or still on the Ember / Dusk defaults
 * (`light`, `dark`, `system`), move to the matching classic selection. Runs once per
 * profile (flag `theme.classicDefaultMigrated`), so picking Ember / Dusk afterwards sticks.
 * Returns the stored id to use for this launch.
 */
async function migrateToClassicDefault(): Promise<string> {
  const stored = configService.get('theme.activeId') as string | undefined;
  if (configService.get('theme.classicDefaultMigrated') === true) return stored || DEFAULT_THEME_ID;
  const target = classicDefaultMigrationTarget(stored);
  try {
    if (target !== stored) await configService.set('theme.activeId', target);
    await configService.set('theme.classicDefaultMigrated', true);
  } catch (e) {
    // Keep the classic look for this launch; the next launch retries the write.
    console.error('classic default migration failed', e);
  }
  return target;
}

async function initActiveTheme(): Promise<Theme> {
  try {
    await configService.whenReady();
    const activeId = await migrateToClassicDefault();
    const userThemes = (configService.get('theme.userThemes') as Theme[]) ?? [];
    const resolved = resolveActiveTheme(activeId, [...BUILTIN_THEMES, ...userThemes], getSystemPrefersDark());
    applyTheme(resolved);
    cacheAppearance(resolved);
    // Seed the main-process relay so other surfaces (markdown shadow DOM, pet windows) can pull it.
    void seedElectronTheme(resolved).catch(() => {});
    return resolved;
  } catch (e) {
    console.error('init theme failed', e);
    const fallback = resolveActiveTheme(DEFAULT_THEME_ID, BUILTIN_THEMES);
    applyTheme(fallback);
    return fallback;
  }
}

let initialPromise: Promise<Theme> | null = null;
if (typeof window !== 'undefined') initialPromise = initActiveTheme();

/**
 * Returns [resolvedActiveTheme, selectThemeById, rawActiveId]. `rawActiveId` may be the
 * `system` sentinel while the resolved theme is the Light/Dark builtin — the gallery
 * highlights cards by `rawActiveId`.
 */
const useTheme = (): [Theme | null, (activeId: string) => Promise<void>, string | null] => {
  const [active, setActive] = useState<Theme | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    initialPromise
      ?.then((t) => {
        if (mounted) {
          setActive(t);
          setActiveId(getPersistedActiveId());
        }
      })
      .catch((e) => console.error('init theme failed', e));
    const off = ipcBridge.theme.changed.on((t: Theme) => {
      applyTheme(t);
      if (mounted) {
        setActive((prev) => (prev?.id === t.id ? prev : t));
        // Best-effort: config was persisted before the broadcast, fall back to the resolved id.
        setActiveId((configService.get('theme.activeId') as string) || t.id);
      }
      cacheAppearance(t);
    });
    const offSystemWatch = startSystemThemeWatcher();
    return () => {
      mounted = false;
      off?.();
      offSystemWatch();
    };
  }, []);

  const select = useCallback(async (selectedId: string) => {
    const resolved = await setActiveTheme(selectedId);
    setActive(resolved);
    setActiveId(selectedId);
    cacheAppearance(resolved);
  }, []);

  return [active, select, activeId];
};

export default useTheme;
