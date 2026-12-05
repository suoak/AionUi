#!/usr/bin/env node
/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * 3.0 V10 screenshot baseline: captures the key screens of a running WebUI
 * (real Core behind it) across locales, light/dark appearance and two window
 * widths. See scripts/ui-baseline/README.md.
 *
 * Language and theme are applied by overriding the `language` and
 * `theme.activeId` fields of GET /api/settings/client inside the browser, and
 * every PUT to /api/settings/client is answered locally, so a capture never
 * changes the Core's saved settings.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';

const { values: args } = parseArgs({
  options: {
    base: { type: 'string', default: process.env.WM_BASE_URL || 'http://127.0.0.1:33100' },
    out: { type: 'string', default: process.env.WM_BASELINE_OUT || '.tmp/ui-baseline' },
    locales: { type: 'string', default: 'zh-CN,en-US,fa-IR' },
    themes: { type: 'string', default: 'light,dark' },
    widths: { type: 'string', default: '1280,900' },
    height: { type: 'string', default: '800' },
    screens: { type: 'string', default: '' },
    conversation: { type: 'string', default: process.env.WM_BASELINE_CONVERSATION || '' },
    chrome: { type: 'string', default: process.env.WM_CHROME || '' },
    strict: { type: 'boolean', default: false },
    help: { type: 'boolean', default: false },
  },
});

if (args.help) {
  console.log(`Usage: node scripts/ui-baseline/capture.mjs [options]

  --base <url>          WebUI origin (default $WM_BASE_URL or http://127.0.0.1:33100)
  --out <dir>           output directory (default $WM_BASELINE_OUT or .tmp/ui-baseline)
  --locales <list>      comma list (default zh-CN,en-US,fa-IR)
  --themes <list>       light,dark (default both)
  --widths <list>       window widths in px (default 1280,900)
  --height <px>         window height (default 800)
  --screens <list>      subset of: ${'home,tasks,conversation,settings,command-palette,empty-scheduled,empty-archived'}
  --conversation <id>   conversation for the Details rail shot (default: most recent)
  --chrome <path>       Chrome/Chromium executable (default: Playwright's bundled Chromium)
  --strict              exit 1 if any screen fails or shows a problem

Sign-in: if the WebUI asks for a login, set WM_BASELINE_USER and WM_BASELINE_PASSWORD.
The session is cached in <out>/.storage.json (git-ignored with the rest of <out>).`);
  process.exit(0);
}

const list = (value) =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

const THEME_IDS = { light: 'light', dark: 'dark' };
const RTL_LOCALES = new Set(['fa-IR']);

/** A string that looks like an unresolved i18n key, e.g. `settings.agentManagement.title`. */
const RAW_KEY =
  /\b(?:common|conversation|settings|agent|team|cron|messages|preview|presentation|tools|update|guid|login|mcp)\.[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)*\b/g;

const SCREENS = {
  home: {
    route: '/guid',
    ready: '[data-testid="guid-input"]',
  },
  tasks: {
    route: '/tasks',
  },
  conversation: {
    route: (ctx) => `/conversation/${ctx.conversationId}`,
    needsConversation: true,
    async prepare(page) {
      const panel = page.locator('[data-testid="session-workspace-details"]');
      if (!(await panel.isVisible().catch(() => false))) {
        await page.locator('[data-testid="session-workspace-tab-details"]').first().click();
      }
      await panel.waitFor({ state: 'visible', timeout: 10_000 });
    },
  },
  settings: {
    route: '/settings/appearance',
    ready: '[data-testid="settings-page-header-appearance"]',
  },
  'command-palette': {
    route: '/guid',
    ready: '[data-testid="guid-input"]',
    async prepare(page) {
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+K' : 'Control+K');
      await page.locator('[data-testid="command-palette"]').waitFor({ state: 'visible', timeout: 10_000 });
    },
  },
  'empty-scheduled': {
    route: '/scheduled',
    ready: '[data-testid="scheduled-tasks-header"]',
  },
  'empty-archived': {
    route: '/settings/archived',
  },
};

const locales = list(args.locales);
const themes = list(args.themes);
const widths = list(args.widths).map(Number);
const height = Number(args.height);
const screenNames = args.screens ? list(args.screens) : Object.keys(SCREENS);

