/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SandboxedHtmlResultCard from '@/renderer/pages/tasks/SandboxedHtmlResultCard';
import {
  buildSandboxedHtmlDocument,
  htmlByteLength,
  isHtmlOversized,
  MAX_SANDBOXED_HTML_BYTES,
  readSandboxedHtmlReply,
  SANDBOXED_HTML_CSP,
  SANDBOXED_HTML_IFRAME_SANDBOX,
  SANDBOXED_HTML_REPLY_MESSAGE,
  stripUnsafeHtmlTags,
} from '@/renderer/pages/tasks/sandboxedHtmlResult.utils';

const copyTextMock = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));

vi.mock('@/renderer/utils/ui/clipboard', () => ({
  copyText: copyTextMock,
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) => (options ? `${key} ${JSON.stringify(options)}` : key),
    i18n: { language: 'en-US' },
  }),
}));

const makeMessage = (data: unknown, src: unknown) => ({ data, source: src }) as unknown as MessageEvent;

const sendMessage = (data: unknown, source: unknown) => {
  const event = new MessageEvent('message', { data });
  Object.defineProperty(event, 'source', { value: source });
  window.dispatchEvent(event);
};

const SAMPLE = '<h1>Report</h1><p>All checks passed.</p>';

const iframe = () => screen.getByTestId('sandboxed-html-result-iframe') as HTMLIFrameElement;

beforeEach(() => {
  copyTextMock.mockClear();
  copyTextMock.mockResolvedValue(undefined);
});

afterEach(() => cleanup());

