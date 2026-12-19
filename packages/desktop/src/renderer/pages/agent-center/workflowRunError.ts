/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

export type WorkflowRunErrorSummary = {
  /** Human-readable message, with any embedded provider JSON unwrapped. */
  message: string;
  /** HTTP status reported by the provider, when the error names one. */
  status?: number;
  /** Known provider error code used for localization, when recognized. */
  code?: 'overloaded' | 'invalid_api_key' | 'rate_limited' | 'local_test_failure';
};

const INTERNAL_PREFIX = /^(?:[\w.-]+ agent error:\s*)?(?:provider error:\s*)?/i;
const API_STATUS = /API error (\d{3})\s*:?\s*/i;
const LOCAL_TEST_PREFIX = /^Local test endpoint(?: is)?\s*/i;

function readJsonMessage(payload: unknown): { message?: string; code?: string } {
  if (typeof payload === 'string') return { message: payload.trim() || undefined };
  if (!payload || typeof payload !== 'object') return {};
  const record = payload as Record<string, unknown>;
  const nested = record.error && typeof record.error === 'object' ? (record.error as Record<string, unknown>) : record;
  const message =
    (typeof nested.message === 'string' && nested.message.trim()) ||
    (typeof record.message === 'string' && record.message.trim()) ||
    (typeof record.detail === 'string' && record.detail.trim()) ||
    (typeof record.error_description === 'string' && record.error_description.trim()) ||
    undefined;
  const code =
    (typeof nested.code === 'string' && nested.code.trim()) ||
    (typeof record.code === 'string' && record.code.trim()) ||
    undefined;
  if (!message && nested.error) {
    return readJsonMessage(nested.error);
  }
  return { message, code };
}

function classifyKnownError(message: string, code?: string): WorkflowRunErrorSummary['code'] | undefined {
  const lower = message.toLowerCase();
  const codeLower = code?.toLowerCase();
  if (codeLower === 'overloaded' || /\boverloaded\b/.test(lower)) return 'overloaded';
  if (codeLower === 'rate_limited' || /\brate[- ]?limit/.test(lower)) return 'rate_limited';
  if (codeLower === 'invalid_api_key' || /invalid api key/.test(lower)) return 'invalid_api_key';
  if (/local test endpoint/.test(lower)) return 'local_test_failure';
  return undefined;
}

/**
 * Turns a stored run error such as
 * `Aionrs agent error: Provider error: API error 503: {"error":{"message":"overloaded"}}`
 * into the provider's own message plus the HTTP status. The raw text stays
 * available under the run's technical details.
 */
export function summarizeWorkflowRunError(raw: string | null | undefined): WorkflowRunErrorSummary {
  const text = (raw ?? '').trim();
  if (!text) return { message: '' };
  const jsonStart = text.search(/[{[]/);
  let message = text;
  let code: string | undefined;
  if (jsonStart >= 0) {
    try {
      const extracted = readJsonMessage(JSON.parse(text.slice(jsonStart)));
      if (extracted.message) message = extracted.message;
      code = extracted.code;
    } catch {
      // Not JSON: keep the original text.
    }
  }
  const statusMatch = text.match(API_STATUS);
  const status = statusMatch ? Number(statusMatch[1]) : undefined;
  if (message === text && jsonStart < 0 && statusMatch) {
    const rest = text.slice((statusMatch.index ?? 0) + statusMatch[0].length).trim();
    if (rest) message = rest;
  }
  message = message.replace(INTERNAL_PREFIX, '').trim() || text;
  const known = classifyKnownError(message, code);
  // Drop local-test boilerplate from the default message; keep meaning via known code.
  if (known === 'overloaded' || known === 'local_test_failure') {
    message =
      message
        .replace(LOCAL_TEST_PREFIX, '')
        .replace(/\(scripted failure\)/gi, '')
        .trim() || message;
  }
  return {
    message,
    ...(status ? { status } : {}),
    ...(known ? { code: known } : {}),
  };
}
