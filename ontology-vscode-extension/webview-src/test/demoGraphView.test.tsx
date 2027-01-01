import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { scopedStorage } from '../utils/appStorage';
import { configureGraphHost } from '../../../plugins/graph-view-plugin/src/utils/hostStorage';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

it('renders the trusted Graph view and loads demo data with the guest token', async () => {
  window.localStorage.setItem('authToken', 'normal');
  window.localStorage.setItem('ontocode.demo.authToken', 'guest');
  const baseUrl = `${window.location.origin}/try/editor`;
  configureGraphHost({
    baseUrl,
    local: scopedStorage(window.localStorage, 'ontocode.demo.'),
    session: scopedStorage(window.sessionStorage, 'ontocode.demo.'),
  });
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('WebGL2RenderingContext', { FLOAT: 5126, UNSIGNED_BYTE: 5121, UNSIGNED_INT: 5125 });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const fetchMock = vi.fn(async () => ({
    ok: true, status: 200, json: async () => ({ data: [] }), text: async () => '[]',
  }));
  vi.stubGlobal('fetch', fetchMock);
  const { AdvancedGraphView } = await import('../../../plugins/graph-view-plugin/src/AdvancedGraphView');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => {
      root.render(<AdvancedGraphView projectId="demo" context={{ draftMode: true }} />);
    });
    await vi.waitFor(() => expect(container.querySelector('[data-testid="graph-view"]')?.getAttribute('data-graph-loading')).toBe('false'));
    expect(container.querySelector('[data-testid="graph-view"] svg')).not.toBeNull();
    expect(fetchMock).toHaveBeenCalled();
    const calls = fetchMock.mock.calls as unknown as Array<[string, RequestInit]>;
    expect(calls.every(([url]) => url.startsWith(`${baseUrl}/api/`))).toBe(true);
    expect(calls.some(([, options]) => (options.headers as Record<string, string>)?.Authorization === 'Bearer guest')).toBe(true);
    expect(window.localStorage.getItem('authToken')).toBe('normal');
  } finally {
    act(() => root.unmount());
    container.remove();
  }
});
