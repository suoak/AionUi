/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { classicThemeIdFor } from '@/common/theme/resolveTheme';

/**
 * Whether the 3.0 "new look" restore offer applies: the selection follows the
 * new defaults (Light → Ember, Dark → Dusk, Follow System) and the offer was
 * not made yet. Users on a classic, decorative or custom theme never get it.
 * Shown inside "What's new" (pages/guid/firstRun) since 3.0 V6.
 */
export function shouldShowThemeRefreshNotice(activeId: string, alreadyShown: boolean): boolean {
  return !alreadyShown && classicThemeIdFor(activeId) !== null;
}
