/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * 3.0 V10: every en-US key is referenced by the desktop sources, so the 13
 * locales carry no dead strings. Uses the same analysis as check-i18n.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import i18nConfig from '@/common/config/i18n-config.json';

const require = createRequire(import.meta.url);
const { findUnreferencedKeys } = require('../../../scripts/i18n-references.js') as {
  findUnreferencedKeys: (root: string, keys: Iterable<string>) => string[];
};

const ROOT = path.resolve(__dirname, '../../..');
const SOURCE_DIR = path.join(ROOT, 'packages/desktop/src');
const LOCALES_DIR = path.join(SOURCE_DIR, 'renderer/services/i18n/locales');

function flatten(value: Record<string, unknown>, prefix: string, out: string[] = []): string[] {
  for (const [key, child] of Object.entries(value)) {
    const fullKey = `${prefix}.${key}`;
    if (child && typeof child === 'object') flatten(child as Record<string, unknown>, fullKey, out);
    else out.push(fullKey);
  }
  return out;
}

function referenceKeys(): string[] {
  return i18nConfig.modules.flatMap((moduleName) => {
    const file = path.join(LOCALES_DIR, i18nConfig.referenceLanguage, `${moduleName}.json`);
    return flatten(JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>, moduleName);
  });
}

describe('no orphan i18n keys (3.0 V10)', () => {
  it('every reference-locale key is used by the desktop sources', () => {
    expect(findUnreferencedKeys(SOURCE_DIR, referenceKeys())).toEqual([]);
  });

  it('treats template prefixes, parent objects and plural bases as references', () => {
    const dir = fs.mkdtempSync(path.join(ROOT, 'node_modules', '.v10-orphans-'));
    try {
      fs.writeFileSync(
        path.join(dir, 'sample.tsx'),
        [
          't(`tools.titles.${name}`);',
          "t('tools.labels.' + name);",
          "const base = 'agent.templates.review';",
          "t('messages.more', { count });",
        ].join('\n')
      );
      const keys = [
        'tools.titles.web_search',
        'tools.labels.read',
        'agent.templates.review.name',
        'messages.more_one',
        'messages.more_other',
        'messages.unused',
      ];
      expect(findUnreferencedKeys(dir, keys)).toEqual(['messages.unused']);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
