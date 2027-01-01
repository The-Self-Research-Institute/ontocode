import { expect, it, vi } from 'vitest';
import { localStorage as app } from '../utils/appStorage';
import { pluginLoader } from '../services/pluginLoader';
import { GraphDataFetchService } from '../../../plugins/graph-view-plugin/src/services/GraphDataFetchService';

vi.mock('../config/deploymentConfig', () => ({ getApiBaseUrl: () => 'https://api.example.test', getGatewayUrl: () => 'https://api.example.test' }));

it('uses the live session for all graph data requests after rotation and logout', async () => {
  const request = vi.fn(async (_url: string, _options: RequestInit) => new Response('{"success":true,"classes":[],"data":[]}', { headers: { 'Content-Type': 'application/json' } }));
  vi.stubGlobal('fetch', request);
  vi.stubGlobal('WebGL2RenderingContext', { FLOAT: 5126, UNSIGNED_BYTE: 5121, UNSIGNED_INT: 5125 });
  try {
    pluginLoader.ensureDefaultBuiltInPlugins();
    expect(await pluginLoader.loadPlugin('graph-view-plugin')).toBeTypeOf('function');
    const graph = new GraphDataFetchService('https://api.example.test', 'p1', 'old');
    for (const token of ['first', 'rotated', null]) {
      if (token) app.setItem('authToken', token);
      else app.removeItem('authToken');
      expect(window.localStorage.getItem('authToken')).toBeNull();
      request.mockClear();
      await graph.fetchGraphData();
      expect(request.mock.calls.length).toBeGreaterThanOrEqual(6);
      for (const [url, options] of request.mock.calls) {
        expect(new URL(url).origin).toBe('https://api.example.test');
        expect(new Headers(options.headers).get('Authorization')).toBe(token ? 'Bearer ' + token : null);
      }
    }
  } finally {
    app.removeItem('authToken');
    vi.unstubAllGlobals();
  }
});
