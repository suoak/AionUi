import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReviewThread } from '@/common/types/agent/taskSession';

const mocks = vi.hoisted(() => ({
  start: vi.fn(),
  stop: vi.fn(),
  statusOn: vi.fn(() => () => undefined),
  list: vi.fn(),
  create: vi.fn(),
  resolve: vi.fn(),
  reopen: vi.fn(),
  addComment: vi.fn(),
  remove: vi.fn(),
  sendBatch: vi.fn(),
}));

vi.mock('@/common', () => ({
  ipcBridge: {
    pptPreview: {
      start: { invoke: mocks.start },
      stop: { invoke: mocks.stop },
      status: { on: mocks.statusOn },
    },
    wordPreview: {
      start: { invoke: mocks.start },
      stop: { invoke: mocks.stop },
      status: { on: mocks.statusOn },
    },
    excelPreview: {
      start: { invoke: mocks.start },
      stop: { invoke: mocks.stop },
      status: { on: mocks.statusOn },
    },
    review: {
      list: { invoke: mocks.list },
      create: { invoke: mocks.create },
      update: { invoke: vi.fn() },
      resolve: { invoke: mocks.resolve },
      reopen: { invoke: mocks.reopen },
      addComment: { invoke: mocks.addComment },
      remove: { invoke: mocks.remove },
      sendBatch: { invoke: mocks.sendBatch },
    },
  },
}));
const tStable = vi.hoisted(() => {
  const t = (key: string, options?: Record<string, unknown>) => (options ? `${key} ${JSON.stringify(options)}` : key);
  return { t };
});
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: tStable.t }),
}));
vi.mock('@/renderer/components/Markdown', () => ({
  default: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('@/renderer/components/media/WebviewHost', () => ({
  default: ({ url }: { url: string }) => <div data-testid='office-webview' data-url={url} />,
}));

import OfficeWatchViewer from '@/renderer/pages/conversation/Preview/components/viewers/OfficeWatchViewer';

const thread = (over: Partial<ReviewThread> = {}): ReviewThread => ({
  id: 't1',
  scope_kind: 'task_run',
  scope_id: 'office:c1',
  file_path: 'deck.pptx',
  side: 'new',
  start_line: 2,
  end_line: 2,
  status: 'open',
  moved_fuzzy: false,
  anchor: { v: 1, before: [], lines: ['Slide 2'], after: [], hunk_header: 'Slide 2' },
  comments: [{ id: 'c1', thread_id: 't1', author: 'user', body: 'note', created_at: 1, updated_at: 1 }],
  created_at: 1,
  updated_at: 1,
  ...over,
});

describe('OfficeWatchViewer review drawer', () => {
  let electronApiStub: unknown;

  beforeEach(() => {
    const w = window as Window & { electronAPI?: unknown };
    electronApiStub = w.electronAPI;
    delete w.electronAPI;
    window.location.hash = '#/conversation/c1';
    mocks.start.mockResolvedValue({ url: '/api/ppt-proxy/59324' });
    mocks.stop.mockResolvedValue(undefined);
    mocks.list.mockResolvedValue([thread()]);
  });

  afterEach(async () => {
    (window as Window & { electronAPI?: unknown }).electronAPI = electronApiStub;
    await act(async () => cleanup());
    vi.clearAllMocks();
  });

  it('keeps the iframe mounted when the review drawer is toggled open and closed', async () => {
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <div style={{ height: 400 }}>
          <OfficeWatchViewer docType='ppt' file_path='/ws/deck.pptx' workspace='/ws' file_name='deck.pptx' />
        </div>
      </SWRConfig>
    );

    const iframe = await waitFor(() => {
      const node = document.querySelector('iframe');
      expect(node).not.toBeNull();
      return node as HTMLIFrameElement;
    });
    const src = iframe.src || iframe.getAttribute('src');
    expect(src).toContain('/api/ppt-proxy/59324');

    fireEvent.click(await screen.findByTestId('office-review-toggle'));
    expect(await screen.findByTestId('office-review-drawer')).toBeInTheDocument();
    const iframeAfterOpen = document.querySelector('iframe') as HTMLIFrameElement;
    expect(iframeAfterOpen).toBe(iframe);
    expect(screen.getByTestId('office-watch-surface').contains(iframeAfterOpen)).toBe(true);

    fireEvent.click(screen.getByTestId('office-review-close'));
    await waitFor(() => expect(screen.queryByTestId('office-review-drawer')).toBeNull());
    expect(document.querySelector('iframe')).toBe(iframe);
  });

  it.each(['word', 'excel'] as const)(
    'allows one manual %s retry after a failed start without stopping the replacement',
    async (docType) => {
      const file = docType === 'word' ? 'word-retry.docx' : 'excel-retry.xlsx';
      mocks.start
        .mockResolvedValueOnce({ url: '', error: 'OFFICECLI_START_FAILED' })
        .mockResolvedValueOnce({ url: '/api/office-watch-proxy/51111' });
      // Only Electron introduces this recovery affordance.
      (window as Window & { electronAPI?: unknown }).electronAPI = electronApiStub;
      render(<OfficeWatchViewer docType={docType} file_path={'/ws/' + file} />);
      const button = await screen.findByRole('button', { name: /^common.retry/ });
      expect(mocks.start).toHaveBeenCalledTimes(1);
      act(() => {
        button.click();
        button.click();
      });
      expect(await screen.findByTestId('office-webview')).toHaveAttribute('data-url', 'http://127.0.0.1:51111/');
      expect(mocks.start).toHaveBeenCalledTimes(2);
      expect(mocks.stop).not.toHaveBeenCalled();
    }
  );

  it('ignores a late retry for another file and drains it before starting the same file again', async () => {
    (window as Window & { electronAPI?: unknown }).electronAPI = electronApiStub;
    let finishRetry!: (result: { url: string }) => void;
    let finishStop!: () => void;
    const retryResult = new Promise<{ url: string }>((r) => (finishRetry = r));
    const oldStop = new Promise<void>((r) => (finishStop = r));
    const a = '/ws/switch-a.docx';
    const b = '/ws/switch-b.docx';
    mocks.start
      .mockResolvedValueOnce({ url: '', error: 'OFFICECLI_START_FAILED' })
      .mockReturnValueOnce(retryResult)
      .mockResolvedValueOnce({ url: '/api/office-watch-proxy/52222' })
      .mockResolvedValueOnce({ url: '/api/office-watch-proxy/53333' });
    mocks.stop.mockImplementation(({ file_path }) => (file_path === a ? oldStop : Promise.resolve()));
    const { rerender } = render(<OfficeWatchViewer docType='word' file_path={a} />);
    fireEvent.click(await screen.findByRole('button', { name: /^common.retry/ }));
    rerender(<OfficeWatchViewer docType='word' file_path={b} />);
    expect(await screen.findByTestId('office-webview')).toHaveAttribute('data-url', 'http://127.0.0.1:52222/');
    expect(mocks.stop).not.toHaveBeenCalled();
    await act(async () => finishRetry({ url: '/api/office-watch-proxy/54444' }));
    expect(screen.getByTestId('office-webview')).toHaveAttribute('data-url', 'http://127.0.0.1:52222/');
    expect(mocks.stop).toHaveBeenCalledWith({ file_path: a, file: undefined });
    rerender(<OfficeWatchViewer docType='word' file_path={a} />);
    expect(mocks.start).toHaveBeenCalledTimes(3);
    expect(screen.queryByTestId('office-webview')).toBeNull();
    await act(async () => finishStop());
    expect(await screen.findByTestId('office-webview')).toHaveAttribute('data-url', 'http://127.0.0.1:53333/');
    expect(mocks.start).toHaveBeenCalledTimes(4);
  });
});
