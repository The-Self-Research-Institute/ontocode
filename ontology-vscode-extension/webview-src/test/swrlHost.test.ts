vi.mock('../config/deploymentConfig', () => ({ getApiBaseUrl: () => 'https://api.example.test', getGatewayUrl: () => 'https://api.example.test' }));
import { expect, it, vi } from 'vitest';
import { localStorage as app } from '../utils/appStorage';
import { pluginLoader } from '../services/pluginLoader';
import api from '../../../plugins/swrl-editor-plugin/src/apiClient';

it('uses the current in-memory session for the SWRL rules endpoint', async () => {
  const fetchMock = vi.fn(async (_url: string, _options: RequestInit) => new Response('{"rules":[]}', { headers: { 'Content-Type': 'application/json' } }));
  vi.stubGlobal('fetch', fetchMock);
  try {
    pluginLoader.ensureDefaultBuiltInPlugins();
    expect(await pluginLoader.loadPlugin('swrl-editor-plugin')).toBeTypeOf('function');
    for (const token of ['first', 'rotated', null]) {
      if (token) app.setItem('authToken', token);
      else app.removeItem('authToken');
      expect(window.localStorage.getItem('authToken')).toBeNull();
      await api.get('/api/ontology/p1/rules');
      const [url, options] = fetchMock.mock.calls.at(-1)!;
      expect(url).toBe('https://api.example.test/api/ontology/p1/rules');
      expect(new Headers(options.headers).get('Authorization')).toBe(token ? 'Bearer ' + token : null);
    }
  } finally {
    app.removeItem('authToken');
    vi.unstubAllGlobals();
  }
});
