import { it, expect } from 'vitest';
import { localStorage as app } from '../utils/appStorage';
import { remember, profileFor, renew, forget } from '../utils/clientSession';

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
