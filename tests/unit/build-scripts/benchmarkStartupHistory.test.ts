/**
 * @license
 * Copyright 2026 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { runInThisContext } from 'node:vm';
import type { Page, Response as PlaywrightResponse } from 'playwright';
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
  const waitForResponse = vi.fn();

  const getRowByTestId = vi.fn().mockReturnValue({ filter });
  const waitForFunction = vi.fn();
  const page = {
    evaluate: (fn: (arg: unknown) => unknown, arg: unknown) =>
      // Playwright serializes the callback and cannot carry Node closures into the page.
      runInThisContext(`(${String(fn)})`)(arg),
    getByTestId: vi.fn().mockReturnValue({
      getByTestId: getRowByTestId,
      evaluate: (fn: (el: typeof scroller) => void) => fn(scroller),
    }),
    getByText,
    setViewportSize: vi.fn(),
    waitForFunction,
    waitForResponse,
  } as unknown as Page;
  return { page, fetch, location, getByText, marker, waitForFunction, waitForResponse, dispose, olderRow, scroller };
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

function previousReplyResponse(url: string, status: number, method = 'GET'): PlaywrightResponse {
  return {
    url: () => url,
    ok: () => status === 200,
    status: () => status,
    request: () => ({ method: () => method }),
  } as PlaywrightResponse;
}

const SQLiteHistoryUrl = 'http://127.0.0.1:38123/api/conversations/synthetic%2Ftest/messages';

describe('ordinary SQLite history timing', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('times only the previous-page HTTP response and still waits for the older row', async () => {
    const { page, fetch, waitForResponse, olderRow, scroller } = setup(38123);
    vi.spyOn(sqliteFixture, 'seedSqliteHistory').mockResolvedValue();
    fetch.mockResolvedValueOnce(created());
    waitForResponse.mockImplementation((filter: (response: PlaywrightResponse) => boolean) => {
      expect(filter(previousReplyResponse(SQLiteHistoryUrl, 200))).toBe(false);
      expect(filter(previousReplyResponse(SQLiteHistoryUrl + '?before=x', 200, 'POST'))).toBe(false);
      const response = previousReplyResponse(SQLiteHistoryUrl + '?before=x', 200);
      expect(filter(response)).toBe(true);
      return Promise.resolve(response);
    });
    const result = await measureSqliteHistory(page, 500, '/isolated');
    expect(scroller.scrollTop).toBe(0);
    expect(olderRow.waitFor).toHaveBeenCalledWith({ state: 'attached', timeout: 500 });
    expect(result.previousPageResponseMs).toBeGreaterThan(0);
  });

  it('rejects a previous-page HTTP failure even if the older row attaches', async () => {
    const { page, fetch, waitForResponse } = setup(38123);
    vi.spyOn(sqliteFixture, 'seedSqliteHistory').mockResolvedValue();
    fetch.mockResolvedValueOnce(created());
    waitForResponse.mockResolvedValue(previousReplyResponse(SQLiteHistoryUrl + '?before=x', 503));
    await expect(measureSqliteHistory(page, 500, '/isolated')).rejects.toThrow('previous page HTTP 503');
  });
});
