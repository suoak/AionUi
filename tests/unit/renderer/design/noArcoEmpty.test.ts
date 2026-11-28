/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * 3.0 V6: every empty state goes through the design-system `EmptyState`
 * (icon + one sentence + at most one real action). Arco's bare `<Empty>`
 * must not come back.
 */

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const rendererDir = path.resolve(__dirname, '../../../../packages/desktop/src/renderer');

const walk = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return /\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts') ? [full] : [];
  });

const ARCO_IMPORT = /import\s*\{([^}]*)\}\s*from\s*'@arco-design\/web-react'/g;

describe('empty states', () => {
  it('no renderer file imports Arco Empty', () => {
    const offenders = walk(rendererDir).filter((file) => {
      const source = fs.readFileSync(file, 'utf8');
      for (const match of source.matchAll(ARCO_IMPORT)) {
        if (match[1].split(',').some((name) => name.trim() === 'Empty')) return true;
      }
      return false;
    });
    expect(offenders.map((file) => path.relative(rendererDir, file))).toEqual([]);
  });
});