for (const theme of themes) {
  if (!THEME_IDS[theme]) throw new Error(`Unknown theme "${theme}" (use light or dark)`);
}
for (const name of screenNames) {
  if (!SCREENS[name]) throw new Error(`Unknown screen "${name}"`);
}

const outDir = path.resolve(args.out);
fs.mkdirSync(outDir, { recursive: true });
const storagePath = path.join(outDir, '.storage.json');
const base = args.base.replace(/\/$/, '');

const gitHead = (() => {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
})();

const browser = await chromium.launch({
  executablePath: args.chrome || undefined,
  args: ['--no-sandbox', '--font-render-hinting=none'],
});

async function newContext({ locale, theme, width }) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    locale,
    colorScheme: theme,
    reducedMotion: 'reduce',
    storageState: fs.existsSync(storagePath) ? storagePath : undefined,
  });
  await context.addInitScript(
    ({ locale: lang, appearance }) => {
      try {
        localStorage.setItem('i18nextLng', lang);
        localStorage.setItem('__csbu_workmate_theme', appearance);
      } catch {
        /* storage may be unavailable before the origin loads */
      }
    },
    { locale, appearance: theme }
  );
  await context.route('**/api/settings/client', async (route) => {
    const request = route.request();
    if (request.method() !== 'GET') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' });
      return;
    }
    const response = await route.fetch();
    const json = await response.json();
    const data = json && typeof json === 'object' && 'data' in json ? json.data : json;
    Object.assign(data, { language: locale, 'theme.activeId': THEME_IDS[theme] });
    await route.fulfill({ response, json });
  });
  return context;
}

/** Signs in through the login form when the WebUI has redirected there. Returns true if it did. */
async function signInIfNeeded(page) {
  if (!page.url().includes('/login')) return false;
  const user = process.env.WM_BASELINE_USER;
  const password = process.env.WM_BASELINE_PASSWORD;
  if (!user || !password) {
    throw new Error('The WebUI needs a sign-in: set WM_BASELINE_USER and WM_BASELINE_PASSWORD.');
  }
  await page.locator('input').first().fill(user);
  await page.locator('input[type=password]').fill(password);
  await page.keyboard.press('Enter');
  await page.waitForURL((url) => !url.hash.includes('/login'), { timeout: 20_000 });
  await page.context().storageState({ path: storagePath });
  return true;
}

async function ensureSignedIn() {
  const context = await newContext({ locale: 'en-US', theme: 'light', width: 1280 });
  const page = await context.newPage();
  await page.goto(`${base}/#/guid`, { waitUntil: 'networkidle' }).catch(() => {});
  await page.waitForTimeout(1500);
  await signInIfNeeded(page);
  await context.storageState({ path: storagePath });
  let conversationId = args.conversation;
  if (!conversationId && screenNames.some((name) => SCREENS[name].needsConversation)) {
    conversationId = await page.evaluate(async () => {
      const response = await fetch('/api/conversations?page=1&page_size=20', { credentials: 'include' });
      const body = await response.json();
      const items = body?.data?.items ?? [];
      return items.find((item) => item.type !== 'team')?.id ?? null;
    });
  }
  await context.close();
  return { conversationId };
}

const { conversationId } = await ensureSignedIn();

/** Opens one screen, checks it and writes its PNG. Returns the document direction and the problems found. */
async function captureScreen(page, { screen, locale, width, file }) {
  const problems = [];
  const route = typeof screen.route === 'function' ? screen.route({ conversationId }) : screen.route;
  await page.goto(`${base}/#${route}`, { waitUntil: 'networkidle' }).catch(() => {});
  if (screen.ready) await page.locator(screen.ready).first().waitFor({ state: 'visible', timeout: 15_000 });
  if (screen.prepare) await screen.prepare(page);
  // Park the pointer on the window's bottom edge so no hover tooltip is captured.
  await page.mouse.move(Math.round(width / 2), height - 1);
  await page.waitForTimeout(800);
  const probe = await page.evaluate(() => ({
    dir: document.documentElement.dir || 'ltr',
    text: document.body.innerText,
  }));
  const expectedDir = RTL_LOCALES.has(locale) ? 'rtl' : 'ltr';
  if (probe.dir !== expectedDir) problems.push(`document dir is ${probe.dir}, expected ${expectedDir}`);
  const rawKeys = [...new Set(probe.text.match(RAW_KEY) ?? [])];
  if (rawKeys.length) problems.push(`raw i18n keys on screen: ${rawKeys.slice(0, 5).join(', ')}`);
  await page.screenshot({ path: path.join(outDir, file) });
  return { dir: probe.dir, problems };
}
const results = [];
const started = Date.now();

