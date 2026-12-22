import { afterEach, expect, it, vi } from 'vitest';
import axios from 'axios';
import { protectSession, sessionHeaders } from '../utils/clientSession';

afterEach(() => { vi.restoreAllMocks(); });

function config(url: string, desktop = false) {
  const c = { method: 'post', url, baseURL: 'https://api.example.org', headers: {} as Record<string, string> };
  sessionHeaders(c, desktop);
  return c;
}

it('shares only in-flight browser tokens and protects all session writes', async () => {
  const get = vi.spyOn(axios, 'get').mockResolvedValue({ data: { token: 'masked' } });
  const requests = ['login', 'signup', 'verify-email', 'verify', 'refresh', 'logout'].map(path => config('/api/auth/' + path));
  await Promise.all(requests.map(c => protectSession(c, false)));
  expect(get).toHaveBeenCalledOnce();
  expect(get).toHaveBeenCalledWith('/api/auth/csrf', expect.objectContaining({ withCredentials: true, baseURL: requests[0].baseURL }));
  for (const c of requests) expect(c.headers['X-Ontocode-CSRF']).toBe('masked');
  await protectSession(requests[0], false);
  expect(get).toHaveBeenCalledTimes(2);
});

it('does not send a session write if token retrieval fails and allows a retry', async () => {
  vi.spyOn(axios, 'get').mockResolvedValueOnce({ data: {} }).mockResolvedValueOnce({ data: { token: 'new' } });
  const c = config('/api/auth/login');
  await expect(protectSession(c, false)).rejects.toThrow();
  await protectSession(c, false);
  expect(c.headers['X-Ontocode-CSRF']).toBe('new');
});

it('never sends web credentials to Desktop or unrelated routes', async () => {
  const get = vi.spyOn(axios, 'get');
  await protectSession(config('/api/auth/refresh', true), true);
  await protectSession(config('/api/ontology/123'), false);
  expect(get).not.toHaveBeenCalled();
});
