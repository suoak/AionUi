/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Batch 4 PR-11B: helpers for the sandboxed HTML result card.
 *
 * Agent-generated HTML is untrusted. It is only ever rendered inside an iframe
 * with `sandbox="allow-scripts"` (opaque origin) and a strict CSP injected as the
 * first element of <head>, so it cannot reach the network, the host page, or
 * navigate anywhere.
 */

/** Largest HTML payload (UTF-8 bytes) that is rendered in the preview iframe. */
export const MAX_SANDBOXED_HTML_BYTES = 256 * 1024;

/** The only sandbox flags ever used: scripts may run, nothing else is granted. */
export const SANDBOXED_HTML_IFRAME_SANDBOX = 'allow-scripts';

/** Strict policy: no network at all; inline style/script and data: images/fonts only. */
export const SANDBOXED_HTML_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; font-src data:;";

/** Message type posted by the injected bridge when a reply-marked option is clicked. */
export const SANDBOXED_HTML_REPLY_MESSAGE = 'workmate:html-result-reply';

/** Longest reply text accepted from the sandboxed document. */
export const MAX_SANDBOXED_HTML_REPLY_CHARS = 4000;

const CSP_META = `<meta http-equiv="Content-Security-Policy" content="${SANDBOXED_HTML_CSP}">`;

/**
 * Bridge injected into the sandboxed document:
 * - clicking an element marked `data-reply` / `data-wm-reply` posts its reply text
 *   to the host (which may only fill the composer, never send);
 * - links never navigate the frame to another document (only in-page `#` anchors work);
 * - form submissions are cancelled.
 */
const BRIDGE_SCRIPT = `<script data-wm-html-result-bridge>(function(){
  function marked(el){return el&&el.hasAttribute&&(el.hasAttribute('data-reply')||el.hasAttribute('data-wm-reply'));}
  document.addEventListener('click',function(e){
    var node=e.target;var el=node&&node.nodeType===1?node:(node&&node.parentElement);
    var reply=null;var link=null;
    while(el){
      if(!reply&&marked(el))reply=el;
      var tag=el.tagName?el.tagName.toLowerCase():'';
      if(!link&&(tag==='a'||tag==='area'))link=el;
      el=el.parentElement;
    }
    if(reply){
      e.preventDefault();e.stopPropagation();
      var text=reply.getAttribute('data-reply');
      if(text==null)text=reply.getAttribute('data-wm-reply');
      text=String(text||'').trim()||String(reply.textContent||'').trim();
      if(text)parent.postMessage({type:'${SANDBOXED_HTML_REPLY_MESSAGE}',text:text.slice(0,${MAX_SANDBOXED_HTML_REPLY_CHARS})},'*');
      return;
    }
    if(link){
      var href=link.getAttribute('href')||link.getAttribute('xlink:href')||'';
      if(href.charAt(0)!=='#')e.preventDefault();
    }
  },true);
  document.addEventListener('submit',function(e){e.preventDefault();},true);
})();</script>`;

const escapeHtml = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** UTF-8 size in bytes. */
export const htmlByteLength = (html: string): number => new TextEncoder().encode(html).byteLength;

/** True when the HTML exceeds {@link MAX_SANDBOXED_HTML_BYTES} and must not be rendered. */
export const isHtmlOversized = (rawHtml: string): boolean => htmlByteLength(rawHtml) > MAX_SANDBOXED_HTML_BYTES;

const isRefreshMeta = (tag: string): boolean =>
  /\bhttp-equiv\s*=\s*(?:"\s*refresh\s*"|'\s*refresh\s*'|refresh(?=[\s/>]|$))/i.test(tag);

/**
 * Removes `<base>` elements and `<meta http-equiv="refresh">` tags (any attribute
 * order or quoting). Pure string transform, safe to call on fragments.
 */
export const stripUnsafeHtmlTags = (html: string): string =>
  html
    .replace(/<base\b[^>]*>/gi, '')
    .replace(/<\/base\s*>/gi, '')
    .replace(/<meta\b[^>]*>/gi, (tag) => (isRefreshMeta(tag) ? '' : tag));

/**
 * Builds the `srcDoc` for the sandboxed iframe.
 *
 * - strips `<base>` and refresh metas;
 * - injects the strict CSP meta immediately after the doctype, ahead of every other
 *   node including comments or markup placed before `<head>` (a meta CSP only
 *   governs what follows it);
 * - works for both fragments and full documents;
 * - appends the reply/navigation bridge at the end of `<body>`.
 */
export const buildSandboxedHtmlDocument = (rawHtml: string, title?: string): string => {
  const cleaned = stripUnsafeHtmlTags(rawHtml ?? '');
  const titleTag = title?.trim() ? `<title>${escapeHtml(title.trim())}</title>` : '';
  const headStart = `<meta charset="utf-8">${CSP_META}${titleTag}`;

  // Always place the CSP right after the doctype (or at the very start), never at
  // <head>: markup or comments before <head> (e.g. a fake head inside a comment)
  // would otherwise run before the policy. The parser hoists leading meta tags into <head>.
  const doctype = /^\s*<!doctype\s+html[^>]*>/i.exec(cleaned);
  const doc = doctype
    ? cleaned.slice(0, doctype.index + doctype[0].length) + headStart + cleaned.slice(doctype.index + doctype[0].length)
    : '<!DOCTYPE html>' + headStart + cleaned;

  const bodyClose = doc.toLowerCase().lastIndexOf('</body>');
  if (bodyClose >= 0) return doc.slice(0, bodyClose) + BRIDGE_SCRIPT + doc.slice(bodyClose);
  const htmlClose = doc.toLowerCase().lastIndexOf('</html>');
  if (htmlClose >= 0) return doc.slice(0, htmlClose) + BRIDGE_SCRIPT + doc.slice(htmlClose);
  return doc + BRIDGE_SCRIPT;
};

/**
 * Validates a `message` event coming from the sandboxed iframe and returns the
 * reply text, or `null` when the event is not a trusted reply selection.
 */
export const readSandboxedHtmlReply = (event: MessageEvent, frame: HTMLIFrameElement | null): string | null => {
  if (!frame || !frame.contentWindow || event.source !== frame.contentWindow) return null;
  const data: unknown = event.data;
  if (!data || typeof data !== 'object') return null;
  const { type, text } = data as { type?: unknown; text?: unknown };
  if (type !== SANDBOXED_HTML_REPLY_MESSAGE || typeof text !== 'string') return null;
  const trimmed = text.trim().slice(0, MAX_SANDBOXED_HTML_REPLY_CHARS);
  return trimmed ? trimmed : null;
};
