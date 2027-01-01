/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@arco-design/web-react';
import { copyText } from '@/renderer/utils/ui/clipboard';
import {
  buildSandboxedHtmlDocument,
  htmlByteLength,
  isHtmlOversized,
  MAX_SANDBOXED_HTML_BYTES,
  readSandboxedHtmlReply,
  SANDBOXED_HTML_IFRAME_SANDBOX,
} from './sandboxedHtmlResult.utils';
import styles from './SandboxedHtmlResultCard.module.css';

export type SandboxedHtmlResultCardProps = {
  /** Agent-generated HTML (untrusted). Rendered only inside the sandboxed iframe. */
  html: string;
  /** Optional card title; defaults to the localized "HTML result". */
  title?: string;
  /**
   * Called with the reply text when the user clicks an option marked `data-reply`
   * inside the preview. The host may only fill the composer with it, never send.
   * Without it, reply-marked options do nothing.
   */
  onFillReply?: (text: string) => void;
  className?: string;
};

type ViewMode = 'preview' | 'source';
type CopyState = 'idle' | 'copied' | 'failed';

const COPIED_FEEDBACK_MS = 2000;

const formatKilobytes = (bytes: number): string => (bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0);

/**
 * Batch 4 PR-11B: sandboxed HTML result card.
 *
 * Shows rich agent-generated HTML in an iframe with `sandbox="allow-scripts"` only
 * (no same-origin, top navigation, forms, popups or modals) and a strict CSP, so the
 * content cannot reach the network or the host. Offers Preview / Source, expand /
 * collapse and Copy HTML. Renders nothing for empty HTML; oversized HTML shows a
 * warning instead of the iframe while still allowing the source to be copied.
 * Standalone: the host decides where to mount it.
 */
const SandboxedHtmlResultCard: React.FC<SandboxedHtmlResultCardProps> = ({ html, title, onFillReply, className }) => {
  const { t } = useTranslation();
  const [mode, setMode] = useState<ViewMode>('preview');
  const [expanded, setExpanded] = useState(false);
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const raw = typeof html === 'string' ? html : '';
  const empty = raw.trim().length === 0;
  const oversized = !empty && isHtmlOversized(raw);

  const frameTitle = title?.trim() || t('conversation.htmlResultCard.title');
  const srcDoc = useMemo(
    () => (empty || oversized ? '' : buildSandboxedHtmlDocument(raw, frameTitle)),
    [empty, oversized, raw, frameTitle]
  );

  useEffect(
    () => () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    },
    []
  );

  useEffect(() => {
    if (!onFillReply) return;
    const onMessage = (event: MessageEvent) => {
      const text = readSandboxedHtmlReply(event, iframeRef.current);
      if (text) onFillReply(text);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [onFillReply]);

  const handleCopy = useCallback(async () => {
    if (copyTimer.current) clearTimeout(copyTimer.current);
    try {
      await copyText(raw);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
    copyTimer.current = setTimeout(() => setCopyState('idle'), COPIED_FEEDBACK_MS);
  }, [raw]);

  if (empty) return null;

  const showSource = oversized || mode === 'source';
  const copyLabel =
    copyState === 'copied'
      ? t('conversation.htmlResultCard.copied')
      : copyState === 'failed'
        ? t('conversation.htmlResultCard.copyFailed')
        : t('conversation.htmlResultCard.copyHtml');

  return (
    <section
      className={`${styles.root} rd-8px border border-solid border-[var(--color-border-2)] bg-1 flex flex-col min-w-0 ${className ?? ''}`}
      aria-label={frameTitle}
      data-testid='sandboxed-html-result-card'
      data-oversized={oversized ? 'true' : 'false'}
      data-mode={showSource ? 'source' : 'preview'}
      data-expanded={expanded ? 'true' : 'false'}
    >
      <header className={styles.header} data-testid='sandboxed-html-result-header'>
        <div className={`${styles.title} flex flex-wrap items-center gap-6px`}>
          <span
            className='text-13px font-medium text-t-primary break-words min-w-0'
            data-testid='sandboxed-html-result-title'
          >
            {frameTitle}
          </span>
          <span
            className='inline-flex items-center gap-4px px-6px rd-4px border border-solid border-[var(--color-border-2)] bg-2 text-11px text-t-secondary whitespace-nowrap'
            title={t('conversation.htmlResultCard.sandboxedHint')}
            data-testid='sandboxed-html-result-pill'
          >
            <span className='w-6px h-6px rd-full bg-wm-status-idle' aria-hidden />
            {t('conversation.htmlResultCard.sandboxedPreview')}
          </span>
        </div>
        <div className={styles.controls} data-testid='sandboxed-html-result-controls'>
          {!oversized ? (
            <div className={styles.segmented} role='group' aria-label={t('conversation.htmlResultCard.viewMode')}>
              <Button
                size='mini'
                type='text'
                aria-pressed={mode === 'preview'}
                className={mode === 'preview' ? '!bg-fill-2 !text-t-primary' : '!text-t-secondary'}
                onClick={() => setMode('preview')}
                data-testid='sandboxed-html-result-preview'
              >
                {t('conversation.htmlResultCard.preview')}
              </Button>
              <Button
                size='mini'
                type='text'
                aria-pressed={mode === 'source'}
                className={mode === 'source' ? '!bg-fill-2 !text-t-primary' : '!text-t-secondary'}
                onClick={() => setMode('source')}
                data-testid='sandboxed-html-result-source'
              >
                {t('conversation.htmlResultCard.source')}
              </Button>
            </div>
          ) : null}
          {!oversized ? (
            <Button
              size='mini'
              type='text'
              className='!text-t-secondary'
              aria-expanded={expanded}
              onClick={() => setExpanded((value) => !value)}
              data-testid='sandboxed-html-result-expand'
            >
              {expanded ? t('conversation.htmlResultCard.collapse') : t('conversation.htmlResultCard.expand')}
            </Button>
          ) : null}
          <Button
            size='mini'
            type='text'
            className='!text-t-secondary'
            onClick={() => {
              void handleCopy();
            }}
            data-testid='sandboxed-html-result-copy'
            data-copy-state={copyState}
          >
            {copyLabel}
          </Button>
        </div>
      </header>

      {oversized ? (
        <div
          className='flex flex-col gap-4px px-12px py-10px min-w-0'
          role='status'
          data-testid='sandboxed-html-result-oversized'
        >
          <span className='text-13px font-medium text-t-primary'>
            {t('conversation.htmlResultCard.oversizedTitle')}
          </span>
          <span className='text-12px text-t-secondary break-words'>
            {t('conversation.htmlResultCard.oversizedDescription', {
              size: formatKilobytes(htmlByteLength(raw)),
              limit: formatKilobytes(MAX_SANDBOXED_HTML_BYTES),
            })}
          </span>
        </div>
      ) : showSource ? (
        <pre
          className={`${styles.source} ${expanded ? styles.sourceExpanded : ''} text-t-primary bg-1`}
          aria-label={t('conversation.htmlResultCard.sourceLabel')}
          data-testid='sandboxed-html-result-source-view'
        >
          {raw}
        </pre>
      ) : (
        <iframe
          ref={iframeRef}
          className={`${styles.frame} ${expanded ? styles.frameExpanded : ''}`}
          srcDoc={srcDoc}
          sandbox={SANDBOXED_HTML_IFRAME_SANDBOX}
          referrerPolicy='no-referrer'
          loading='lazy'
          title={t('conversation.htmlResultCard.frameTitle')}
          data-testid='sandboxed-html-result-iframe'
        />
      )}
    </section>
  );
};

export default SandboxedHtmlResultCard;
