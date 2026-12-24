import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { localStorage as app } from '../utils/appStorage';
import { authenticatedFetch, getAuthHeaders } from '../utils/authenticatedFetch';
import { pluginLoader } from '../services/pluginLoader';
import { authFetch } from '../../../plugins/change-assistant-plugin/src/authFetch';
import { ReasonerPluginView } from '../../../plugins/reasoner-plugin/src/ReasonerPluginView';

const base = 'https://api.example.test';

for (const plugin of ['Change Assistant', 'Reasoner', 'Fuzzy Ontology']) {
  it(plugin + ' uses the current session and clears authorization after logout', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('API_BASE_URL', base);
    vi.stubGlobal('authenticatedFetch', authenticatedFetch);
    vi.stubGlobal('getAuthHeaders', getAuthHeaders);
    const requests = vi.fn(async (_url: string, _init: RequestInit) =>
      new Response('{"results":[],"content":[]}', { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', requests);
    const host = document.createElement('div');
    const root = createRoot(host);
    try {
      pluginLoader.ensureDefaultBuiltInPlugins();
      for (const token of ['first', 'rotated', null]) {
        if (token) app.setItem('authToken', token);
        else app.removeItem('authToken');
        requests.mockClear();
        if (plugin === 'Change Assistant') {
          await authFetch(base + '/api/ontology/p1/changes');
        } else if (plugin === 'Reasoner') {
          await act(async () => root.render(<ReasonerPluginView key={token} projectId="p1" apiBaseUrl={base} />));
          await act(async () => host.querySelector<HTMLButtonElement>('[title="Start reasoner"]')!.click());
        } else {
          const Fuzzy = (await pluginLoader.loadPlugin('fuzzy-ontology-plugin'))!;
          await act(async () => root.render(<Fuzzy key={token} projectId="p1" draftMode />));
        }
        expect(requests.mock.calls.length).toBeGreaterThan(0);
        for (const [url, init] of requests.mock.calls) {
          expect(new URL(url).origin).toBe(base);
          expect(new Headers(init.headers).get('authorization')).toBe(token ? 'Bearer ' + token : null);
        }
        expect(window.localStorage.getItem('authToken')).toBeNull();
      }
    } finally {
      await act(async () => root.unmount());
      app.removeItem('authToken');
      vi.unstubAllGlobals();
    }
  });
}
