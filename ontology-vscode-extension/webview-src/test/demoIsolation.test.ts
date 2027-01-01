import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('VITE_ONTOCODE_DEMO_PREFIX', '/try/editor');
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState(null, '', '/try/editor/');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  window.history.replaceState(null, '', '/');
});

describe('same-host demo', () => {
  it('scopes reads, writes, enumeration and cleanup without touching normal state', async () => {
    window.localStorage.setItem('authToken', 'normal');
    window.localStorage.setItem('ontocode.u.normal.draft_p', 'normal draft');
    window.localStorage.setItem('ontocode.demo.authToken', 'guest');
    window.localStorage.setItem('ontocode.demo.ontocode.u.guest.draft_p', 'guest draft');
    window.sessionStorage.setItem('ontocode_route_history', 'normal history');
    window.sessionStorage.setItem('ontocode.demo.ontocode_route_history', 'guest history');

    const storage = await import('../utils/appStorage');
    expect(storage.localStorage.getItem('authToken')).toBe('guest');
    expect(storage.storageKeys(storage.localStorage)).toEqual(expect.arrayContaining([
      'authToken', 'ontocode.u.guest.draft_p',
    ]));
    const { clearSessionCache } = await import('../utils/sessionCleanup');
    clearSessionCache();

    expect(window.localStorage.getItem('authToken')).toBe('normal');
    expect(window.localStorage.getItem('ontocode.u.normal.draft_p')).toBe('normal draft');
    expect(window.localStorage.getItem('ontocode.demo.authToken')).toBeNull();
    expect(window.localStorage.getItem('ontocode.demo.ontocode.u.guest.draft_p')).toBeNull();
    expect(window.sessionStorage.getItem('ontocode_route_history')).toBe('normal history');
    expect(window.sessionStorage.getItem('ontocode.demo.ontocode_route_history')).toBeNull();

    storage.localStorage.setItem('x', 'demo');
    storage.localStorage.clear();
    expect(window.localStorage.getItem('authToken')).toBe('normal');
    expect(window.localStorage.getItem('ontocode.demo.x')).toBeNull();
  });

  it('isolates the guest and keeps normal access only in memory', async () => {
    vi.stubEnv('VITE_ONTOCODE_DEMO_PREFIX', '');
    const storage = await import('../utils/appStorage');
    storage.localStorage.setItem('authToken', 'normal');
    window.localStorage.setItem('ontocode.demo.authToken', 'guest');
    const { clearSessionCache } = await import('../utils/sessionCleanup');
    clearSessionCache();
    expect(window.localStorage.getItem('authToken')).toBeNull();
    expect(window.localStorage.getItem('ontocode.demo.authToken')).toBe('guest');
    storage.localStorage.setItem('authToken', 'normal');
    expect(storage.localStorage.getItem('authToken')).toBe('normal');
    expect(window.localStorage.getItem('authToken')).toBeNull();
  });

  it('keeps the existing dedicated-origin demo gateway without a prefix', async () => {
    vi.stubEnv('VITE_ONTOCODE_DEMO_PREFIX', '');
    vi.doUnmock('../config/deploymentConfig');
    const configObject = (window as any).__ONTOCODE_CONFIG__;
    configObject.DEMO_SAME_ORIGIN = 'true';
    const config = await import('../config/deploymentConfig');
    expect(config.getGatewayUrl()).toBe(window.location.origin);
    expect(config.isDemoBuild()).toBe(true);
    delete configObject.DEMO_SAME_ORIGIN;
    vi.doMock('../config/deploymentConfig', () => ({
      getGatewayUrl: () => 'http://localhost:8080',
      getStoredDeploymentType: () => 'cloud',
    }));
  });

  it('does not let an old guest clean up a newer guest session', async () => {
    const { ownsStoredSession } = await import('../utils/demoSession');
    window.localStorage.setItem('ontocode.demo.authToken', 'new-guest');
    expect(ownsStoredSession('old-guest')).toBe(false);
    expect(ownsStoredSession('new-guest')).toBe(true);
  });

  it('does not persist citation data into the normal IndexedDB', async () => {
    const cache = await import('../services/citationLibraryCache');
    const db = { open: vi.fn() };
    vi.stubGlobal('indexedDB', db);
    expect(await cache.loadCitationLibraryCache()).toBeNull();
    await cache.saveCitationLibraryCache({ items: ['private'], totalResults: 1, updatedAt: 1 });
    expect(db.open).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('generates and parses prefixed history routes without accepting a sibling path', async () => {
    const routes = await import('../config/routes');
    const url = routes.generateUrlPath({ view: 'dashboard', projectName: 'a b', fileName: 'c.owl' });
    expect(url).toBe(`${window.location.origin}/try/editor/projects/a%20b/files/c.owl`);
    window.history.replaceState(null, '', url);
    expect(routes.parseUrlPath()).toEqual({ view: 'dashboard', projectName: 'a b', fileName: 'c.owl' });
    window.history.replaceState(null, '', '/try/editor-other/projects/x');
    expect(routes.parseUrlPath()).toBeNull();
  });

  it('keeps API and websocket bases on the prefixed isolated gateway', async () => {
    vi.doUnmock('../config/deploymentConfig');
    const config = await import('../config/deploymentConfig');
    expect(config.getGatewayUrl()).toBe(`${window.location.origin}/try/editor`);
    expect(config.getRemoteApiBaseUrl()).toBe(`${window.location.origin}/try/editor`);
    vi.doMock('../config/deploymentConfig', () => ({
      getGatewayUrl: () => 'http://localhost:8080',
      getStoredDeploymentType: () => 'cloud',
    }));
  });

  it('does not execute dynamically installed plugins and offers bundled SPARQL, SWRL and Graph', async () => {
    vi.doMock('../config/deploymentConfig', () => ({
      getApiBaseUrl: () => `${window.location.origin}/try/editor`,
    }));
    vi.doMock('../services/apiClient', () => ({ default: {} }));
    vi.doMock('../services/demoBuiltinPlugins', () => import('../services/scopedDemoBuiltinPlugins'));
    vi.stubGlobal('WebGL2RenderingContext', { FLOAT: 5126, UNSIGNED_BYTE: 5121, UNSIGNED_INT: 5125 });
    const { pluginLoader } = await import('../services/pluginLoader');
    pluginLoader.loadFromStorage();
    pluginLoader.ensureDefaultBuiltInPlugins();
    expect(pluginLoader.getInstalledPlugins().map(p => p.id)).toEqual(['sparql-query-plugin', 'swrl-editor-plugin', 'graph-view-plugin']);
    await expect(pluginLoader.installPlugin('third-party')).rejects.toThrow('unavailable');
    expect(await pluginLoader.loadPlugin('untrusted-plugin')).toBeNull();
    expect(await pluginLoader.loadPlugin('sparql-query-plugin')).toBeTypeOf('function');
    expect(await pluginLoader.loadPlugin('swrl-editor-plugin')).toBeTypeOf('function');
    expect(await pluginLoader.loadPlugin('graph-view-plugin')).toBeTypeOf('function');
    expect(document.querySelector('script[src*="/api/plugins/"]')).toBeNull();
    window.localStorage.setItem('authToken', 'normal');
    window.localStorage.setItem('ontocode.demo.authToken', 'guest');
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { default: swrlApi } = await import('../../../plugins/swrl-editor-plugin/src/apiClient');
    await swrlApi.get('/api/swrl/project/rules');
    expect(fetchMock).toHaveBeenCalledWith(
      `${window.location.origin}/try/editor/api/swrl/project/rules`,
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer guest' }) }),
    );
    const { runSparqlHighlight } = await import('../../../plugins/graph-view-plugin/src/renderers/sparqlAsk');
    await runSparqlHighlight({ hasNode: () => false } as any, 'SELECT * WHERE {?s ?p ?o}', 'project', true);
    expect(fetchMock).toHaveBeenCalledWith(
      `${window.location.origin}/try/editor/api/sparql/query/project?draft=true`,
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer guest' }) }),
    );
    const graphFetch = vi.fn(async () => ({
      ok: true, status: 200, json: async () => ({ success: true, classes: [], data: [] }), text: async () => '[]',
    }));
    vi.stubGlobal('fetch', graphFetch);
    const { createGraphDataFetchService } = await import('../../../plugins/graph-view-plugin/src/services/GraphDataFetchService');
    await createGraphDataFetchService(`${window.location.origin}/try/editor`, 'project', 'guest', true).fetchGraphData();
    expect(graphFetch.mock.calls.length).toBeGreaterThan(0);
    for (const [url, options] of graphFetch.mock.calls as unknown as Array<[string, RequestInit]>) {
      expect(url).toMatch(new RegExp(`^${window.location.origin}/try/editor/api/`));
      expect(url).toContain('draft=true');
      expect(options.headers).toEqual(expect.objectContaining({ Authorization: 'Bearer guest' }));
    }
    const { safeSetItem } = await import('../../../plugins/graph-view-plugin/src/viewMemory');
    safeSetItem('graph-setting', 'guest-setting');
    expect(window.localStorage.getItem('graph-setting')).toBeNull();
    expect(window.localStorage.getItem('ontocode.demo.graph-setting')).toBe('guest-setting');
    const { clearGraphSessionCache } = await import('../../../plugins/graph-view-plugin/src/services/mutationRefresh');
    window.sessionStorage.setItem('ontocode:graphView:p', 'normal');
    window.sessionStorage.setItem('ontocode.demo.ontocode:graphView:p', 'guest');
    clearGraphSessionCache();
    expect(window.sessionStorage.getItem('ontocode:graphView:p')).toBe('normal');
    expect(window.sessionStorage.getItem('ontocode.demo.ontocode:graphView:p')).toBeNull();
    vi.unstubAllGlobals();
    vi.doUnmock('../services/apiClient');
    vi.doUnmock('../services/demoBuiltinPlugins');
  });
});
