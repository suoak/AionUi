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
};

const INTERNAL_PREFIX = /^(?:[\w.-]+ agent error:\s*)?(?:provider error:\s*)?/i;
const API_STATUS = /API error (\d{3})\s*:?\s*/i;

function readJsonMessage(payload: unknown): string | undefined {
  if (typeof payload === 'string') return payload.trim() || undefined;
  if (!payload || typeof payload !== 'object') return undefined;
  const record = payload as Record<string, unknown>;
  for (const key of ['error', 'message', 'detail', 'error_description']) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    const nested = readJsonMessage(value);
    if (nested) return nested;
  }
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
  if (jsonStart >= 0) {
    try {
      const extracted = readJsonMessage(JSON.parse(text.slice(jsonStart)));
      if (extracted) message = extracted;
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
  return status ? { message, status } : { message };
}
