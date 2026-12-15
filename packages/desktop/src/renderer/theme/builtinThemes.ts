/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Theme } from '@/common/theme/types';
import { LIGHT_THEME_ID, DARK_THEME_ID, CLASSIC_LIGHT_THEME_ID, CLASSIC_DARK_THEME_ID } from '@/common/theme/constants';

import emberCss from './default/ember.css?raw';
import duskCss from './default/dusk.css?raw';

import {
  misakaMikotoCover,
  helloKittyCover,
  retroWindowsCover,
  y2kJpCover,
  retromaObsidianBookCover,
} from '@renderer/pages/settings/AppearanceSettings/themeCovers';

import misakaMikotoCss from '@renderer/pages/settings/AppearanceSettings/presets/misaka-mikoto.css?raw';
import helloKittyCss from '@renderer/pages/settings/AppearanceSettings/presets/hello-kitty.css?raw';
import retroWindowsCss from '@renderer/pages/settings/AppearanceSettings/presets/retro-windows.css?raw';
import retromaY2kCss from '@renderer/pages/settings/AppearanceSettings/presets/retroma-y2k.css?raw';
import retromaObsidianBookCss from '@renderer/pages/settings/AppearanceSettings/presets/retroma-obsidian-book.css?raw';
import discourseHorizonCss from '@renderer/pages/settings/AppearanceSettings/presets/discourse-horizon.css?raw';
import glitteringInputFieldCss from '@renderer/pages/settings/AppearanceSettings/presets/glittering-input-field.css?raw';

const T0 = 0;

const decorative = (id: string, name: string, appearance: Theme['appearance'], css: string, cover?: string): Theme => ({
  id,
  name,
  appearance,
  css,
  cover,
  builtin: true,
  created_at: T0,
  updated_at: T0,
});

/**
 * Built-in themes, in gallery order:
 *  - `classic-light` / `classic-dark` are the pre-3.0 palette with no overrides
 *    (neutral gray / white surfaces); the default look.
 *  - `light` / `dark` are Ember and Dusk, kept selectable.
 *    Existing selections still on `light`, `dark` or `system` move to the matching
 *    classic selection once (see `classicDefaultMigrationTarget`).
 *  - The rest are decorative presets, shown under a collapsed "More themes" group.
 */
export const BUILTIN_THEMES: Theme[] = [
  {
    id: CLASSIC_LIGHT_THEME_ID,
    name: 'Classic Light',
    appearance: 'light',
    builtin: true,
    created_at: T0,
    updated_at: T0,
  },
  {
    id: CLASSIC_DARK_THEME_ID,
    name: 'Classic Dark',
    appearance: 'dark',
    builtin: true,
    created_at: T0,
    updated_at: T0,
  },
  {
    id: LIGHT_THEME_ID,
    name: 'Ember',
    appearance: 'light',
    css: emberCss,
    builtin: true,
    created_at: T0,
    updated_at: T0,
  },
  { id: DARK_THEME_ID, name: 'Dusk', appearance: 'dark', css: duskCss, builtin: true, created_at: T0, updated_at: T0 },
  decorative('misaka-mikoto-theme', 'Misaka Mikoto Theme', 'light', misakaMikotoCss, misakaMikotoCover),
  decorative('hello-kitty', 'Hello Kitty', 'light', helloKittyCss, helloKittyCover),
  decorative('retro-windows', 'Retro Windows', 'light', retroWindowsCss, retroWindowsCover),
  decorative('retroma-y2k-jp-v42-pure', 'Y2K电子账本 by 椰树女王', 'light', retromaY2kCss, y2kJpCover),
  decorative(
    'retroma-obsidian-book',
    'Retroma Obsidian Book',
    'dark',
    retromaObsidianBookCss,
    retromaObsidianBookCover
  ),
  decorative('discourse-horizon', 'Discourse Horizon', 'light', discourseHorizonCss),
  decorative('glittering-input-field', 'Glittering Input Field', 'light', glitteringInputFieldCss),
];

export const BUILTIN_THEME_IDS = new Set(BUILTIN_THEMES.map((t) => t.id));

/** Built-in ids shown in the primary row of the theme gallery (everything else is "More themes"). */
export const PRIMARY_BUILTIN_THEME_IDS: ReadonlySet<string> = new Set([
  CLASSIC_LIGHT_THEME_ID,
  CLASSIC_DARK_THEME_ID,
  LIGHT_THEME_ID,
  DARK_THEME_ID,
]);

/** Decorative presets: built-in, but not part of the primary row. */
export const DECORATIVE_THEME_IDS: ReadonlySet<string> = new Set(
  BUILTIN_THEMES.filter((t) => !PRIMARY_BUILTIN_THEME_IDS.has(t.id)).map((t) => t.id)
);

/**
 * Extension-contributed themes that a built-in theme now ships by default. The
 * Core built-in pack `workmate.theme-dusk-ember` still contributes "Dusk & Ember";
 * since 3.0 the same palette is the built-in Ember / Dusk pair, so the gallery
 * hides the pack's card (unless it is the active theme, so nobody loses a
 * selection). Ids follow Core's `ext-<extension>-<theme>` format.
 */
export const SUPERSEDED_EXTENSION_THEME_IDS: ReadonlySet<string> = new Set([
  'ext-workmate.theme-dusk-ember-dusk-ember',
]);
