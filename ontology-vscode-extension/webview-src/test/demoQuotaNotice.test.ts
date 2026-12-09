import { afterEach, describe, expect, it, vi } from 'vitest';

const nativeSend = XMLHttpRequest.prototype.send;
const nativeOpen = XMLHttpRequest.prototype.open;
const nativeSetHeader = XMLHttpRequest.prototype.setRequestHeader;

afterEach(() => {
  XMLHttpRequest.prototype.send = nativeSend;
  XMLHttpRequest.prototype.open = nativeOpen;
  XMLHttpRequest.prototype.setRequestHeader = nativeSetHeader;
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.resetModules();
  window.history.replaceState(null, '', '/');
});

describe('demo edit-limit notice', () => {
  it('notifies the parent only for a marked sandbox API response', async () => {
    vi.stubEnv('VITE_ONTOCODE_DEMO_PREFIX', '/try/editor');
    vi.doUnmock('../config/deploymentConfig');
    window.history.replaceState(null, '', '/try/editor/');
    const response = (url: string, marker: string | null) => {
      const result = new Response('', { status: 429, headers: marker ? { 'X-OntoCode-Demo-Edit-Limit': marker } : {} });
      Object.defineProperty(result, 'url', { value: url });
      return result;
    };
    const fetch = vi.fn()
      .mockResolvedValueOnce(response(`${window.location.origin}/try/editor/api/ontology/mutations/p`, '1'))
      .mockResolvedValueOnce(response(`${window.location.origin}/try/editor/api/ontology/mutations/p`, null))
      .mockResolvedValueOnce(response(`${window.location.origin}/api/ontology/mutations/p`, '1'));
    vi.spyOn(window, 'fetch').mockImplementation(fetch);
    const post = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => {});
    const { installDemoQuotaNotice } = await import('../utils/demoQuotaNotice');
    installDemoQuotaNotice();
    installDemoQuotaNotice();

    await window.fetch('/try/editor/api/ontology/mutations/p');
    await window.fetch('/try/editor/api/ontology/mutations/p');
    await window.fetch('/api/ontology/mutations/p');
    expect(post).toHaveBeenCalledOnce();
    expect(post).toHaveBeenCalledWith({ type: 'demo:edit-limit' }, window.location.origin);
  });

  it('adds an operation id to sandbox writes and preserves a supplied retry id', async () => {
    vi.stubEnv('VITE_ONTOCODE_DEMO_PREFIX', '/try/editor');
    vi.doUnmock('../config/deploymentConfig');
    const fetch = vi.fn().mockResolvedValue(new Response('', { status: 200 }));
    vi.spyOn(window, 'fetch').mockImplementation(fetch);
    const { installDemoQuotaNotice } = await import('../utils/demoQuotaNotice');
    installDemoQuotaNotice();
    const retryId = 'c0ee81a7-e967-4f48-8996-92f491736bc9';
    await window.fetch('/try/editor/api/ontology/mutations/p', { method: 'POST' });
    await window.fetch('/try/editor/api/ontology/mutations/p', {
      method: 'POST', headers: { 'X-Demo-Operation-Id': retryId },
    });
    await window.fetch('/api/ontology/mutations/p', { method: 'POST' });
    expect(fetch.mock.calls[0][1].headers.get('X-Demo-Operation-Id')).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(fetch.mock.calls[1][1].headers.get('X-Demo-Operation-Id')).toBe(retryId);
    expect(fetch.mock.calls[2][1].headers).toBeUndefined();
  });

  it('does not install response interception in the normal app', async () => {
    vi.stubEnv('VITE_ONTOCODE_DEMO_PREFIX', '');
    vi.doUnmock('../config/deploymentConfig');
    const original = window.fetch;
    const { installDemoQuotaNotice } = await import('../utils/demoQuotaNotice');
    installDemoQuotaNotice();
    expect(window.fetch).toBe(original);
  });

  it('distinguishes shared capacity from a visitor edit limit', async () => {
    vi.stubEnv('VITE_ONTOCODE_DEMO_PREFIX', '/try/editor');
    vi.doUnmock('../config/deploymentConfig');
    const response = new Response('', { status: 429, headers: { 'X-OntoCode-Demo-Busy': '1' } });
    Object.defineProperty(response, 'url', { value: `${window.location.origin}/try/editor/api/ontology/mutations/p` });
    vi.spyOn(window, 'fetch').mockResolvedValue(response);
    const post = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => {});
    const { installDemoQuotaNotice } = await import('../utils/demoQuotaNotice');
    installDemoQuotaNotice();
    await window.fetch('/try/editor/api/ontology/mutations/p', { method: 'POST' });
    expect(post).toHaveBeenCalledWith({ type: 'demo:rate-limit' }, window.location.origin);
  });

  it('notifies the parent for a marked XMLHttpRequest response', async () => {
    vi.stubEnv('VITE_ONTOCODE_DEMO_PREFIX', '/try/editor');
    vi.doUnmock('../config/deploymentConfig');
    const post = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => {});
    vi.spyOn(XMLHttpRequest.prototype, 'open').mockImplementation(() => {});
    const setHeader = vi.spyOn(XMLHttpRequest.prototype, 'setRequestHeader').mockImplementation(() => {});
    vi.spyOn(XMLHttpRequest.prototype, 'send').mockImplementation(() => {});
    const { installDemoQuotaNotice } = await import('../utils/demoQuotaNotice');
    installDemoQuotaNotice();
    const request = new XMLHttpRequest();
    Object.defineProperty(request, 'status', { value: 429 });
    Object.defineProperty(request, 'responseURL', { value: `${window.location.origin}/try/editor/api/ontology/mutations/p` });
    vi.spyOn(request, 'getResponseHeader').mockReturnValue('1');
    request.open('POST', '/try/editor/api/ontology/mutations/p');
    request.send();
    expect(setHeader).toHaveBeenCalledWith('X-Demo-Operation-Id', expect.any(String));
    request.dispatchEvent(new Event('loadend'));
    expect(post).toHaveBeenCalledWith({ type: 'demo:edit-limit' }, window.location.origin);
  });
});
