/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Finds i18n keys that no source file references, so check-i18n and the unit
 * guard can hold the locale files at zero orphans (3.0 V10).
 *
 * A key counts as referenced when the source contains:
 * - the key itself, or its plural base (`foo_one` → `foo`), as a string literal;
 * - a template or concatenation prefix that covers it (`'tools.titles.${name}'`
 *   or `'tools.titles.' + name` covers every `tools.titles.*` key);
 * - a literal for one of its parent objects (`'agent.agentCenter.templates.x'`
 *   built into `${base}.name`, or a `returnObjects` lookup).
 */

const fs = require('fs');
const path = require('path');

const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;
const SOURCE_FILE = /\.(ts|tsx|js|jsx|mjs|cjs)$/;
const SKIPPED_DIRS = new Set(['node_modules', 'dist', 'out', 'locales']);

const pluralBase = (key) => key.replace(PLURAL_SUFFIX, '');

function collectSourceFiles(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRS.has(entry.name)) files.push(...collectSourceFiles(full));
    } else if (SOURCE_FILE.test(entry.name) && !entry.name.endsWith('.d.ts')) {
      files.push(full);
    }
  }
  return files;
}

/** String literals and template/concatenation prefixes that look like i18n keys. */
function collectReferences(sources, modules) {
  const literals = new Set();
  const prefixes = new Set();
  const escaped = modules.map((name) => name.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&'));
  const pattern = new RegExp(`['"\`]((?:${escaped.join('|')})\\.[A-Za-z0-9_.\\-]*)(\\$\\{|['"\`]\\s*\\+)?`, 'g');
  for (const source of sources) {
    for (const match of source.matchAll(pattern)) {
      const [, value, open] = match;
      if (open || value.endsWith('.')) prefixes.add(value);
      else literals.add(value);
    }
  }
  return { literals, prefixes };
}

function isReferenced(key, { literals, prefixes }) {
  const base = pluralBase(key);
  if (literals.has(key) || literals.has(base)) return true;
  for (const prefix of prefixes) if (base.startsWith(prefix)) return true;
  const parts = base.split('.');
  for (let i = parts.length - 1; i > 1; i -= 1) {
    if (literals.has(parts.slice(0, i).join('.'))) return true;
  }
  return false;
}

/**
 * @param {string} sourceRoot directory to scan (packages/desktop/src)
 * @param {Iterable<string>} keys full keys (`module.path.leaf`) from the reference locale
 * @returns {string[]} keys no source references, sorted
 */
function findUnreferencedKeys(sourceRoot, keys) {
  const all = [...keys];
  const modules = [...new Set(all.map((key) => key.split('.')[0]))];
  const sources = collectSourceFiles(sourceRoot).map((file) => fs.readFileSync(file, 'utf8'));
  const references = collectReferences(sources, modules);
  return all.filter((key) => !isReferenced(key, references)).sort();
}

module.exports = { PLURAL_SUFFIX, pluralBase, findUnreferencedKeys };
