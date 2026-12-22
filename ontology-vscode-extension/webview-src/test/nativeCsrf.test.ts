import { it, expect } from 'vitest';
import { sessionHeaders, saveSession } from '../../src/nativeCredentials';

it('uses native headers and stores only the relevant gateway credentials for verification and refresh', async () => {
  const values = new Map<string, string>();
  const secrets = {
    get: async (key: string) => values.get(key),
    store: async (key: string, value: string) => { values.set(key, value); },
    delete: async (key: string) => { values.delete(key); },
  };
  const base = 'https://api.example.invalid';
  const verify = '/api/auth/verify-email';
  expect(await sessionHeaders(secrets, base, verify)).toEqual({ 'X-Session-Client': 'vscode' });
  await saveSession(secrets, base, verify, {
    data: { jwt: 'test-access', profile: { userId: 'example' } }, headers: { 'x-session-refresh': 'test-refresh' },
  });
  expect(await sessionHeaders(secrets, base, '/api/auth/refresh')).toEqual({
    'X-Session-Client': 'vscode', 'X-Session-Refresh': 'test-refresh',
  });
  expect(await sessionHeaders(secrets, 'https://other.example.invalid', '/api/auth/refresh'))
    .toEqual({ 'X-Session-Client': 'vscode' });
  expect(await sessionHeaders(secrets, base, '/api/ontology/example')).toEqual({});
});
