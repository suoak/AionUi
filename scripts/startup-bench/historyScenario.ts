/**
 * @license
 * Copyright 2026 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Page } from 'playwright';
import { seedSqliteHistory, SQLITE_FIXTURE_TITLE } from './sqliteFixture';

const HISTORY_ITEMS = 1_000;
const LAST_MESSAGE = 'WorkMate benchmark reply 0500';

async function postCore<T>(page: Page, route: string, body: unknown, timeoutMs: number): Promise<T | undefined> {
  return page.evaluate(
    async ({ apiRoute, requestBody, timeout }) => {
      const port = (window as Window & { __backendPort?: number }).__backendPort;
      if (!Number.isInteger(port) || !port || port < 1 || port > 65_535) {
        throw new Error('History benchmark: launched app has no valid Core port.');
      }
      const response = await fetch(`http://127.0.0.1:${port}${apiRoute}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
        redirect: 'error',
        signal: AbortSignal.timeout(timeout),
      });
      if (!response.ok) throw new Error(`History benchmark: Core setup request failed (HTTP ${response.status}).`);
      return ((await response.json()) as { data?: T }).data;
    },
    { apiRoute: route, requestBody: body, timeout: timeoutMs }
  );
}

async function createSyntheticConversation(page: Page, timeoutMs: number, name: string): Promise<string> {
  const created = await postCore<{ id?: string }>(
    page,
    '/api/conversations',
    { type: 'aionrs', name, extra: {} },
    timeoutMs
  );
  if (!created?.id) throw new Error('History benchmark: Core did not return a conversation ID.');
  return created.id;
}

function fixtureMessages() {
  return Array.from({ length: HISTORY_ITEMS }, (_, index) => {
    const reply = index % 2 === 1;
    const turn = String(Math.floor(index / 2) + 1).padStart(4, '0');
    return {
      transcript_kind: reply ? 'assistant/message' : 'user/message',
      content: `WorkMate benchmark ${reply ? 'reply' : 'prompt'} ${turn}`,
    };
  });
}

/** Seed a deterministic transcript, then measure navigation to its newest visible reply. */
export async function measureHistoryFirstScreen(page: Page, timeoutMs: number): Promise<number> {
  const conversationId = await createSyntheticConversation(page, timeoutMs, 'WorkMate synthetic history benchmark');
  const items = fixtureMessages();
  const seed = await postCore<{ event_count: number; model_visible_count: number }>(
    page,
    `/api/conversations/${encodeURIComponent(conversationId)}/journal/seed`,
    { source: 'synthetic-benchmark', items },
    timeoutMs
  );
  if (seed?.event_count !== HISTORY_ITEMS || seed.model_visible_count !== HISTORY_ITEMS) {
    throw new Error('History benchmark: Core did not confirm the full synthetic history.');
  }
  return measureFirstScreen(page, conversationId, timeoutMs);
}

function assistantMarker(page: Page, text: string) {
  // Markdown can render the text inside a shadow root. Resolve the outer row.
  return page
    .getByTestId('message-list-scroller')
    .getByTestId('message-text-left')
    .filter({
      has: page.getByText(text, { exact: true }),
    });
}

/** Separately exercise the normal DB projection and its previous-page cursor. */
export async function measureSqliteHistory(
  page: Page,
  timeoutMs: number,
  profile: string
): Promise<{ firstScreenMs: number; previousPageMs: number; previousPageResponseMs: number }> {
  const conversationId = await createSyntheticConversation(page, timeoutMs, SQLITE_FIXTURE_TITLE);
  await seedSqliteHistory(
    profile,
    conversationId,
    fixtureMessages().map((item) => item.content)
  );
  const firstScreenMs = await measureFirstScreen(page, conversationId, timeoutMs);
  // The last reply outside the initial 50 rows must arrive through pagination.
  // It need not be visible: prepending should preserve the current scroll anchor.
  const earlier = assistantMarker(page, 'WorkMate benchmark reply 0475');
  if (await earlier.count()) throw new Error('SQLite history benchmark: an older row appeared before pagination.');
  const startedAt = performance.now();
  const previousPath = `/api/conversations/${encodeURIComponent(conversationId)}/messages`;
  const response = page
    .waitForResponse(
      (result) => {
        const url = new URL(result.url());
        return (
          url.hostname === '127.0.0.1' &&
          url.pathname === previousPath &&
          url.searchParams.has('before') &&
          result.request().method() === 'GET'
        );
      },
      { timeout: timeoutMs }
    )
    .then((result) => {
      if (!result.ok()) throw new Error(`SQLite history benchmark: previous page HTTP ${result.status()}.`);
      return performance.now() - startedAt;
    });
  const scrollAndWaitForRow = async () => {
    await page.getByTestId('message-list-scroller').evaluate((scroller) => {
      scroller.scrollTop = 0;
    });
    await earlier.waitFor({ state: 'attached', timeout: timeoutMs });
    return performance.now() - startedAt;
  };
  const [previousPageResponseMs, previousPageMs] = await Promise.all([response, scrollAndWaitForRow()]);
  return { firstScreenMs, previousPageMs, previousPageResponseMs };
}

async function measureFirstScreen(page: Page, conversationId: string, timeoutMs: number): Promise<number> {
  // Normalize the history-only viewport across desktop scale and headless smoke runs.
  await page.setViewportSize({ width: 1280, height: 800 });
  const startedAt = performance.now();
  await page.evaluate((id) => {
    window.location.hash = `/conversation/${encodeURIComponent(id)}`;
  }, conversationId);
  const marker = assistantMarker(page, LAST_MESSAGE);
  const deadline = startedAt + timeoutMs;
  const remaining = () => Math.max(1, Math.ceil(deadline - performance.now()));
  // A mounted row may still be below the fold. Require the final reply to be
  // inside both the timeline viewport and the window before recording a sample.
  const element = await marker.elementHandle({ timeout: remaining() });
  if (!element) throw new Error('History benchmark: newest reply is missing.');
  try {
    await page.waitForFunction(
      (node) => {
        if (!node) return false;
        const scroller = node.closest('[data-testid="message-list-scroller"]');
        if (!scroller || !node.isConnected || getComputedStyle(node).visibility !== 'visible') return false;
        const msg = node.getBoundingClientRect();
        const list = scroller.getBoundingClientRect();
        return (
          Math.min(msg.bottom, list.bottom, window.innerHeight) > Math.max(msg.top, list.top, 0) &&
          Math.min(msg.right, list.right, window.innerWidth) > Math.max(msg.left, list.left, 0)
        );
      },
      element,
      { timeout: remaining() }
    );
    return performance.now() - startedAt;
  } finally {
    await element.dispose();
  }
}
