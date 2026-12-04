/**
 * @license
 * Copyright 2026 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { EventEmitter } from 'node:events';
import { runInThisContext } from 'node:vm';
import type { Page, Request, Response as PlaywrightResponse } from 'playwright';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { measureHistoryFirstScreen, measureSqliteHistory } from '../../../scripts/startup-bench/historyScenario';
import * as sqliteFixture from '../../../scripts/startup-bench/sqliteFixture';

function setup(port?: number) {
  const location = { hash: '#/guid' };
  vi.stubGlobal('window', { location, __backendPort: port });
  const fetch = vi.fn<typeof globalThis.fetch>();
  vi.stubGlobal('fetch', fetch);
  const dispose = vi.fn();
  const marker = vi.fn().mockResolvedValue({ dispose });
  const getByText = vi.fn();
  const olderRow = { count: vi.fn().mockResolvedValue(0), waitFor: vi.fn() };
  const filter = vi.fn().mockReturnValueOnce({ elementHandle: marker }).mockReturnValueOnce(olderRow);
  const scroller = { scrollTop: 100 };
  const events = new EventEmitter();
  const onScroll = vi.fn();

  const getRowByTestId = vi.fn().mockReturnValue({ filter });
  const waitForFunction = vi.fn();
  const page = {
    evaluate: (fn: (arg: unknown) => unknown, arg: unknown) =>
      // Playwright serializes the callback and cannot carry Node closures into the page.
      runInThisContext(`(${String(fn)})`)(arg),
    getByTestId: vi.fn().mockReturnValue({
      getByTestId: getRowByTestId,
      evaluate: (fn: (el: typeof scroller) => void) => {
        fn(scroller);
        onScroll();
      },
    }),
    getByText,
    setViewportSize: vi.fn(),
    waitForFunction,
    on: events.on.bind(events),
    off: events.off.bind(events),
  } as unknown as Page;
  return { page, fetch, location, getByText, marker, waitForFunction, events, onScroll, dispose, olderRow, scroller };
}

const created = () => Response.json({ data: { id: 'synthetic/test' } });
const seeded = (count: number) => Response.json({ data: { event_count: count, model_visible_count: count } });

describe('startup history benchmark', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('seeds exactly 500 pairs via the launched Core, then waits for the in-viewport reply', async () => {
    const { page, fetch, location, getByText, waitForFunction } = setup(38123);
    fetch.mockResolvedValueOnce(created()).mockResolvedValueOnce(seeded(1_000));

    const duration = await measureHistoryFirstScreen(page, 500);
    const [seedUrl, request] = fetch.mock.calls[1];
    const payload = JSON.parse(String(request?.body)) as { items: { transcript_kind: string; content: string }[] };
    expect(seedUrl).toBe('http://127.0.0.1:38123/api/conversations/synthetic%2Ftest/journal/seed');
    expect(payload.items).toHaveLength(1_000);
    expect(payload.items.at(-1)).toEqual({
      transcript_kind: 'assistant/message',
      content: 'WorkMate benchmark reply 0500',
    });
    expect(location.hash).toBe('/conversation/synthetic%2Ftest');
    expect(getByText).toHaveBeenCalledWith('WorkMate benchmark reply 0500', { exact: true });
    expect(waitForFunction).toHaveBeenCalledOnce();
    expect(duration).toBeGreaterThanOrEqual(0);
  });

  it('refuses to write to a guessed port', async () => {
    const { page, fetch } = setup(0);
    await expect(measureHistoryFirstScreen(page, 500)).rejects.toThrow('no valid Core port');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('does not collect a success sample when Core accepts only partial history', async () => {
    const { page, fetch, location } = setup(38123);
    fetch.mockResolvedValueOnce(created()).mockResolvedValueOnce(seeded(999));
    await expect(measureHistoryFirstScreen(page, 500)).rejects.toThrow('did not confirm the full');
    expect(location.hash).toBe('#/guid');
  });

  it('keeps a failed viewport wait as a failure and disposes the handle', async () => {
    const { page, fetch, waitForFunction, dispose } = setup(38123);
    fetch.mockResolvedValueOnce(created()).mockResolvedValueOnce(seeded(1_000));
    waitForFunction.mockRejectedValue(new Error('viewport timeout'));
    await expect(measureHistoryFirstScreen(page, 500)).rejects.toThrow('viewport timeout');
    expect(dispose).toHaveBeenCalledOnce();
  });
});

function mockRequest(url: string, method = 'GET'): Request {
  return { url: () => url, method: () => method } as Request;
}

function reply(request: Request, status: number): PlaywrightResponse {
  return { ok: () => status === 200, status: () => status, request: () => request } as PlaywrightResponse;
}

const SQLiteHistoryUrl = 'http://127.0.0.1:38123/api/conversations/synthetic%2Ftest/messages';

describe('ordinary SQLite history timing', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function sqliteSetup() {
    vi.spyOn(sqliteFixture, 'seedSqliteHistory').mockResolvedValue();
    const harness = setup(38123);
    harness.fetch.mockResolvedValueOnce(created());
    return harness;
  }

  it('correlates phases to the exact cursor request and retains attachment as the finish line', async () => {
    const { page, onScroll, events, olderRow, scroller } = sqliteSetup();
    onScroll.mockImplementation(() => {
      const unrelated = mockRequest(SQLiteHistoryUrl);
      const post = mockRequest(SQLiteHistoryUrl + '?before=x', 'POST');
      const previous = mockRequest(SQLiteHistoryUrl + '?before=x');
      const other = mockRequest(SQLiteHistoryUrl + '?before=x');
      for (const entry of [unrelated, post, previous, other]) events.emit('request', entry);
      events.emit('response', reply(unrelated, 503));
      events.emit('response', reply(other, 404));
      events.emit('requestfailed', other);
      events.emit('response', reply(previous, 200));
      events.emit('requestfinished', previous);
    });
    const result = await measureSqliteHistory(page, 500, '/isolated');
    expect(scroller.scrollTop).toBe(0);
    expect(olderRow.waitFor).toHaveBeenCalledWith({ state: 'attached', timeout: 500 });
    expect(result.previousPageResponseMs).toBeCloseTo(
      result.phases.scrollToDispatchMs + result.phases.dispatchToHeadersMs
    );
    expect(result.phases.bodyToAttachmentMs).toBeGreaterThanOrEqual(0);
    expect(events.eventNames()).toEqual([]);
  });

  it.each(['HTTP 503', 'request failed'])('rejects a matching %s and removes listeners', async (error) => {
    const { page, onScroll, events } = sqliteSetup();
    onScroll.mockImplementation(() => {
      const previous = mockRequest(SQLiteHistoryUrl + '?before=x');
      events.emit('request', previous);
      if (error === 'HTTP 503') events.emit('response', reply(previous, 503));
      else events.emit('requestfailed', previous);
    });
    await expect(measureSqliteHistory(page, 500, '/isolated')).rejects.toThrow(error);
    expect(events.eventNames()).toEqual([]);
  });

  it('reports body-to-attachment as unavailable when the body observer arrives later', async () => {
    const { page, onScroll, events } = sqliteSetup();
    onScroll.mockImplementation(() => {
      const previous = mockRequest(SQLiteHistoryUrl + '?before=x');
      events.emit('request', previous);
      events.emit('response', reply(previous, 200));
      setTimeout(() => events.emit('requestfinished', previous), 10);
    });
    expect((await measureSqliteHistory(page, 500, '/isolated')).phases.bodyToAttachmentMs).toBeNull();
  });
});