for (const locale of locales) {
  for (const theme of themes) {
    for (const width of widths) {
      const context = await newContext({ locale, theme, width });
      for (const name of screenNames) {
        const screen = SCREENS[name];
        const file = `${name}--${locale}--${theme}--${width}.png`;
        const entry = { screen: name, locale, theme, width, height, file, problems: [] };
        if (screen.needsConversation && !conversationId) {
          entry.problems.push('no conversation on this Core; pass --conversation <id>');
          results.push(entry);
          continue;
        }
        // One retry on a fresh page: a busy machine can miss the ready state, and a session that
        // expired mid-run lands on /login, where we sign in again before retrying. A fresh page per
        // attempt also keeps overlays (palette, tooltips) from leaking into the next shot.
        for (let attempt = 1; attempt <= 2; attempt += 1) {
          const page = await context.newPage();
          try {
            Object.assign(entry, await captureScreen(page, { screen, locale, width, file }));
            await page.close();
            break;
          } catch (error) {
            const resigned = await signInIfNeeded(page).catch(() => false);
            if (attempt === 2) {
              entry.problems.push(`capture failed: ${error instanceof Error ? error.message.split('\n')[0] : error}`);
              await page.screenshot({ path: path.join(outDir, file) }).catch(() => {});
            } else if (resigned) {
              console.log(`  signed in again before retrying ${file}`);
            }
            await page.close();
          }
        }
        results.push(entry);
        console.log(
          `${entry.problems.length ? '!' : '✓'} ${file}${entry.problems.length ? `  ${entry.problems.join('; ')}` : ''}`
        );
      }
      await context.close();
    }
  }
}

await browser.close();

const manifest = {
  capturedAt: new Date().toISOString(),
  durationMs: Date.now() - started,
  base,
  gitHead,
  conversationId,
  viewport: { widths, height },
  shots: results,
};
fs.writeFileSync(path.join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

const escapeHtml = (value) =>
  String(value).replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]);
const rows = screenNames
  .map((name) => {
    const cells = results
      .filter((entry) => entry.screen === name)
      .map(
        (
          entry
        ) => `<figure${entry.problems.length ? ' class="bad"' : ''}><a href="${entry.file}"><img loading="lazy" src="${entry.file}" alt=""></a>
<figcaption>${escapeHtml(`${entry.locale} · ${entry.theme} · ${entry.width}px`)}${entry.problems.map((problem) => `<br><b>${escapeHtml(problem)}</b>`).join('')}</figcaption></figure>`
      )
      .join('\n');
    return `<h2>${escapeHtml(name)}</h2><div class="grid">${cells}</div>`;
  })
  .join('\n');
fs.writeFileSync(
  path.join(outDir, 'index.html'),
  `<!doctype html><meta charset="utf-8"><title>WorkMate UI baseline ${escapeHtml(gitHead ?? '')}</title>
<style>body{font:14px system-ui;margin:24px;background:#f4f4f5}h2{margin:32px 0 8px}.grid{display:flex;flex-wrap:wrap;gap:12px}
figure{margin:0;background:#fff;padding:6px;border-radius:6px;width:320px}figure.bad{outline:2px solid #d92d20}img{width:100%;display:block}
figcaption{margin-top:4px;color:#3f3f46}b{color:#d92d20;font-weight:500}</style>
<h1>WorkMate UI baseline</h1><p>${escapeHtml(`${manifest.capturedAt} · ${base} · git ${gitHead ?? 'n/a'} · ${results.length} shots`)}</p>
${rows}\n`
);

const failed = results.filter((entry) => entry.problems.length);
console.log(`\n${results.length - failed.length}/${results.length} clean · ${outDir}/index.html`);
if (args.strict && failed.length) process.exit(1);
