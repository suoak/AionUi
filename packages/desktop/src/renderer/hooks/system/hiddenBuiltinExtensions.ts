/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Built-in Core packs that stay installed by the Host but are hidden from the
 * product UI (sider plugin group, workspace rail, installed-extensions list,
 * palette panel commands). Core still ships them; we do not change Core
 * release or signing. Keep Dusk & Ember (`workmate.theme-dusk-ember`) visible.
 */
export const HIDDEN_BUILTIN_EXTENSION_IDS = ['workmate.sample-checklist', 'workmate.sample-shortcuts'] as const;

export type HiddenBuiltinExtensionId = (typeof HIDDEN_BUILTIN_EXTENSION_IDS)[number];

const HIDDEN = new Set<string>(HIDDEN_BUILTIN_EXTENSION_IDS);

/** True when this extension id must not appear as a usable panel or list row. */
export function isHiddenBuiltinExtension(extensionName: string | undefined | null): boolean {
  if (!extensionName) return false;
  return HIDDEN.has(extensionName.trim());
}

export function rejectHiddenBuiltinExtensions<T extends { extensionName?: string; name?: string }>(
  items: readonly T[]
): T[] {
  return items.filter((item) => {
    const id = item.extensionName ?? item.name;
    return !isHiddenBuiltinExtension(id);
  });
}
