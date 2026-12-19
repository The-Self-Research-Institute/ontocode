import { describe, expect, it } from 'vitest';
import { describeRequestError } from '../utils/importStatusText';

describe('describeRequestError', () => {
  it('shows the server message with the HTTP status', () => {
    expect(describeRequestError({ message: 'Project not found', status: 404 })).toBe('Project not found (HTTP 404)');
  });

  it('reads the status from an axios style response', () => {
    expect(describeRequestError({ message: 'Forbidden', response: { status: 403 } })).toBe('Forbidden (HTTP 403)');
  });

  it('falls back to the status alone, then to a plain sentence', () => {
    expect(describeRequestError({ status: 500 })).toBe('HTTP 500');
    expect(describeRequestError(undefined)).toBe('the server gave no details');
  });
});

describe('importLookupFailure', () => {
  it('names the failed start request when there was one', async () => {
    const { importLookupFailure } = await import('../utils/importStatusText');
    expect(importLookupFailure('Forbidden (HTTP 403)', { status: 404 })).toBe('Could not start the import: Forbidden (HTTP 403)');
  });

  it('describes the missing record when the start request did not fail', async () => {
    const { importLookupFailure } = await import('../utils/importStatusText');
    expect(importLookupFailure('', { message: 'Project not found', status: 404 })).toBe('No import record on the server: Project not found (HTTP 404)');
  });
});
