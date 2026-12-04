/**
 * @license
 * Copyright 2026 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 *
 * Measure process-cold startup and the first real send ACK with a loopback model.
 * Run through runLinuxLoopback.sh with a prebuilt renderer and Core.
 */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, mkdir, mkdtemp, readFile, readdir, readlink, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';

const [coreArg, countArg = '5'] = process.argv.slice(2);
const pairs = Number(countArg);
assert(
  coreArg && Number.isInteger(pairs) && pairs >= 1 && pairs <= 30,
  'Usage: persistedStartup.mjs <Core> [1-30 pairs]'
);
assert.equal(process.platform, 'linux');
const parent = process.env.WORKMATE_PARENT_NETNS;
assert(parent && parent !== (await readlink('/proc/self/ns/net')), 'Use runLinuxLoopback.sh');
const interfaces = (await readFile('/proc/net/dev', 'utf8')).match(/^\s*([^\s:]+):/gm)?.map((x) => x.trim());
assert.deepEqual(interfaces, ['lo:']);
assert.equal((await readFile('/proc/net/route', 'utf8')).trimEnd().split('\n').length, 1);

const root = await realpath(fileURLToPath(new URL('../../', import.meta.url)));
const core = await realpath(coreArg);
const require = createRequire(path.join(root, 'package.json'));
const { _electron: electron } = require('playwright');
const electronBin = require('electron');
const entry = path.join(root, 'out/main/index.js');
const renderer = path.join(root, 'out/renderer');
const timeout = 25000;
const fixtureTitle = 'Cold startup synthetic conversation';
const modelName = 'gpt-4o-mini';
const reply = 'WORKMATE_LOCAL_FIXTURE_REPLY';

async function digest(file) {
  const sha = createHash('sha256');
  for await (const chunk of createReadStream(file)) sha.update(chunk);
  return sha.digest('hex');
}

async function rendererDigest() {
  const sha = createHash('sha256');
  for (const asset of (await readdir(path.join(renderer, 'assets'))).sort()) {
    if (!asset.endsWith('.js')) continue;
    sha.update(asset + '\0' + (await digest(path.join(renderer, 'assets', asset))) + '\n');
  }
  return sha.digest('hex');
}

const identity = {
  mainEntrySha256: await digest(entry),
  rendererJsTreeSha256: await rendererDigest(),
  coreSha256: await digest(core),
};

async function awaitCheck(fn, label) {
  const end = performance.now() + timeout;
  do {
    const value = await fn();
    if (value) return value;
    await delay(40);
  } while (performance.now() < end);
  throw new Error('Timed out: ' + label);
}

async function launch(profile, binary) {
  const app = await electron.launch({
    executablePath: binary,
    args: [entry],
    cwd: root,
    timeout,
    env: {
      PATH: process.env.PATH ?? '/usr/bin:/bin',
      LANG: 'C.UTF-8',
      HOME: profile,
      TMPDIR: profile,
      XDG_CONFIG_HOME: path.join(profile, 'config'),
      XDG_DATA_HOME: path.join(profile, 'data'),
      XDG_CACHE_HOME: path.join(profile, 'cache'),
      ELECTRON_OVERRIDE_DIST_PATH: path.dirname(binary),
      AIONUI_BACKEND_BIN: core,
      AIONUI_WORK_DIR: path.join(profile, 'work'),
      NODE_USE_ENV_PROXY: '0',
      CSBU_WORKMATE_DISABLE_AUTO_UPDATE: '1',
      CSBU_WORKMATE_E2E_TEST: '1',
      CSBU_WORKMATE_E2E_USER_DATA_DIR: profile,
      CSBU_WORKMATE_DISABLE_DEVTOOLS: '1',
      CSBU_WORKMATE_CDP_PORT: '0',
      NODE_ENV: 'production',
    },
  });
  return app;
}

async function verifyProcess(app, profile) {
  assert.equal(await realpath(await app.evaluate(({ app }) => app.getPath('userData'))), profile);
  const pid = await awaitCheck(async () => {
    for (const name of await readdir('/proc')) {
      if (!/^\d+$/.test(name)) continue;
      if ((await readlink('/proc/' + name + '/exe').catch(() => null)) !== core) continue;
      const status = await readFile('/proc/' + name + '/status', 'utf8').catch(() => '');
      if (Number(/^PPid:\s+(\d+)$/m.exec(status)?.[1]) === app.process().pid) return name;
    }
    return null;
  }, 'Core is an Electron child');
  const proc = '/proc/' + pid;
  assert.equal(await digest(proc + '/exe'), identity.coreSha256);
  const argv = (await readFile(proc + '/cmdline', 'utf8')).split('\0');
  const work = argv[argv.indexOf('--work-dir') + 1];
  const relative = work && path.relative(profile, work);
  assert(work && argv.includes('--work-dir') && relative && !relative.startsWith('..') && !path.isAbsolute(relative));
  return proc;
}

