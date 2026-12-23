import { it, expect } from 'vitest';
import { localStorage as app } from '../utils/appStorage';
import { remember, profileFor, renew, forget, sessionHeaders } from '../utils/clientSession';

it('keeps access in memory and ignores legacy storage', () => {
  window.localStorage.setItem('authToken', 'old');
  expect(app.getItem('authToken')).toBeNull();
  app.setItem('authToken', 'current');
  expect(app.getItem('authToken')).toBe('current');
  expect(window.localStorage.getItem('authToken')).toBe('old');
  app.removeItem('authToken');
  expect(app.getItem('authToken')).toBeNull();
  expect(window.localStorage.getItem('authToken')).toBeNull();
});

it('ties profile data to the exact token and clears on logout', () => {
  remember({ jwt: 'a', profile: { userId: 'one' } });
  expect(profileFor('b')).toBeUndefined();
  expect(profileFor('a').userId).toBe('one');
  forget();
  expect(profileFor('a')).toBeUndefined();
});

it('shares concurrent refreshes', async () => {
  let calls = 0;
  const post = async () => ++calls;
  expect(await Promise.all([renew(post), renew(post)])).toEqual([1, 1]);
  expect(await renew(post)).toBe(2);
});

it('sends the refresh cookie on login, refresh and logout so an API on another host can keep the session', () => {
  for (const url of ['/api/auth/login', '/api/auth/refresh', '/api/auth/logout', '/api/auth/verify', '/api/auth/signup']) {
    const config: any = { url, headers: {} };
    sessionHeaders(config, false);
    expect(config.withCredentials, url).toBe(true);
    expect(config.headers['X-Session-Client']).toBe('web');
  }
});

it('leaves other calls and the desktop app without credentials', () => {
  const other: any = { url: '/api/ontology/projects', headers: {} };
  sessionHeaders(other, false);
  expect(other.withCredentials).toBeUndefined();
  const desktop: any = { url: '/api/auth/refresh', headers: {} };
  sessionHeaders(desktop, true);
  expect(desktop.withCredentials).toBeUndefined();
  expect(desktop.headers['X-Session-Client']).toBeUndefined();
});

it('does not hand one user the refresh that another user started', async () => {
  const token = (sub: string) => `h.${btoa(JSON.stringify({ sid: 's', sub })).replace(/=+$/, '')}.s`;
  let calls = 0;
  const post = async () => ++calls;
  app.setItem('authToken', token('alice'));
  const first = renew(post);
  app.setItem('authToken', token('bob'));
  const second = renew(post);
  expect(await first).toBe(1);
  expect(await second).toBe(2);
  app.removeItem('authToken');
});

it('starts a new refresh after a logout even if one is still in flight', async () => {
  let calls = 0;
  const post = async () => ++calls;
  const first = renew(post);
  forget();
  const second = renew(post);
  expect(await first).toBe(1);
  expect(await second).toBe(2);
});

it('keeps the session id the server sent with the token, never one read out of the token', () => {
  window.sessionStorage.removeItem('ontocode.session');
  const token = `h.${btoa(JSON.stringify({ sid: 's', sub: 'from-token' })).replace(/=+$/, '')}.s`;
  app.setItem('authToken', token);
  expect(window.sessionStorage.getItem('ontocode.session')).toBeNull();
  remember({ jwt: token, profile: { userId: 'one', sessionSubject: 'from-server' } });
  app.setItem('authToken', token);
  expect(window.sessionStorage.getItem('ontocode.session')).toBe('from-server');
  remember({ jwt: 'next', profile: { userId: 'one' } });
  app.setItem('authToken', 'next');
  expect(window.sessionStorage.getItem('ontocode.session')).toBe('from-server');
  app.removeItem('authToken');
  expect(window.sessionStorage.getItem('ontocode.session')).toBeNull();
  forget();
});
