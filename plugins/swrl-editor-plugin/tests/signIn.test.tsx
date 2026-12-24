import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import client from '../src/apiClient';

const signedInAs = (token: string | null) => () => new Headers(token ? { Authorization: `Bearer ${token}` } : {});

describe('SWRL sign-in', () => {
  let sent: any;

  beforeEach(() => {
    sent = vi.fn(async () => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', sent);
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete (window as any).getAuthHeaders;
    delete (window as any).API_BASE_URL;
    delete (window as any).__ONTOCODE_CONFIG__;
    window.localStorage.clear();
  });

  const authorization = async () => {
    await (client as any).request('GET', '/api/swrl/rules');
    return sent.mock.lastCall[1].headers.Authorization;
  };

  it('uses the sign-in the app holds when browser storage has none, and follows a renewal', async () => {
    (window as any).getAuthHeaders = signedInAs('first');
    expect(await authorization()).toBe('Bearer first');
    (window as any).getAuthHeaders = signedInAs('renewed');
    expect(await authorization()).toBe('Bearer renewed');
    await (client as any).rawRequest('POST', '/api/swrl/import', new FormData());
    expect(sent.mock.lastCall[1].headers.Authorization).toBe('Bearer renewed');
  });

  it('sends nothing after signing out', async () => {
    (window as any).getAuthHeaders = signedInAs(null);
    expect(await authorization()).toBeUndefined();
  });

  it('still reads browser storage in an app without the helper', async () => {
    window.localStorage.setItem('authToken', 'stored');
    expect(await authorization()).toBe('Bearer stored');
  });

  it('asks the server the person chose, and the cloud only when none is set', async () => {
    (window as any).getAuthHeaders = signedInAs('mine');
    (window as any).__ONTOCODE_CONFIG__ = { CLOUD_GATEWAY_URL: 'https://cloud.example' };
    (window as any).API_BASE_URL = 'http://my-own-server:80';
    await authorization();
    expect(sent.mock.lastCall[0]).toBe('http://my-own-server:80/api/swrl/rules');
    await (client as any).rawRequest('POST', '/api/swrl/import', new FormData());
    expect(sent.mock.lastCall[0]).toBe('http://my-own-server:80/api/swrl/import');
    delete (window as any).API_BASE_URL;
    await authorization();
    expect(sent.mock.lastCall[0]).toBe('https://cloud.example/api/swrl/rules');
  });
});