async function portOf(page) {
  await page.waitForFunction(() => Number.isInteger(window.__backendPort), undefined, { timeout });
  const port = await page.evaluate(() => window.__backendPort);
  assert(port > 0 && port <= 65535);
  return port;
}

async function create(page, route, payload) {
  return page.evaluate(
    async ({ route, payload }) => {
      const response = await fetch('http://127.0.0.1:' + window.__backendPort + route, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw new Error(route + ' HTTP ' + response.status);
      return (await response.json()).data;
    },
    { route, payload }
  );
}

async function seed(profile, id, count) {
  const file = path.join(profile, 'csbu-workmate', 'aionui-backend.db');
  assert((await lstat(file)).isFile() && (await realpath(file)) === file);
  const db = new DatabaseSync(file);
  try {
    db.exec('PRAGMA busy_timeout = 5000; BEGIN IMMEDIATE');
    assert.equal(db.prepare('SELECT name FROM conversations WHERE id = ?').get(id)?.name, fixtureTitle);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM messages WHERE conversation_id = ?').get(id).count, 0);
    const insert = db.prepare(`INSERT INTO messages
        (id,conversation_id,msg_id,type,content,position,status,hidden,created_at)
        VALUES (?,?,?,'text',?,?,'finish',0,?)`);
    const base = Date.now() - count * 1000;
    for (let i = 0; i < count; i++) {
      const key = fixtureId(i);
      insert.run(
        key,
        id,
        key,
        JSON.stringify({ content: 'Synthetic cold-start history ' + i }),
        i % 2 ? 'left' : 'right',
        base + i * 1000
      );
    }
    db.exec('COMMIT');
  } finally {
    db.close();
  }
}

function fixtureId(index) {
  return 'workmate-cold-start-' + index;
}

async function mockModel(prompt) {
  const receipts = [];
  const server = createServer(async (req, res) => {
    try {
      assert.equal(req.method, 'POST');
      assert.equal(req.url, '/v1/chat/completions');
      const chunks = [];
      let bytes = 0;
      for await (const chunk of req) {
        bytes += chunk.length;
        assert(bytes <= 1024 * 1024);
        chunks.push(chunk);
      }
      const body = JSON.parse(Buffer.concat(chunks).toString());
      assert.equal(body.model, modelName);
      assert(
        Array.isArray(body.messages) &&
          body.messages.some((m) => m.role === 'user' && JSON.stringify(m.content).includes(prompt))
      );
      receipts.push(performance.now());
      const common = { id: 'chatcmpl-workmate-fixture', created: 1, model: modelName };
      const usage = { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14 };
      if (!body.stream) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ...common,
            object: 'chat.completion',
            choices: [{ index: 0, message: { role: 'assistant', content: reply }, finish_reason: 'stop' }],
            usage,
          })
        );
        return;
      }
      const event = (choices, extra = {}) =>
        'data: ' + JSON.stringify({ ...common, ...extra, object: 'chat.completion.chunk', choices }) + '\n\n';
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
      res.end(
        event([{ index: 0, delta: { role: 'assistant', content: reply }, finish_reason: null }]) +
          event([{ index: 0, delta: {}, finish_reason: 'stop' }]) +
          event([], { usage }) +
          'data: [DONE]\n\n'
      );
    } catch {
      res
        .writeHead(400, { 'Content-Type': 'application/json' })
        .end('{"error":{"message":"Unexpected fixture request"}}');
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return {
    url: 'http://127.0.0.1:' + server.address().port + '/v1',
    receipts,
    close: () =>
      new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      }),
  };
}

