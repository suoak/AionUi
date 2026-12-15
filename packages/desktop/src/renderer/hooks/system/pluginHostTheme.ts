/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Host design tokens for sandboxed extension iframes (panels + settings tabs).
 * Opaque-origin frames cannot read host CSS; the host posts these via `aion:init`
 * / `aion:theme` so panels can `applyPluginHostTheme(cssText)` on `:root`.
 */

/** CSS custom properties mirrored from the live host document. */
export const PLUGIN_HOST_THEME_VARS = [
  '--bg-base',
  '--bg-1',
  '--bg-2',
  '--bg-3',
  '--bg-hover',
  '--bg-active',
  '--text-primary',
  '--text-secondary',
  '--text-disabled',
  '--color-text-1',
  '--primary',
  '--success',
  '--warning',
  '--danger',
  '--info',
  '--border-base',
  '--border-light',
  '--brand',
  '--brand-light',
  '--brand-hover',
  '--fill',
  '--fill-0',
  '--wm-surface-canvas',
  '--wm-surface-sidebar',
  '--wm-surface-panel',
  '--wm-surface-raised',
  '--wm-text-primary',
  '--wm-text-secondary',
  '--wm-text-tertiary',
  '--wm-border-subtle',
  '--wm-border-default',
  '--wm-border-strong',
] as const;

export type PluginHostThemePayload = {
  /** Resolved color-scheme hint for `color-scheme` / prefers. */
  colorScheme: 'light' | 'dark';
  /** Map of CSS variable name → computed value. */
  vars: Record<string, string>;
  /** Ready-to-apply `:root { … }` block. */
  cssText: string;
};

function readColorScheme(): 'light' | 'dark' {
  if (typeof document === 'undefined') return 'light';
  const root = document.documentElement;
  const theme = root.getAttribute('data-theme');
  if (theme === 'dark') return 'dark';
  if (theme === 'light') return 'light';
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** Snapshot host tokens for a panel/settings iframe (safe to call in the browser only). */
export function readPluginHostTheme(): PluginHostThemePayload {
  if (typeof document === 'undefined' || !document.documentElement) {
    return { colorScheme: 'light', vars: {}, cssText: ':root {}' };
  }
  const styles = getComputedStyle(document.documentElement);
  const vars: Record<string, string> = {};
  for (const name of PLUGIN_HOST_THEME_VARS) {
    const value = styles.getPropertyValue(name).trim();
    if (value) vars[name] = value;
  }
  const colorScheme = readColorScheme();
  const lines = Object.entries(vars).map(([k, v]) => `  ${k}: ${v};`);
  const cssText = `:root {\n  color-scheme: ${colorScheme};\n${lines.join('\n')}\n}`;
  return { colorScheme, vars, cssText };
}

/**
 * CSS a cooperating panel can apply after receiving `aion:init` / `aion:theme`.
 * Kept as a string for unit tests and docs; panels apply `payload.cssText`.
 */
export const PLUGIN_PANEL_BASE_CSS = `/* WorkMate plugin panel base — apply host tokens from aion:init.theme.cssText */
html, body {
  margin: 0;
  background: var(--wm-surface-panel, var(--bg-1, #f9fafb));
  color: var(--wm-text-primary, var(--text-primary, #000));
  font: 14px/1.5 system-ui, -apple-system, 'Segoe UI', Roboto, 'PingFang SC', 'Microsoft YaHei', sans-serif;
}
button, input, select, textarea {
  font: inherit;
  color: inherit;
}
`;
