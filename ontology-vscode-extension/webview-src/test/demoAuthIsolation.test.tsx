import React, { act, useContext } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../config/demoPrefix', () => ({ isScopedDemo: () => true }));
vi.mock('../services/apiClient', () => ({
  default: {
    setUnauthorizedCallback: () => {},
    setMaintenanceCallback: () => {},
    get: () => Promise.resolve({}),
  },
}));

import { AuthContext, AuthProvider } from '../contexts/AuthContexts';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const token = (userId: string) => {
  const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${encode({ alg: 'none' })}.${encode({ sub: userId, userId, username: userId, exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;
};

let root: Root;
let context: React.ContextType<typeof AuthContext>;
const originalVscode = window.vscode;
const deleteDatabase = vi.fn();

function Probe() {
  context = useContext(AuthContext);
  return null;
}

beforeEach(() => {
  window.vscode = undefined;
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.localStorage.setItem('authToken', 'normal-token');
  window.localStorage.setItem('ontocode.demo.authToken', token('old'));
  window.localStorage.setItem('ontocode.demo.draft_p', 'old-draft');
  vi.stubGlobal('indexedDB', { deleteDatabase });
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  window.vscode = originalVscode;
  vi.unstubAllGlobals();
  deleteDatabase.mockClear();
});

it('does not clear a newer guest or the normal session when an old tab logs out', async () => {
  await act(async () => root.render(<AuthProvider><Probe /></AuthProvider>));
  const newer = token('new');
  window.localStorage.setItem('ontocode.demo.authToken', newer);
  window.localStorage.setItem('ontocode.demo.draft_p', 'new-draft');
  act(() => context?.logout());
  expect(window.localStorage.getItem('authToken')).toBe('normal-token');
  expect(window.localStorage.getItem('ontocode.demo.authToken')).toBe(newer);
  expect(window.localStorage.getItem('ontocode.demo.draft_p')).toBe('new-draft');
  expect(deleteDatabase).not.toHaveBeenCalled();
});

it('clears only its own demo state when the active guest logs out', async () => {
  await act(async () => root.render(<AuthProvider><Probe /></AuthProvider>));
  act(() => context?.logout());
  expect(window.localStorage.getItem('authToken')).toBe('normal-token');
  expect(window.localStorage.getItem('ontocode.demo.authToken')).toBeNull();
  expect(window.localStorage.getItem('ontocode.demo.draft_p')).toBeNull();
  expect(deleteDatabase).not.toHaveBeenCalled();
});