async function sample(pair, count) {
  const m = { pair, persistedRows: count, complete: false };
  const profile = await realpath(await mkdtemp(path.join(os.tmpdir(), 'workmate-cold-start-')));
  const prompt = 'Local startup fixture ' + randomUUID();
  let app;
  let model;
  let stage = 'prepare';
  try {
    model = await mockModel(prompt);
    const wrapped = path.join(profile, 'electron-dist');
    await mkdir(wrapped);
    const binary = path.join(wrapped, 'electron');
    const quoted = "'" + electronBin.replaceAll("'", "'\\''") + "'";
    await writeFile(
      binary,
      '#!/bin/sh\nexec ' + quoted + ' --ozone-platform=headless --disable-gpu --disable-background-networking "$@"\n',
      { mode: 0o700 }
    );
    process.env.ELECTRON_OVERRIDE_DIST_PATH = wrapped;
    app = await launch(profile, binary);
    let page = await app.firstWindow({ timeout });
    await portOf(page);
    const preCore = await verifyProcess(app, profile);
    const provider = await create(page, '/api/providers', {
      platform: 'openai',
      name: 'Local cold-start fixture',
      base_url: model.url,
      api_key: 'workmate-fixture-only',
      models: [modelName],
      model_protocols: { [modelName]: 'openai' },
    });
    assert(provider.id);
    const conversation = await create(page, '/api/conversations', {
      type: 'aionrs',
      name: fixtureTitle,
      model: { provider_id: provider.id, model: modelName, use_model: modelName },
      extra: {},
    });
    assert(conversation.id);
    await app.close();
    app = undefined;
    await awaitCheck(
      async () => (await readlink(preCore + '/exe').catch(() => null)) !== core,
      'preparation Core exited'
    );
    await seed(profile, conversation.id, count);
    await delay(250);

    stage = 'cold-launch';
    const launchAt = performance.now();
    app = await launch(profile, binary);
    page = await app.firstWindow({ timeout });
    m.windowObservedMs = performance.now() - launchAt;
    page.setDefaultTimeout(timeout);
    const observeHealth = async () => {
      const port = await portOf(page);
      m.corePortPublishedMs = performance.now() - launchAt;
      const health = await awaitCheck(async () => {
        try {
          const rsp = await fetch('http://127.0.0.1:' + port + '/health', {
            signal: AbortSignal.timeout(800),
            redirect: 'error',
          });
          const data = rsp.ok ? await rsp.json() : null;
          return data?.status === 'ok' ? data : null;
        } catch {
          return null;
        }
      }, 'Core health ok');
      m.coreHealthObservedMs = performance.now() - launchAt;
      m.coreVersion = health.version;
      return port;
    };
    const observeHome = async () => {
      await page.locator('.guid-input-card-shell textarea').waitFor({ state: 'visible' });
      m.homeInputVisibleMs = performance.now() - launchAt;
    };
    const [port] = await Promise.all([observeHealth(), observeHome()]);
    // Hash the live executable after the measured path, to avoid I/O contention.
    stage = 'open-saved-conversation';
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1280, 800));
    await page.setViewportSize({ width: 1280, height: 800 });
    const openAt = performance.now();
    await page.evaluate((id) => {
      location.hash = '/conversation/' + encodeURIComponent(id);
    }, conversation.id);
    const input = page.getByTestId('sendbox-input');
    await input.waitFor({ state: 'visible' });
    m.conversationInputVisibleMs = performance.now() - openAt;
    if (count) {
      await page.waitForFunction(
        (id) => {
          const row = document.getElementById('message-' + id);
          const viewport = row?.closest('[data-testid="message-list-scroller"]');
          if (!row || !viewport) return false;
          const a = row.getBoundingClientRect(),
            b = viewport.getBoundingClientRect();
          return a.height > 0 && a.bottom > b.top && a.top < Math.min(b.bottom, innerHeight);
        },
        fixtureId(count - 1),
        { timeout }
      );
      m.latestHistoryInViewportMs = performance.now() - openAt;
    } else {
      m.latestHistoryInViewportMs = null;
    }
    if (process.env.WORKMATE_STARTUP_TRACE === '1') {
      page.on('console', (m) => {
        if (/sendbox|model selected|runtime workspace|console/.test(m.text())) console.error(m.text().slice(0, 350));
      });
      page.on('request', (req) => {
        if (req.method() !== 'POST') return;
        console.error(
          'UI POST',
          new URL(req.url()).pathname.replace(conversation.id, ':fixture'),
          req.postData()?.includes(prompt) ? 'with fixture prompt' : 'without fixture prompt'
        );
      });
    }
    stage = 'send-through-ui';
    const notice = page
      .locator('.arco-modal-wrapper:visible')
      .filter({ hasText: /managed Node runtime|托管 Node 运行时|托管 Node 环境/i });
    const noticeAt = performance.now();
    let dismissed = 0;
    while (dismissed < 3 && (await notice.count())) {
      await notice
        .last()
        .getByRole('button', { name: /^(Confirm|确定)$/ })
        .press('Enter');
      dismissed++;
      await delay(280); // allow the modal exit transition to complete
    }
    assert.equal(await notice.count(), 0, 'Unpacked runtime notice still blocks composer');
    m.dismissedUnpackedRuntimeNotices = dismissed;
    m.dismissedUnpackedRuntimeNoticesMs = dismissed ? performance.now() - noticeAt : 0;
    const route = '/api/conversations/' + encodeURIComponent(conversation.id) + '/messages';
    const matches = (req) => {
      const url = new URL(req.url());
      return (
        req.method() === 'POST' &&
        url.origin === 'http://127.0.0.1:' + port &&
        url.pathname === route &&
        req.postDataJSON()?.content === prompt
      );
    };
    const fillAt = performance.now();
    await input.fill(prompt);
    const button = page.getByTestId('sendbox-send-btn');
    if (process.env.WORKMATE_STARTUP_TRACE === '1') {
      console.error('Composer', {
        editable: await input.isEditable(),
        valueMatches: (await input.inputValue()) === prompt,
        active: await button.isEnabled(),
        label: await button.getAttribute('aria-label'),
      });
    }
    await page.waitForFunction(() => {
      const button = document.querySelector('[data-testid=sendbox-send-btn]');
      return button instanceof HTMLButtonElement && !button.disabled;
    });
    const dispatched = page.waitForRequest(matches).then(() => performance.now());
    const accepted = page
      .waitForResponse((rsp) => matches(rsp.request()))
      .then((rsp) => ({ rsp, at: performance.now() }));
    const keyAt = performance.now();
    const [sendAt, { rsp, at }] = await Promise.all([dispatched, accepted, input.press('Enter')]);
    m.submitKeyToCoreAckMs = at - keyAt;
    m.conversationOpenToCoreAckMs = at - openAt;
    m.fillToDispatchMs = sendAt - fillAt;
    m.dispatchToCoreAckMs = at - sendAt;
    m.launchToCoreAckMs = at - launchAt;
    m.sendStatus = rsp.status();
    assert.equal(rsp.status(), 202);
    const ack = (await rsp.json()).data;
    assert(ack?.msg_id && ack?.turn_id);
    stage = 'local-model-reply';
    await page.getByTestId('message-text-left').filter({ hasText: reply }).waitFor({ state: 'visible' });
    m.dispatchToRenderedLocalReplyMs = performance.now() - sendAt;
    assert.equal(model.receipts.length, 1);
    const modelDelay = model.receipts[0] - keyAt;
    m.submitKeyToLocalModelMs = modelDelay >= 0 ? modelDelay : null;
    stage = 'verify-build-and-profile';
    await verifyProcess(app, profile);
    m.electron = await app.evaluate(() => process.versions.electron);
    m.complete = true;
  } catch (error) {
    m.failureStage = stage;
    m.failureReason = error.message.split('\n')[0];
    if (process.env.WORKMATE_STARTUP_TRACE === '1') {
      console.error(error);
      const page = app?.windows()[0];
      if (page)
        console.error(
          'Fixture DOM',
          await page
            .evaluate(() => ({
              messageRows: document.querySelectorAll('[data-message-type="text"][id]').length,
              matchingFixtureRows: document.querySelectorAll('[id^="message-workmate-cold-start-"]').length,
              scrollerTop: document.querySelector('[data-testid="message-list-scroller"]')?.scrollTop,
              fixtureDialog: Array.from(document.querySelectorAll('[role="dialog"]')).map((x) =>
                x.textContent?.slice(0, 200)
              ),
            }))
            .catch(() => null)
        );
    }
  } finally {
    try {
      if (app) await app.close();
    } finally {
      if (model) await model.close();
      await rm(profile, { recursive: true, force: true });
    }
  }
  return m;
}

