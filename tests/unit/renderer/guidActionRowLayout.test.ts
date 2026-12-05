/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(
  resolve(__dirname, '../../../packages/desktop/src/renderer/pages/guid/index.module.css'),
  'utf8'
);

/** The first top-level `.actionRow { … }` rule, the desktop base layout. */
const baseRule = (selector: string) => {
  const match = css.match(new RegExp(`^${selector.replace('.', '\\.')} \\{([^}]*)\\}`, 'm'));
  return match?.[1] ?? '';
};

describe('home composer action row', () => {
  // A 900px window with the sidebar and a side panel open leaves the composer ~300px wide; the
  // agent picker and the model / permission / send group used to overlap there.
  it('wraps the submit group onto its own line when the composer is narrow', () => {
    const rule = baseRule('.actionRow');
    expect(rule).toMatch(/flex-wrap:\s*wrap;/);
    expect(rule).toMatch(/gap:\s*6px 8px;/);
  });
});
