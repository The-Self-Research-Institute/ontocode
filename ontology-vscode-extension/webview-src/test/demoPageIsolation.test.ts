import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { JSDOM } from 'jsdom';
import { describe, expect, it, vi } from 'vitest';

const pageDirectory = resolve(process.cwd(), '..', '..', 'examples', 'ontology-demo-sandbox', 'page');
const page = readFileSync(resolve(pageDirectory, 'index.html'), 'utf8');
const script = readFileSync(resolve(pageDirectory, 'docs.js'), 'utf8');

describe('same-host demo page', () => {
  it('offers the normal app when guest start is rate limited', async () => {
    const dom = new JSDOM(page, { url: 'https://example.test/try/', runScripts: 'outside-only' });
    const { window } = dom;
    Object.defineProperty(window, 'ResizeObserver', { value: class { observe() {} } });
    Object.defineProperty(window, 'matchMedia', { value: () => ({ matches: false }) });
    Object.defineProperty(window, 'fetch', { value: vi.fn(async (url: string) => url === '/try/config'
      ? { ok: true, json: async () => ({ editorPrefix: '/try/editor', storagePrefix: 'ontocode.demo.' }) }
      : { ok: false, status: 429, json: async () => { throw Error('not JSON'); } }) });
    const dialog = window.document.querySelector<HTMLDialogElement>('#rate-limit-dialog')!;
    const showModal = vi.fn(() => dialog.setAttribute('open', ''));
    Object.defineProperty(dialog, 'showModal', { value: showModal });
    window.localStorage.setItem('authToken', 'signed-in-token');
    window.eval(script);

    window.document.querySelector<HTMLButtonElement>('.cell[data-tab] button')!.click();
    await vi.waitFor(() => expect(window.document.querySelector('#status')?.textContent)
      .toContain('Too many requests'));
    expect(showModal).toHaveBeenCalledOnce();
    expect(window.document.querySelector<HTMLElement>('#rate-limit-account')?.hidden).toBe(false);
    expect([...dialog.querySelectorAll<HTMLAnchorElement>('a')].map(a => a.pathname))
      .toEqual(['/signup', '/login']);
    expect(window.localStorage.getItem('authToken')).toBe('signed-in-token');
    expect(window.document.querySelector('iframe')).toBeNull();
    dom.window.close();
  });

  it('does not link a dedicated demo host back to its own blocked login routes', async () => {
    const dom = new JSDOM(page, { url: 'https://example.test/try/', runScripts: 'outside-only' });
    const { window } = dom;
    Object.defineProperty(window, 'ResizeObserver', { value: class { observe() {} } });
    Object.defineProperty(window, 'matchMedia', { value: () => ({ matches: false }) });
    Object.defineProperty(window, 'fetch', { value: vi.fn(async (url: string) => url === '/try/config'
      ? { ok: true, json: async () => ({ editorPrefix: '', storagePrefix: '' }) }
      : { ok: false, status: 429 }) });
    const dialog = window.document.querySelector<HTMLDialogElement>('#rate-limit-dialog')!;
    const showModal = vi.fn(() => dialog.setAttribute('open', ''));
    Object.defineProperty(dialog, 'showModal', { value: showModal });
    window.eval(script);

    window.document.querySelector<HTMLButtonElement>('.cell[data-tab] button')!.click();
    await vi.waitFor(() => expect(window.document.querySelector('#status')?.textContent)
      .toContain('Too many requests'));
    expect(showModal).toHaveBeenCalledOnce();
    expect(window.document.querySelector<HTMLElement>('#rate-limit-account')?.hidden).toBe(true);
    dom.window.close();
  });

  it('only opens the edit-limit dialog for a message from the active editor', async () => {
    const dom = new JSDOM(page, { url: 'https://example.test/try/', runScripts: 'outside-only' });
    const { window } = dom;
    Object.defineProperty(window, 'ResizeObserver', { value: class { observe() {} } });
    Object.defineProperty(window, 'matchMedia', { value: () => ({ matches: false }) });
    Object.defineProperty(window, 'fetch', { value: vi.fn(async (url: string) => ({
      ok: true,
      json: async () => url === '/try/config'
        ? { editorPrefix: '/try/editor', storagePrefix: 'ontocode.demo.' }
        : { token: 'guest-token', path: '/try/editor/projects/p/files/f', remainingMs: 1000 },
    })) });
    const dialog = window.document.querySelector<HTMLDialogElement>('#rate-limit-dialog')!;
    const showModal = vi.fn(() => dialog.setAttribute('open', ''));
    Object.defineProperty(dialog, 'showModal', { value: showModal });
    window.eval(script);
    window.document.querySelector<HTMLButtonElement>('.cell[data-tab] button')!.click();
    await vi.waitFor(() => expect(window.document.querySelector('iframe')).not.toBeNull());
    const frame = window.document.querySelector('iframe')!;
    const message = (origin: string, source: Window | null) => window.dispatchEvent(new window.MessageEvent('message', {
      origin, source, data: { type: 'demo:edit-limit' },
    }));

    message('https://other.test', frame.contentWindow);
    message(window.location.origin, window);
    expect(showModal).not.toHaveBeenCalled();
    message(window.location.origin, frame.contentWindow);
    expect(showModal).toHaveBeenCalledOnce();
    expect(dialog.textContent).toContain('30 Playground editing requests');
    expect(window.document.querySelector<HTMLElement>('#rate-limit-account')?.hidden).toBe(false);
    dom.window.close();
  });

  it('keeps the signed-in token intact during guest start and expiry', async () => {
    const dom = new JSDOM(page, { url: 'https://example.test/try/', runScripts: 'outside-only' });
    const { window } = dom;
    let clock = 1000;
    let tick = () => {};
    vi.spyOn(window.Date, 'now').mockImplementation(() => clock);
    Object.defineProperty(window, 'ResizeObserver', { value: class { observe() {} } });
    Object.defineProperty(window, 'matchMedia', { value: () => ({ matches: false }) });
    Object.defineProperty(window, 'setInterval', { value: (callback: () => void) => { tick = callback; } });
    Object.defineProperty(window, 'fetch', { value: vi.fn(async (url: string) => ({
      ok: true,
      json: async () => url === '/try/config'
        ? { editorPrefix: '/try/editor', storagePrefix: 'ontocode.demo.' }
        : { token: 'guest-token', path: '/try/editor/projects/p/files/f', remainingMs: 1000 },
    })) });
    window.localStorage.setItem('authToken', 'signed-in-token');
    window.localStorage.setItem('skipWorkspaceMode', 'signed-in-setting');
    window.localStorage.setItem('ontocode.demo.lastWorkspaceId', 'expired-workspace');
    window.eval(script);

    window.document.querySelector<HTMLButtonElement>('.cell[data-tab] button')!.click();
    await vi.waitFor(() => expect(window.localStorage.getItem('ontocode.demo.authToken')).toBe('guest-token'));
    expect(window.localStorage.getItem('authToken')).toBe('signed-in-token');
    expect(window.localStorage.getItem('skipWorkspaceMode')).toBe('signed-in-setting');
    expect(window.localStorage.getItem('ontocode.demo.lastWorkspaceId')).toBeNull();
    expect(window.document.querySelector('iframe')?.getAttribute('src')).toBe('/try/editor/projects/p/files/f');

    window.localStorage.setItem('ontocode.demo.authToken', 'newer-guest-token');
    window.localStorage.setItem('ontocode.demo.ontocodeDemoGuestToken', 'newer-guest-token');
    clock = 2000;
    tick();
    expect(window.localStorage.getItem('authToken')).toBe('signed-in-token');
    expect(window.localStorage.getItem('ontocode.demo.authToken')).toBe('newer-guest-token');
    expect(window.localStorage.getItem('ontocode.demo.ontocodeDemoGuestToken')).toBe('newer-guest-token');
    dom.window.close();
  });

  it('allows reset after a guest token refresh and expires the refreshed token', async () => {
    const dom = new JSDOM(page, { url: 'https://example.test/try/', runScripts: 'outside-only' });
    const { window } = dom;
    let clock = 1000;
    let tick = () => {};
    let starts = 0;
    vi.spyOn(window.Date, 'now').mockImplementation(() => clock);
    Object.defineProperty(window, 'ResizeObserver', { value: class { observe() {} } });
    Object.defineProperty(window, 'matchMedia', { value: () => ({ matches: false }) });
    Object.defineProperty(window, 'setInterval', { value: (callback: () => void) => { tick = callback; } });
    Object.defineProperty(window, 'fetch', { value: vi.fn(async (url: string) => ({
      ok: true,
      json: async () => url === '/try/config'
        ? { editorPrefix: '/try/editor', storagePrefix: 'ontocode.demo.' }
        : { token: `guest-${++starts}`, path: '/try/editor/projects/p/files/f', remainingMs: 1000 },
    })) });
    window.localStorage.setItem('authToken', 'signed-in-token');
    window.eval(script);
    window.document.querySelector<HTMLButtonElement>('.cell[data-tab] button')!.click();
    await vi.waitFor(() => expect(window.localStorage.getItem('ontocode.demo.authToken')).toBe('guest-1'));
    window.localStorage.setItem('ontocode.demo.authToken', 'guest-1-refreshed');
    window.document.querySelector<HTMLButtonElement>('#reset')!.click();
    await vi.waitFor(() => expect(window.localStorage.getItem('ontocode.demo.authToken')).toBe('guest-2'));
    window.localStorage.setItem('ontocode.demo.authToken', 'guest-2-refreshed');
    clock = 2000;
    tick();
    expect(window.localStorage.getItem('ontocode.demo.authToken')).toBeNull();
    expect(window.localStorage.getItem('ontocode.demo.ontocodeDemoGuestToken')).toBeNull();
    expect(window.localStorage.getItem('authToken')).toBe('signed-in-token');
    dom.window.close();
  });

  it('does not replace a guest started by another tab while the request is pending', async () => {
    const dom = new JSDOM(page, { url: 'https://example.test/try/', runScripts: 'outside-only' });
    const { window } = dom;
    Object.defineProperty(window, 'ResizeObserver', { value: class { observe() {} } });
    Object.defineProperty(window, 'matchMedia', { value: () => ({ matches: false }) });
    let finishStart: (value: object) => void = () => {};
    const pendingStart = new Promise<object>(resolve => { finishStart = resolve; });
    const fetch = vi.fn(async (url: string) => url === '/try/config'
      ? { ok: true, json: async () => ({ editorPrefix: '/try/editor', storagePrefix: 'ontocode.demo.' }) }
      : pendingStart);
    Object.defineProperty(window, 'fetch', { value: fetch });
    window.localStorage.setItem('authToken', 'signed-in-token');
    window.eval(script);

    window.document.querySelector<HTMLButtonElement>('.cell[data-tab] button')!.click();
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    window.localStorage.setItem('ontocode.demo.authToken', 'other-tab-token');
    window.localStorage.setItem('ontocode.demo.ontocodeDemoGuestToken', 'other-tab-token');
    finishStart({ ok: true, json: async () => ({
      token: 'stale-token', path: '/try/editor/projects/p/files/f', remainingMs: 1000,
    }) });

    await vi.waitFor(() => expect(window.document.querySelector('#status')?.textContent)
      .toContain('another tab'));
    expect(window.localStorage.getItem('authToken')).toBe('signed-in-token');
    expect(window.localStorage.getItem('ontocode.demo.authToken')).toBe('other-tab-token');
    expect(window.document.querySelector('iframe')).toBeNull();
    dom.window.close();
  });

  it('refuses to start the standalone demo over an existing signed-in session', async () => {
    const dom = new JSDOM(page, { url: 'https://example.test/try/', runScripts: 'outside-only' });
    const { window } = dom;
    Object.defineProperty(window, 'ResizeObserver', { value: class { observe() {} } });
    Object.defineProperty(window, 'matchMedia', { value: () => ({ matches: false }) });
    const fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({ editorPrefix: '', storagePrefix: '' }),
    }));
    Object.defineProperty(window, 'fetch', { value: fetch });
    window.localStorage.setItem('authToken', 'signed-in-token');
    window.eval(script);

    window.document.querySelector<HTMLButtonElement>('.cell[data-tab] button')!.click();
    await vi.waitFor(() => expect(window.document.querySelector('#status')?.textContent)
      .toContain('dedicated site'));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem('authToken')).toBe('signed-in-token');
    dom.window.close();
  });

  it('rejects a mismatched editor prefix and storage mode before starting a guest', async () => {
    const dom = new JSDOM(page, { url: 'https://example.test/try/', runScripts: 'outside-only' });
    const { window } = dom;
    Object.defineProperty(window, 'ResizeObserver', { value: class { observe() {} } });
    Object.defineProperty(window, 'matchMedia', { value: () => ({ matches: false }) });
    const fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({ editorPrefix: '/try/editor', storagePrefix: '' }),
    }));
    Object.defineProperty(window, 'fetch', { value: fetch });
    window.localStorage.setItem('authToken', 'signed-in-token');
    window.eval(script);

    window.document.querySelector<HTMLButtonElement>('.cell[data-tab] button')!.click();
    await vi.waitFor(() => expect(window.document.querySelector('#status')?.textContent)
      .toContain('configuration is invalid'));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem('authToken')).toBe('signed-in-token');
    dom.window.close();
  });
});
