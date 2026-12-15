/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import {
  PLUGIN_HOST_THEME_VARS,
  PLUGIN_PANEL_BASE_CSS,
  readPluginHostTheme,
} from '@/renderer/hooks/system/pluginHostTheme';

describe('pluginHostTheme', () => {
  it('lists the semantic tokens panels should consume', () => {
    expect(PLUGIN_HOST_THEME_VARS).toContain('--wm-surface-panel');
    expect(PLUGIN_HOST_THEME_VARS).toContain('--wm-text-primary');
    expect(PLUGIN_HOST_THEME_VARS).toContain('--primary');
  });

  it('builds cssText from the live document', () => {
    document.documentElement.style.setProperty('--bg-1', 'rgb(1, 2, 3)');
    document.documentElement.style.setProperty('--wm-text-primary', '#111');
    document.documentElement.setAttribute('data-theme', 'light');
    const theme = readPluginHostTheme();
    expect(theme.colorScheme).toBe('light');
    expect(theme.vars['--bg-1']).toMatch(/1/);
    expect(theme.cssText).toContain('color-scheme: light');
    expect(theme.cssText).toContain('--bg-1:');
    expect(PLUGIN_PANEL_BASE_CSS).toContain('wm-surface-panel');
  });
});