describe('sandboxedHtmlResult utils', () => {
  it('caps the preview at 256 KB measured in UTF-8 bytes', () => {
    expect(MAX_SANDBOXED_HTML_BYTES).toBe(256 * 1024);
    expect(isHtmlOversized('a'.repeat(MAX_SANDBOXED_HTML_BYTES))).toBe(false);
    expect(isHtmlOversized('a'.repeat(MAX_SANDBOXED_HTML_BYTES + 1))).toBe(true);
    // Multi-byte characters count by bytes, not code units.
    const cjk = '汉'.repeat(Math.floor(MAX_SANDBOXED_HTML_BYTES / 3) + 1);
    expect(cjk.length).toBeLessThan(MAX_SANDBOXED_HTML_BYTES);
    expect(htmlByteLength(cjk)).toBeGreaterThan(MAX_SANDBOXED_HTML_BYTES);
    expect(isHtmlOversized(cjk)).toBe(true);
  });

  it('uses only the allow-scripts sandbox flag', () => {
    expect(SANDBOXED_HTML_IFRAME_SANDBOX).toBe('allow-scripts');
  });

  it('wraps a fragment in a full document with the strict CSP first in head', () => {
    const doc = buildSandboxedHtmlDocument(SAMPLE, 'Report');
    expect(doc.startsWith('<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy"')).toBe(
      true
    );
    expect(doc).toContain(SAMPLE);
    expect(doc).toContain(`<meta http-equiv="Content-Security-Policy" content="${SANDBOXED_HTML_CSP}">`);
    expect(SANDBOXED_HTML_CSP).toBe(
      "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; font-src data:;"
    );
    expect(doc).toContain('<title>Report</title>');
    const cspAt = doc.indexOf('Content-Security-Policy');
    expect(cspAt).toBeGreaterThan(-1);

    expect(cspAt).toBeLessThan(doc.indexOf('<h1>'));
  });

  it('injects the CSP before <head> in a full document, ahead of existing content', () => {
    const full =
      '<!DOCTYPE html><html lang="en"><head><script>window.early = 1</script><title>T</title></head><body><p>x</p></body></html>';
    const doc = buildSandboxedHtmlDocument(full);
    const headAt = doc.indexOf('<head>');
    const cspAt = doc.indexOf('Content-Security-Policy');
    expect(cspAt).toBeLessThan(headAt);
    expect(cspAt).toBeLessThan(doc.indexOf('window.early'));
    expect(doc.indexOf('data-wm-html-result-bridge')).toBeLessThan(doc.indexOf('</body>'));
    expect(doc.match(/<html/gi)).toHaveLength(1);
  });

  it('places the CSP before any markup that precedes <head>, including fake heads in comments', () => {
    const tricky =
      '<!DOCTYPE html><!-- <head> --><script src="https://evil.example/x.js"></script><html><head><title>t</title></head><body>ok</body></html>';
    const doc = buildSandboxedHtmlDocument(tricky);
    const cspAt = doc.indexOf('Content-Security-Policy');
    expect(doc.startsWith('<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy"')).toBe(
      true
    );
    expect(cspAt).toBeLessThan(doc.indexOf('evil.example'));
    expect(cspAt).toBeLessThan(doc.indexOf('<!-- <head> -->'));
    const noHead = buildSandboxedHtmlDocument('<html><body><p>no head</p></body></html>');
    expect(noHead.indexOf('Content-Security-Policy')).toBeLessThan(noHead.indexOf('<html>'));
    const leadingSpace = buildSandboxedHtmlDocument('  \n<!doctype html><p>only doctype</p>');
    expect(leadingSpace.indexOf('Content-Security-Policy')).toBeLessThan(leadingSpace.indexOf('<p>only doctype</p>'));
  });

  it('strips <base> tags and refresh metas in any quoting or attribute order', () => {
    const hostile = [
      '<base href="https://evil.example/">',
      "<BASE HREF='https://evil.example/'>",
      '<base target="_blank" />',
      '<meta http-equiv="refresh" content="0;url=https://evil.example/">',
      "<meta content='0; url=https://evil.example/' http-equiv='REFRESH'>",
      '<meta http-equiv=refresh content="0">',
      '<meta name="viewport" content="width=device-width">',
    ].join('');
    const stripped = stripUnsafeHtmlTags(hostile);
    expect(stripped).not.toMatch(/<base/i);
    expect(stripped).not.toMatch(/refresh/i);
    expect(stripped).toContain('<meta name="viewport"');

    const doc = buildSandboxedHtmlDocument(`<html><head>${hostile}</head><body>ok</body></html>`);
    expect(doc).not.toMatch(/<base/i);
    expect(doc).not.toMatch(/http-equiv\s*=\s*["']?\s*refresh/i);
    expect(doc).toContain('ok');
  });

  it('escapes the title', () => {
    const doc = buildSandboxedHtmlDocument(SAMPLE, '</title><script>alert(1)</script>');
    expect(doc).not.toContain('<title></title><script>');
    expect(doc).toContain('&lt;/title&gt;&lt;script&gt;');
  });

  it('accepts reply messages only from its own iframe and only with the reply type', () => {
    const frame = document.createElement('iframe');
    document.body.appendChild(frame);
    const source = frame.contentWindow;
    expect(
      readSandboxedHtmlReply(makeMessage({ type: SANDBOXED_HTML_REPLY_MESSAGE, text: '  yes  ' }, source), frame)
    ).toBe('yes');
    expect(
      readSandboxedHtmlReply(makeMessage({ type: SANDBOXED_HTML_REPLY_MESSAGE, text: 'yes' }, window), frame)
    ).toBeNull();
    expect(readSandboxedHtmlReply(makeMessage({ type: 'other', text: 'yes' }, source), frame)).toBeNull();
    expect(
      readSandboxedHtmlReply(makeMessage({ type: SANDBOXED_HTML_REPLY_MESSAGE, text: 42 }, source), frame)
    ).toBeNull();
    expect(
      readSandboxedHtmlReply(makeMessage({ type: SANDBOXED_HTML_REPLY_MESSAGE, text: '   ' }, source), frame)
    ).toBeNull();
    expect(readSandboxedHtmlReply(makeMessage('plain', source), frame)).toBeNull();
    expect(
      readSandboxedHtmlReply(makeMessage({ type: SANDBOXED_HTML_REPLY_MESSAGE, text: 'yes' }, source), null)
    ).toBeNull();
    frame.remove();
  });
});

describe('SandboxedHtmlResultCard', () => {
  it('renders nothing for empty or whitespace-only HTML', () => {
    const { container, rerender } = render(<SandboxedHtmlResultCard html='' />);
    expect(container.firstChild).toBeNull();
    rerender(<SandboxedHtmlResultCard html={'  \n\t '} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders the iframe with sandbox="allow-scripts" only', () => {
    render(<SandboxedHtmlResultCard html={SAMPLE} />);
    const frame = iframe();
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts');
    const sandbox = frame.getAttribute('sandbox') ?? '';
    for (const flag of [
      'allow-same-origin',
      'allow-top-navigation',
      'allow-forms',
      'allow-popups',
      'allow-modals',
      'allow-downloads',
      'allow-top-navigation-by-user-activation',
    ]) {
      expect(sandbox.split(/\s+/)).not.toContain(flag);
    }
    expect(frame.getAttribute('referrerpolicy')).toBe('no-referrer');
    const srcDoc = frame.getAttribute('srcdoc') ?? '';
    expect(srcDoc).toContain('Content-Security-Policy');
    expect(srcDoc).toContain(SAMPLE);
    expect(screen.getByTestId('sandboxed-html-result-pill').textContent).toContain(
      'conversation.htmlResultCard.sandboxedPreview'
    );
    expect(screen.getByTestId('sandboxed-html-result-title').textContent).toBe('conversation.htmlResultCard.title');
  });

  it('uses a custom title when given', () => {
    render(<SandboxedHtmlResultCard html={SAMPLE} title='Coverage report' />);
    expect(screen.getByTestId('sandboxed-html-result-title').textContent).toBe('Coverage report');
    expect(iframe().getAttribute('srcdoc')).toContain('<title>Coverage report</title>');
  });

  it('strips base and refresh tags from the rendered srcDoc', () => {
    render(
      <SandboxedHtmlResultCard
        html={
          '<base href="https://evil.example/"><meta http-equiv="refresh" content="0;url=https://evil.example"><p>x</p>'
        }
      />
    );
    const srcDoc = iframe().getAttribute('srcdoc') ?? '';
    expect(srcDoc).not.toMatch(/<base/i);
    expect(srcDoc).not.toMatch(/refresh/i);
    expect(srcDoc.indexOf('Content-Security-Policy')).toBeLessThan(srcDoc.indexOf('<p>x</p>'));
  });

  it('shows a warning without an iframe for oversized HTML, and still copies the source', async () => {
    const big = `<p>${'x'.repeat(MAX_SANDBOXED_HTML_BYTES)}</p>`;
    render(<SandboxedHtmlResultCard html={big} />);
    expect(screen.queryByTestId('sandboxed-html-result-iframe')).toBeNull();
    expect(screen.getByTestId('sandboxed-html-result-oversized')).toBeTruthy();
    expect(screen.queryByTestId('sandboxed-html-result-source-view')).toBeNull();
    expect(screen.queryByTestId('sandboxed-html-result-preview')).toBeNull();
    fireEvent.click(screen.getByTestId('sandboxed-html-result-copy'));
    await waitFor(() => expect(copyTextMock).toHaveBeenCalledWith(big));
  });

  it('toggles between preview and source', () => {
    render(<SandboxedHtmlResultCard html={SAMPLE} />);
    expect(screen.getByTestId('sandboxed-html-result-preview').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByTestId('sandboxed-html-result-source'));
    expect(screen.queryByTestId('sandboxed-html-result-iframe')).toBeNull();
    expect(screen.getByTestId('sandboxed-html-result-source-view').textContent).toBe(SAMPLE);
    expect(screen.getByTestId('sandboxed-html-result-source').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByTestId('sandboxed-html-result-preview'));
    expect(iframe()).toBeTruthy();
    expect(screen.queryByTestId('sandboxed-html-result-source-view')).toBeNull();
  });

  it('expands and collapses the preview height', () => {
    render(<SandboxedHtmlResultCard html={SAMPLE} />);
    const card = screen.getByTestId('sandboxed-html-result-card');
    expect(card.getAttribute('data-expanded')).toBe('false');
    expect(iframe().className).not.toMatch(/frameExpanded/);
    const toggle = screen.getByTestId('sandboxed-html-result-expand');
    expect(toggle.textContent).toBe('conversation.htmlResultCard.expand');
    fireEvent.click(toggle);
    expect(card.getAttribute('data-expanded')).toBe('true');
    expect(iframe().className).toMatch(/frameExpanded/);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.textContent).toBe('conversation.htmlResultCard.collapse');
    fireEvent.click(toggle);
    expect(card.getAttribute('data-expanded')).toBe('false');
    expect(iframe().className).not.toMatch(/frameExpanded/);
  });

  it('copies the original HTML and shows copied feedback', async () => {
    const original = '<base href="https://x.example/"><p>copy me</p>';
    render(<SandboxedHtmlResultCard html={original} />);
    const button = screen.getByTestId('sandboxed-html-result-copy');
    expect(button.textContent).toBe('conversation.htmlResultCard.copyHtml');
    fireEvent.click(button);
    await waitFor(() => expect(button.getAttribute('data-copy-state')).toBe('copied'));
    expect(copyTextMock).toHaveBeenCalledTimes(1);
    expect(copyTextMock).toHaveBeenCalledWith(original);
    expect(button.textContent).toBe('conversation.htmlResultCard.copied');
  });

  it('shows a failure state when copying fails', async () => {
    copyTextMock.mockRejectedValueOnce(new Error('denied'));
    render(<SandboxedHtmlResultCard html={SAMPLE} />);
    const button = screen.getByTestId('sandboxed-html-result-copy');
    fireEvent.click(button);
    await waitFor(() => expect(button.getAttribute('data-copy-state')).toBe('failed'));
    expect(button.textContent).toBe('conversation.htmlResultCard.copyFailed');
  });

  it('fills a reply only from its own iframe message and never otherwise', () => {
    const onFillReply = vi.fn();
    render(<SandboxedHtmlResultCard html={'<button data-reply="Option A">A</button>'} onFillReply={onFillReply} />);
    const frame = iframe();
    sendMessage({ type: SANDBOXED_HTML_REPLY_MESSAGE, text: 'Option A' }, window);
    sendMessage({ type: 'other', text: 'Option B' }, frame.contentWindow);
    expect(onFillReply).not.toHaveBeenCalled();
    sendMessage({ type: SANDBOXED_HTML_REPLY_MESSAGE, text: 'Option A' }, frame.contentWindow);
    expect(onFillReply).toHaveBeenCalledTimes(1);
    expect(onFillReply).toHaveBeenCalledWith('Option A');
  });
});
