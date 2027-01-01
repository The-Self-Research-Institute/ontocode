import React, { act, useContext } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import apiClient from '../services/apiClient';
import { localStorage as appStorage } from '../utils/appStorage';
import { AuthContext, AuthProvider } from '../contexts/AuthContexts';

let requestRefused: () => void;

vi.mock('../services/apiClient', () => ({
  default: {
    setUnauthorizedCallback: (refused: () => void) => { requestRefused = refused; },
    setMaintenanceCallback: () => {},
    get: () => Promise.resolve({}),
    post: vi.fn(async () => ({})),
    put: vi.fn(),
  },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function makeToken(): string {
  const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${encode({ alg: 'none' })}.${encode({ sub: 'u1', userId: 'u1', username: 'ann', exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;
}

let container: HTMLDivElement;
let root: Root;
let currentUser: unknown;
let auth: React.ContextType<typeof AuthContext>;

function Probe() {
  const ctx = useContext(AuthContext);
  auth = ctx;
  currentUser = ctx?.user;
  return null;
}

const originalVscode = (window as any).vscode;

beforeEach(() => {
  (window as any).vscode = undefined;
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  localStorage.clear();
  currentUser = undefined;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  (window as any).vscode = originalVscode;
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

describe('AuthProvider message handling', () => {
  it('does not log in from a token delivered by a message event in the browser build', async () => {
    await act(async () => root.render(<AuthProvider><Probe /></AuthProvider>));
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent('message', {
          data: { type: 'storedAuthToken', token: makeToken() },
          source: window,
          origin: window.location.origin,
        }),
      );
    });
    expect(currentUser).toBeNull();
    expect(localStorage.getItem('authToken')).toBeNull();
  });

  it('does not log in from a token sent by another window', async () => {
    await act(async () => root.render(<AuthProvider><Probe /></AuthProvider>));
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent('message', {
          data: { type: 'storedAuthToken', token: makeToken() },
          origin: 'https://evil.example',
        }),
      );
    });
    expect(currentUser).toBeNull();
  });
});

describe('session handoff', () => {
  beforeEach(async () => {
    appStorage.removeItem('authToken');
    appStorage.setItem('deploymentType', 'cloud');
    await act(async () => root.render(<AuthProvider><Probe /></AuthProvider>));
    vi.mocked(apiClient.post).mockResolvedValueOnce({ jwt: makeToken() });
  });

  afterEach(() => {
    appStorage.removeItem('authToken');
    appStorage.removeItem('deploymentType');
  });

  it.each(['login', 'signup'])('waits for the final session on %s', async (method) => {
    let finish!: (value: any) => void;
    vi.mocked(apiClient.put).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    let pending!: Promise<unknown>;
    await act(async () => {
      pending = method === 'login' ? auth!.login('ann', 'test') : auth!.signup('ann', 'ann@example.test', 'test');
    });
    expect(currentUser).toBeNull();
    const token = makeToken() + 'new';
    await act(async () => { finish({ jwt: token, roles: ['ROLE_USER'] }); await pending; });
    expect(currentUser).toMatchObject({ token, roles: ['ROLE_USER'] });
    expect(appStorage.getItem('authToken')).toBe(token);
  });

  it('does not restore a session after logout', async () => {
    vi.mocked(apiClient.put).mockImplementationOnce(async () => {
      auth!.logout();
      return { jwt: makeToken() + 'late' };
    });
    await act(async () => auth!.login('ann', 'test'));
    expect(currentUser).toBeNull();
    expect(appStorage.getItem('authToken')).toBeNull();
  });

  it.each(['login', 'signup'])('keeps the first session when the role update fails on %s', async (method) => {
    vi.mocked(apiClient.put).mockRejectedValueOnce(new Error('failed'));
    await act(async () => {
      await (method === 'login' ? auth!.login('ann', 'test') : auth!.signup('ann', 'ann@example.test', 'test'));
    });
    expect(currentUser).toMatchObject({ username: 'ann' });
    expect(appStorage.getItem('authToken')).toBe((currentUser as { token: string }).token);
  });
});

describe('a refused request', () => {
  const postMessage = vi.fn();

  beforeEach(() => {
    postMessage.mockClear();
    (window as any).vscode = { postMessage };
  });

  it('is no expired session for somebody who never signed in', async () => {
    await act(async () => root.render(<AuthProvider><Probe /></AuthProvider>));
    await act(async () => requestRefused());
    expect(auth?.sessionExpiredMessage).toBeNull();
    expect(postMessage).not.toHaveBeenCalledWith({ type: 'logout' });
  });

  it('ends a session that has run out', async () => {
    await act(async () => root.render(<AuthProvider><Probe /></AuthProvider>));
    appStorage.setItem('authToken', 'not-a-valid-token');
    await act(async () => requestRefused());
    expect(auth?.sessionExpiredMessage).toMatch(/Session expired/);
    expect(postMessage).toHaveBeenCalledWith({ type: 'logout' });
  });
});