function median(values) {
  if (!values.length) return null;
  const ordered = values.toSorted((a, b) => a - b);
  const mid = Math.floor(ordered.length / 2);
  return ordered.length % 2 ? ordered[mid] : (ordered[mid - 1] + ordered[mid]) / 2;
}

const samples = [];
for (let pair = 1; pair <= pairs; pair++) {
  // Alternate launch order so the populated profile does not always go second.
  for (const count of pair % 2 ? [0, 1000] : [1000, 0]) {
    const row = await sample(pair, count);
    samples.push(row);
    console.error(
      'Pair ' + pair + ' / ' + count + ' rows: ' + (row.complete ? 'ok' : row.failureStage + ': ' + row.failureReason)
    );
  }
}
const metrics = [
  'coreHealthObservedMs',
  'homeInputVisibleMs',
  'conversationInputVisibleMs',
  'latestHistoryInViewportMs',
  'fillToDispatchMs',
  'submitKeyToCoreAckMs',
  'conversationOpenToCoreAckMs',
  'dispatchToCoreAckMs',
  'launchToCoreAckMs',
  'submitKeyToLocalModelMs',
  'dispatchToRenderedLocalReplyMs',
];
const cohorts = [0, 1000].map((count) => {
  const complete = samples.filter((r) => r.persistedRows === count && r.complete);
  return {
    persistedRows: count,
    complete: complete.length,
    medianMs: Object.fromEntries(
      metrics.map((key) => [key, median(complete.map((r) => r[key]).filter(Number.isFinite))])
    ),
  };
});
console.log(
  JSON.stringify(
    {
      schema: 1,
      mode: 'Linux headless, process-cold, prepared profiles; no OS cache flush',
      identity,
      cohorts,
      samples,
    },
    null,
    2
  )
);
if (samples.some((r) => !r.complete)) process.exitCode = 1;
