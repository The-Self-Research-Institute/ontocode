import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const memoryStorage = (values: Record<string, string> = {}) => {
  const map = new Map(Object.entries(values));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, value); },
    removeItem: (key: string) => { map.delete(key); },
  };
};

const signedInAs = (token: string | null) => () => new Headers(token ? { Authorization: `Bearer ${token}` } : {});

describe('graph sign-in', () => {
  let page: any;

  beforeEach(() => {
    vi.resetModules();
    page = { localStorage: memoryStorage({ 'graph-color': 'blue' }), sessionStorage: memoryStorage() };
    vi.stubGlobal('window', page);
  });

  afterEach(() => vi.unstubAllGlobals());

  it('uses the sign-in the app holds when browser storage has none, and follows a renewal', async () => {
    const { localStorage } = await import('./hostStorage');
    const { authHeaders } = await import('./authHeaders');
    page.getAuthHeaders = signedInAs('first');
    expect(authHeaders(localStorage.getItem('authToken')).Authorization).toBe('Bearer first');
    page.getAuthHeaders = signedInAs('renewed');
    expect(authHeaders(localStorage.getItem('authToken')).Authorization).toBe('Bearer renewed');
    expect(localStorage.getItem('graph-color')).toBe('blue');
  });

  it('sends the renewed sign-in for a caller that still holds the first one', async () => {
    const { localStorage } = await import('./hostStorage');
    const { authHeaders } = await import('./authHeaders');
    page.getAuthHeaders = signedInAs('first');
    const kept = localStorage.getItem('authToken');
    page.getAuthHeaders = signedInAs('renewed');
    expect(authHeaders(kept).Authorization).toBe('Bearer renewed');
  });

  it('sends nothing after signing out', async () => {
    const { localStorage } = await import('./hostStorage');
    const { authHeaders } = await import('./authHeaders');
    page.getAuthHeaders = signedInAs(null);
    expect(authHeaders(localStorage.getItem('authToken')).Authorization).toBeUndefined();
  });

  it('still reads browser storage in an app without the helper', async () => {
    const { localStorage } = await import('./hostStorage');
    page.localStorage.setItem('authToken', 'stored');
    expect(localStorage.getItem('authToken')).toBe('stored');
  });

  it('keeps using the storage the website hands over', async () => {
    const { configureGraphHost, localStorage } = await import('./hostStorage');
    configureGraphHost({ baseUrl: '', local: memoryStorage({ authToken: 'handed' }) as any, session: memoryStorage() as any });
    page.getAuthHeaders = signedInAs('other');
    expect(localStorage.getItem('authToken')).toBe('handed');
  });
});
