/**
 * @license
 * Copyright 2026 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { runInThisContext } from 'node:vm';
import type { Page } from 'playwright';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { measureHistoryFirstScreen } from '../../../scripts/startup-bench/historyScenario';

function setup(port?: number) {
  const location = { hash: '#/guid' };
  vi.stubGlobal('window', { location, __backendPort: port });
  const fetch = vi.fn<typeof globalThis.fetch>();
  vi.stubGlobal('fetch', fetch);
  const dispose = vi.fn();
  const marker = vi.fn().mockResolvedValue({ dispose });
  const getByText = vi.fn();
  const filter = vi.fn().mockReturnValue({ elementHandle: marker });
  const getRowByTestId = vi.fn().mockReturnValue({ filter });
  const waitForFunction = vi.fn();
  const page = {
    evaluate: (fn: (arg: unknown) => unknown, arg: unknown) =>
      // Playwright serializes the callback and cannot carry Node closures into the page.
      runInThisContext(`(${String(fn)})`)(arg),
    getByTestId: vi.fn().mockReturnValue({ getByTestId: getRowByTestId }),
    getByText,
    setViewportSize: vi.fn(),
    waitForFunction,
  } as unknown as Page;
  return { page, fetch, location, getByText, marker, waitForFunction, dispose };
}

const created = () => Response.json({ data: { id: 'synthetic/test' } });
const seeded = (count: number) => Response.json({ data: { event_count: count, model_visible_count: count } });

describe('startup history benchmark', () => {
  afterEach(() => vi.unstubAllGlobals());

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
