/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * 3.0 V10: no hard-coded English UI copy in renderer JSX. Sibling of
 * noHardcodedCjk.test.ts. Parses every renderer .tsx file and flags
 *  - JSX text nodes,
 *  - string literals rendered as JSX children ({' text '}),
 *  - string-literal values of user-facing attributes (aria-label, title,
 *    alt, placeholder, label, tooltip, content, okText, cancelText, …),
 * when they contain a word. The allowlist is exact strings per file and only
 * holds product names, language endonyms, protocol and region names, sample
 * placeholders and the development-only component showcase.
 */

import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const rendererDir = path.resolve(__dirname, '../../../packages/desktop/src/renderer');
const WORD = /[A-Za-z]{2,}/;
const UI_ATTRIBUTES = new Set([
  'aria-label',
  'title',
  'alt',
  'placeholder',
  'label',
  'tooltip',
  'content',
  'okText',
  'cancelText',
  'description',
  'subtitle',
  'emptyText',
]);

/** Elements whose children are code, not copy. */
const NON_UI_ELEMENTS = new Set(['style', 'script']);

const AWS_REGIONS = [
  'US East (N. Virginia)',
  'US West (Oregon)',
  'Europe (Ireland)',
  'Europe (Frankfurt)',
  'Asia Pacific (Singapore)',
  'Asia Pacific (Tokyo)',
  'Asia Pacific (Sydney)',
  'Canada (Central)',
];

/** Relative path → exact strings allowed, with the reason. */
const ALLOWLIST: Record<string, { strings: string[]; reason: string }> = {
  'components/Markdown/MermaidBlock.tsx': { strings: ['<mermaid>'], reason: 'code language label' },
  'components/Markdown/WavedromBlock.tsx': { strings: ['<wavedrom>'], reason: 'code language label' },
  'components/layout/Layout.tsx': { strings: ['CSBU WorkMate'], reason: 'product name' },
  'components/settings/SettingsModal/contents/AboutModalContent.tsx': {
    strings: ['CSBU WorkMate'],
    reason: 'product name',
  },
  'components/settings/LanguageSwitcher.tsx': {
    strings: ['Türkçe', 'Português (BR)', 'Deutsch', 'Español', 'Français', 'English'],
    reason: 'language endonyms',
  },
  'components/settings/SettingsModal/contents/ModelModalContent.tsx': { strings: ['ms'], reason: 'unit symbol' },
  'components/settings/SettingsModal/contents/SystemModalContent/DevSettings.tsx': {
    strings: ['http://127.0.0.1:', 'chrome-devtools', 'playwright'],
    reason: 'URL and MCP server identifiers',
  },
  'components/settings/SettingsModal/contents/SystemModalContent/RemoteHostSshSection.tsx': {
    strings: ['user@gpu-box', '~/.ssh/id_ed25519'],
    reason: 'sample SSH values',
  },
  'components/settings/SettingsModal/contents/WebuiModalContent.tsx': { strings: ['WebUI'], reason: 'product name' },
  'components/workspace/webFsPicker.tsx': { strings: ['/path/to/folder'], reason: 'sample path' },
  'pages/conversation/components/taskReview/TaskReviewPanel.tsx': { strings: ['SHA-256'], reason: 'algorithm name' },
  'pages/settings/components/AddPlatformModal.tsx': {
    strings: [...AWS_REGIONS, 'AKIA...', 'default'],
    reason: 'AWS region names, sample access key and profile',
  },
  'pages/settings/components/EditModeModal.tsx': {
    strings: [...AWS_REGIONS, 'AKIA...', 'default'],
    reason: 'AWS region names, sample access key and profile',
  },
  'pages/settings/components/JsonImportModal.tsx': { strings: ['<json-sample>'], reason: 'sample JSON config' },
  'pages/skill-evolution/SkillEvolutionCreatePage.tsx': {
    strings: ['workmate-weekly-report'],
    reason: 'sample skill identifier',
  },
  'pages/tasks/GithubIssueImportModal.tsx': { strings: ['owner/name'], reason: 'sample repository' },
};

/** Development-only routes (see the showcase check in noHardcodedCjk.test.ts). */
const DEV_ONLY_FILES = new Set(['pages/dev/ComponentsShowcase.tsx']);

const walk = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return full.includes(path.join('services', 'i18n')) ? [] : walk(full);
    return entry.name.endsWith('.tsx') ? [full] : [];
  });

const normalize = (text: string): string => {
  const trimmed = text.trim().replace(/\s+/g, ' ');
  return trimmed.startsWith('{') && trimmed.includes('"') ? '<json-sample>' : trimmed;
};

const literalText = (node: ts.Node | undefined): string | null =>
  node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) ? node.text : null;

export const findHardcodedEnglish = (source: string, fileName = 'file.tsx'): string[] => {
  const sourceFile = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const hits: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxElement(node) && NON_UI_ELEMENTS.has(node.openingElement.tagName.getText(sourceFile))) return;
    if (ts.isJsxText(node) && WORD.test(node.text)) hits.push(normalize(node.text));
    if (ts.isJsxExpression(node) && node.parent && !ts.isJsxAttribute(node.parent)) {
      const text = literalText(node.expression);
      if (text !== null && WORD.test(text)) hits.push(normalize(text));
    }
    if (ts.isJsxAttribute(node) && node.initializer && UI_ATTRIBUTES.has(node.name.getText(sourceFile))) {
      const text = ts.isJsxExpression(node.initializer)
        ? literalText(node.initializer.expression)
        : literalText(node.initializer);
      if (text !== null && WORD.test(text)) hits.push(normalize(text));
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return hits;
};

describe('no hard-coded English UI copy in renderer JSX (3.0 V10)', () => {
  const found = new Map<string, string[]>();
  for (const file of walk(rendererDir)) {
    const rel = path.relative(rendererDir, file).split(path.sep).join('/');
    if (DEV_ONLY_FILES.has(rel)) continue;
    const hits = findHardcodedEnglish(fs.readFileSync(file, 'utf8'), file);
    if (hits.length > 0) found.set(rel, hits);
  }

  it('flags JSX text, rendered literals and user-facing attributes', () => {
    const sample = [
      "const A = () => <div title='Reset zoom' aria-label={'Close'}>",
      "  Fit {' · Skills '} <img alt='' /> <span className='flex gap-2px'>{t('x')}</span>",
      "</div>; const B = () => <style>{'.a { color: red; }'}</style>;",
    ].join('\n');
    expect(findHardcodedEnglish(sample)).toEqual(['Reset zoom', 'Close', 'Fit', '· Skills']);
  });

  it('only allowlisted strings appear outside i18n keys', () => {
    const offenders = [...found].flatMap(([file, hits]) =>
      hits.filter((hit) => !ALLOWLIST[file]?.strings.includes(hit)).map((hit) => `${file}: ${hit}`)
    );
    expect(offenders).toEqual([]);
  });

  it('the allowlist has no stale entries', () => {
    const stale = Object.entries(ALLOWLIST).flatMap(([file, { strings }]) =>
      strings.filter((s) => !found.get(file)?.includes(s)).map((s) => `${file}: ${s}`)
    );
    expect(stale).toEqual([]);
  });
});
