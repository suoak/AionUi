/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import {
  HIDDEN_BUILTIN_EXTENSION_IDS,
  isHiddenBuiltinExtension,
  rejectHiddenBuiltinExtensions,
} from '@/renderer/hooks/system/hiddenBuiltinExtensions';

describe('hiddenBuiltinExtensions', () => {
  it('hides the two sample packs and keeps the theme pack', () => {
    expect(HIDDEN_BUILTIN_EXTENSION_IDS).toContain('workmate.sample-checklist');
    expect(HIDDEN_BUILTIN_EXTENSION_IDS).toContain('workmate.sample-shortcuts');
    expect(isHiddenBuiltinExtension('workmate.sample-checklist')).toBe(true);
    expect(isHiddenBuiltinExtension('workmate.sample-shortcuts')).toBe(true);
    expect(isHiddenBuiltinExtension('workmate.theme-dusk-ember')).toBe(false);
    expect(isHiddenBuiltinExtension('acme.other')).toBe(false);
  });

  it('filters lists by extensionName or name', () => {
    const panels = [
      { extensionName: 'workmate.sample-shortcuts', id: 'a' },
      { extensionName: 'workmate.theme-dusk-ember', id: 'b' },
      { extensionName: 'workmate.sample-checklist', id: 'c' },
    ];
    expect(rejectHiddenBuiltinExtensions(panels).map((p) => p.id)).toEqual(['b']);
    expect(
      rejectHiddenBuiltinExtensions([{ name: 'workmate.sample-checklist' }, { name: 'workmate.theme-dusk-ember' }]).map(
        (e) => e.name
      )
    ).toEqual(['workmate.theme-dusk-ember']);
  });
});
