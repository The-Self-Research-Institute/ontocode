import { describe, it, expect, vi, afterEach } from 'vitest';
import { buildShareLink, loadSharedView, saveSharedView, SHARE_CODE_PARAM, SHARE_PROJECT_PARAM } from './ShareLinkService';

const jsonResponse = (status: number, body: unknown) =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body }) as Response;

describe('ShareLinkService', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('builds a link with the project and code and drops the old query and hash', () => {
    const url = new URL(buildShareLink('https://app.example.com/dashboard?tab=1#x', 'proj--file', 'aB3xK9mPq2Rt'));
    expect(url.origin + url.pathname).toBe('https://app.example.com/dashboard');
    expect(url.hash).toBe('');
    expect(url.searchParams.get('tab')).toBeNull();
    expect(url.searchParams.get(SHARE_PROJECT_PARAM)).toBe('proj--file');
    expect(url.searchParams.get(SHARE_CODE_PARAM)).toBe('aB3xK9mPq2Rt');
  });

  it('posts the state and returns the share code', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { shareCode: 'CODE1' }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(saveSharedView('http://api', 'p--f', 'tok', { a: 1 })).resolves.toEqual({ shareCode: 'CODE1', link: null });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://api/api/ontology/p--f/graph-views');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ state: { a: 1 } });
  });

  it('returns the server link only when it is an http address', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(200, { shareCode: 'C', link: 'https://app.example.com/?graphProject=p--f&graphCode=C' })));
    await expect(saveSharedView('http://api', 'p--f', 'tok', { a: 1 })).resolves.toEqual({ shareCode: 'C', link: 'https://app.example.com/?graphProject=p--f&graphCode=C' });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(200, { shareCode: 'C', link: 'javascript:alert(1)' })));
    await expect(saveSharedView('http://api', 'p--f', 'tok', { a: 1 })).resolves.toEqual({ shareCode: 'C', link: null });
  });

  it('throws when saving fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(413, { error: 'too large' })));
    await expect(saveSharedView('http://api', 'p--f', 'tok', { a: 1 })).rejects.toThrow('413');
  });

  it('loads the state for a code and returns null when it is missing', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse(200, { state: { a: 1 } }))
      .mockResolvedValueOnce(jsonResponse(404, { error: 'not found' }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(loadSharedView('http://api', 'p--f', 'tok', 'CODE1')).resolves.toEqual({ a: 1 });
    expect(fetchMock.mock.calls[0][0]).toBe('http://api/api/ontology/p--f/graph-views/CODE1');
    await expect(loadSharedView('http://api', 'p--f', 'tok', 'NOPE')).resolves.toBeNull();
  });
});
