/**
 * @license
 * Copyright 2026 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Page, Request, Response } from 'playwright';
import { seedSqliteHistory, sqliteFixtureMessageId, SQLITE_FIXTURE_TITLE } from './sqliteFixture';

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

export type SqlitePagePhases = {
  scrollToDispatchMs: number;
  dispatchToHeadersMs: number;
  headersToBodyMs: number;
  bodyToAttachmentMs: number | null;
};

function observePreviousPage(page: Page, conversationId: string, timeoutMs: number) {
  const pathname = `/api/conversations/${encodeURIComponent(conversationId)}/messages`;
  let request: Request | undefined;
  let dispatchAt = 0;
  let headersAt: number | undefined;
  let complete!: (sample: { dispatchAt: number; headersAt: number; bodyAt: number }) => void;
  let fail!: (error: Error) => void;
  const result = new Promise<{ dispatchAt: number; headersAt: number; bodyAt: number }>((resolve, reject) => {
    complete = resolve;
    fail = reject;
  });
  const onRequest = (candidate: Request) => {
    if (request || candidate.method() !== 'GET') return;
    const url = new URL(candidate.url());
    if (url.hostname !== '127.0.0.1' || url.pathname !== pathname || !url.searchParams.get('before')) return;
    request = candidate;
    dispatchAt = performance.now();
  };
  const onResponse = (response: Response) => {
    if (response.request() !== request) return;
    if (!response.ok()) {
      fail(new Error(`SQLite history benchmark: previous page HTTP ${response.status()}.`));
    } else {
      headersAt = performance.now();
    }
  };
  const onFinished = (candidate: Request) => {
    if (candidate !== request) return;
    if (headersAt === undefined) {
      fail(new Error('SQLite history benchmark: previous page finished without response headers.'));
      return;
    }
    complete({ dispatchAt, headersAt, bodyAt: performance.now() });
  };
  const onFailed = (candidate: Request) => {
    if (candidate === request) fail(new Error('SQLite history benchmark: previous page request failed.'));
  };
  const timer = setTimeout(
    () => fail(new Error('SQLite history benchmark: previous page request timed out.')),
    timeoutMs
  );
  page.on('request', onRequest);
  page.on('response', onResponse);
  page.on('requestfinished', onFinished);
  page.on('requestfailed', onFailed);
  const dispose = () => {
    clearTimeout(timer);
    page.off('request', onRequest);
    page.off('response', onResponse);
    page.off('requestfinished', onFinished);
    page.off('requestfailed', onFailed);
  };
  return { result, dispose };
}

export type HistoryInput = 'script' | 'wheel' | 'manual';

export type ScrollTrial = {
  startTop: number;
  qualifyingTop: number;
  inputToThresholdMs: number;
  inputToAttachmentMs: number;
  anchorDriftPx: number | null;
};

async function prepareScrollTrial(page: Page, input: HistoryInput, olderRowId: string, timeoutMs: number) {
  const scroller = page.getByTestId('message-list-scroller');
  // Start beyond the paging cutoff and let the setup scroll event settle before arming.
  await scroller.evaluate((element) => {
    element.scrollTop = 176;
  });
  await page.waitForFunction(
    () => {
      const element = document.querySelector('[data-testid="message-list-scroller"]');
      return element && element.scrollTop > 160 && element.scrollTop <= 180;
    },
    undefined,
    { timeout: timeoutMs }
  );
  if (input === 'wheel') {
    const box = await scroller.boundingBox();
    if (!box) throw new Error('History benchmark: wheel target is not visible.');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  }
  await scroller.evaluate(
    (element, { mode, olderRowId }) => {
      const bounds = element.getBoundingClientRect();
      const cleanTop = element.scrollTop;
      element.dataset.wmBenchStartTop = String(cleanTop);
      const mutation = new MutationObserver(() => {
        const older = document.getElementById(olderRowId);
        if (older && element.contains(older) && element.dataset.wmBenchThresholdAt) {
          element.dataset.wmBenchAttachedAt = String(performance.now());
          mutation.disconnect();
        }
      });
      mutation.observe(element, { childList: true, subtree: true });
      element.addEventListener(
        'wheel',
        (event) => {
          if (event.isTrusted && (event as WheelEvent).deltaY < 0 && !element.dataset.wmBenchInputAt) {
            element.dataset.wmBenchInputAt = String(performance.now());
          }
        },
        { capture: true, passive: true }
      );
      element.addEventListener(
        'scroll',
        () => {
          if (element.scrollTop > 160 || element.dataset.wmBenchThresholdAt) return;
          if (mode !== 'script' && !element.dataset.wmBenchInputAt) return;
          element.dataset.wmBenchThresholdAt = String(performance.now());
          element.dataset.wmBenchThresholdTop = String(element.scrollTop);
          for (const row of element.querySelectorAll<HTMLElement>('[data-message-type][id]')) {
            const rect = row.getBoundingClientRect();
            if (rect.bottom <= bounds.top || rect.top >= bounds.bottom) continue;
            element.dataset.wmBenchAnchor = row.id;
            element.dataset.wmBenchAnchorOffset = String(rect.top - bounds.top);
            break;
          }
        },
        { capture: true, passive: true }
      );
    },
    { mode: input, olderRowId }
  );
  return {
    trigger: async () => {
      if (input === 'script') {
        await scroller.evaluate((element) => {
          element.dataset.wmBenchInputAt = String(performance.now());
          element.scrollTop = 0;
        });
      } else if (input === 'wheel') {
        await page.mouse.wheel(0, -240);
      } else {
        console.log('[bench:startup] Move the pointer over the message list and scroll up once now.');
      }
    },
    finish: async (): Promise<ScrollTrial> => {
      await page.waitForFunction(
        () => {
          return document.querySelector<HTMLElement>('[data-testid="message-list-scroller"]')?.dataset
            .wmBenchAttachedAt;
        },
        undefined,
        { timeout: timeoutMs }
      );
      // The app restores the anchor on an animation frame after the fetch.
      await scroller.evaluate((element) => {
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            element.dataset.wmBenchFramesReady = '1';
          })
        );
      });
      await page.waitForFunction(
        () => {
          return document.querySelector<HTMLElement>('[data-testid="message-list-scroller"]')?.dataset
            .wmBenchFramesReady;
        },
        undefined,
        { timeout: timeoutMs }
      );
      return scroller.evaluate((element) => {
        const data = element.dataset;
        const anchor = data.wmBenchAnchor ? document.getElementById(data.wmBenchAnchor) : null;
        return {
          startTop: Number(data.wmBenchStartTop),
          qualifyingTop: Number(data.wmBenchThresholdTop),
          inputToThresholdMs: Number(data.wmBenchThresholdAt) - Number(data.wmBenchInputAt),
          inputToAttachmentMs: Number(data.wmBenchAttachedAt) - Number(data.wmBenchInputAt),
          anchorDriftPx: anchor
            ? anchor.getBoundingClientRect().top -
              element.getBoundingClientRect().top -
              Number(data.wmBenchAnchorOffset)
            : null,
        };
      });
    },
  };
}

/** Separately exercise the normal DB projection and its previous-page cursor. */
export async function measureSqliteHistory(
  page: Page,
  timeoutMs: number,
  profile: string,
  input?: HistoryInput
): Promise<{
  firstScreenMs: number;
  previousPageMs: number;
  previousPageResponseMs: number;
  phases: SqlitePagePhases;
  scrollTrial?: ScrollTrial;
}> {
  const conversationId = await createSyntheticConversation(page, timeoutMs, SQLITE_FIXTURE_TITLE);
  await seedSqliteHistory(
    profile,
    conversationId,
    fixtureMessages().map((item) => item.content)
  );
  const firstScreenMs = await measureFirstScreen(page, conversationId, timeoutMs);
  // The last reply outside the initial 50 rows must arrive through pagination.
  // It need not be visible: prepending should preserve the current scroll anchor.
  const olderReply = 475;
  const earlier = assistantMarker(page, `WorkMate benchmark reply ${String(olderReply).padStart(4, '0')}`);
  if (await earlier.count()) throw new Error('SQLite history benchmark: an older row appeared before pagination.');
  const olderRowId = `message-${sqliteFixtureMessageId(conversationId, olderReply * 2 - 1)}`;
  const trial = input ? await prepareScrollTrial(page, input, olderRowId, timeoutMs) : null;
  if (trial && (await earlier.count())) {
    throw new Error('History benchmark: setup triggered an earlier page before the input trial.');
  }
  const observation = observePreviousPage(page, conversationId, timeoutMs);
  const startedAt = performance.now();
  const scrollAndWaitForRow = async () => {
    if (trial) await trial.trigger();
    else {
      await page.getByTestId('message-list-scroller').evaluate((scroller) => {
        scroller.scrollTop = 0;
      });
    }
    await earlier.waitFor({ state: 'attached', timeout: timeoutMs });
    return performance.now();
  };
  try {
    const [{ dispatchAt, headersAt, bodyAt }, attachedAt] = await Promise.all([
      observation.result,
      scrollAndWaitForRow(),
    ]);
    return {
      firstScreenMs,
      previousPageMs: attachedAt - startedAt,
      previousPageResponseMs: headersAt - startedAt,
      ...(trial ? { scrollTrial: await trial.finish() } : {}),
      phases: {
        scrollToDispatchMs: dispatchAt - startedAt,
        dispatchToHeadersMs: headersAt - dispatchAt,
        headersToBodyMs: bodyAt - headersAt,
        // These are Playwright observer events. Don't misreport reordered notifications as negative render time.
        bodyToAttachmentMs: attachedAt >= bodyAt ? attachedAt - bodyAt : null,
      },
    };
  } finally {
    observation.dispose();
  }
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
