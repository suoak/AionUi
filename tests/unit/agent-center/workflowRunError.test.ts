import { describe, expect, it } from 'vitest';
import { summarizeWorkflowRunError } from '@/renderer/pages/agent-center/workflowRunError';

describe('summarizeWorkflowRunError', () => {
  it('unwraps provider JSON, reports the HTTP status, and classifies overloaded', () => {
    expect(
      summarizeWorkflowRunError(
        'Aionrs agent error: Provider error: API error 503: {"error":{"message":"Local test endpoint is overloaded (scripted failure)","type":"server_error","code":"overloaded"}}'
      )
    ).toEqual({
      message: 'overloaded',
      status: 503,
      code: 'overloaded',
    });
  });

  it('reads a top-level message field', () => {
    expect(summarizeWorkflowRunError('Provider error: API error 401: {"message":"invalid api key"}')).toEqual({
      message: 'invalid api key',
      status: 401,
      code: 'invalid_api_key',
    });
  });

  it('keeps plain errors and strips internal prefixes', () => {
    expect(summarizeWorkflowRunError('Tool timed out after 30s')).toEqual({ message: 'Tool timed out after 30s' });
    expect(summarizeWorkflowRunError('Aionrs agent error: conversation closed')).toEqual({
      message: 'conversation closed',
    });
  });

  it('falls back to the raw text when the JSON has no message', () => {
    const raw = 'API error 500: {"code":17}';
    expect(summarizeWorkflowRunError(raw)).toEqual({ message: raw, status: 500 });
    expect(summarizeWorkflowRunError(undefined)).toEqual({ message: '' });
  });
});
