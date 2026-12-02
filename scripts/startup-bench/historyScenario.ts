/**
 * @license
 * Copyright 2026 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Page } from 'playwright';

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

/** Seed a deterministic transcript, then measure navigation to its newest visible reply. */
export async function measureHistoryFirstScreen(page: Page, timeoutMs: number): Promise<number> {
  const created = await postCore<{ id?: string }>(
    page,
    '/api/conversations',
    { type: 'aionrs', name: 'WorkMate synthetic history benchmark', extra: {} },
    timeoutMs
  );
  if (!created?.id) throw new Error('History benchmark: Core did not return a conversation ID.');

  const items = Array.from({ length: HISTORY_ITEMS }, (_, index) => {
    const reply = index % 2 === 1;
    const turn = String(Math.floor(index / 2) + 1).padStart(4, '0');
    return {
      transcript_kind: reply ? 'assistant/message' : 'user/message',
      content: `WorkMate benchmark ${reply ? 'reply' : 'prompt'} ${turn}`,
    };
  });
  const seed = await postCore<{ event_count: number; model_visible_count: number }>(
    page,
    `/api/conversations/${encodeURIComponent(created.id)}/journal/seed`,
    { source: 'synthetic-benchmark', items },
    timeoutMs
  );
  if (seed?.event_count !== HISTORY_ITEMS || seed.model_visible_count !== HISTORY_ITEMS) {
    throw new Error('History benchmark: Core did not confirm the full synthetic history.');
  }
  const conversationId = created.id;

  // Normalize the history-only viewport across desktop scale and headless smoke runs.
  await page.setViewportSize({ width: 1280, height: 800 });
  const startedAt = performance.now();
  await page.evaluate((id) => {
    window.location.hash = `/conversation/${encodeURIComponent(id)}`;
  }, conversationId);
  // Markdown may render the text inside a shadow root. Measure its outer
  // message row in the timeline document, not the nested text node.
  const marker = page
    .getByTestId('message-list-scroller')
    .getByTestId('message-text-left')
    .filter({ has: page.getByText(LAST_MESSAGE, { exact: true }) });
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
