import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const KEYS = ['zoteroApiKey', 'zoteroUserId', 'zoteroLibraryType', 'zoteroGroupId'];

async function loadService(mode: 'web' | 'vscode' | 'desktop' = 'web') {
  vi.resetModules();
  vi.doMock('../utils/desktop', () => ({
    isDesktop: () => mode === 'desktop',
    isRealVSCode: () => mode === 'vscode',
  }));
  return (await import('../services/sci2CodeBrowserService')).sci2CodeBrowserService;
}

function desktopApi(initial = '') {
  let sealed = initial;
  return {
    getZoteroKey: vi.fn(async () => ({ value: sealed })),
    setZoteroKey: vi.fn(async (key: string) => {
      sealed = key;
      return { stored: true };
    }),
    clearZoteroKey: vi.fn(async () => {
      sealed = '';
    }),
  };
}

describe('Zotero key storage', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  afterEach(() => {
    (window as any).electronAPI = undefined;
  });

  it('VS Code: saving leaves no plain copy of the key', async () => {
    const service = await loadService('vscode');
    await service.saveConfig({ apiKey: 'secret-key', userId: '42' });
    expect(window.localStorage.getItem('zoteroApiKey')).toBeNull();
  });

  it('VS Code: an old plain copy is removed at start', async () => {
    window.localStorage.setItem('zoteroApiKey', 'old-key');
    const service = await loadService('vscode');
    await service.migrateLegacyKey();
    expect(window.localStorage.getItem('zoteroApiKey')).toBeNull();
  });

  it('desktop: the key goes to the main process and never to localStorage', async () => {
    const api = desktopApi();
    (window as any).electronAPI = api;
    const service = await loadService('desktop');
    await service.saveConfig({ apiKey: 'secret-key', userId: '42' });
    expect(api.setZoteroKey).toHaveBeenCalledWith('secret-key');
    expect(window.localStorage.getItem('zoteroApiKey')).toBeNull();
    expect((await service.loadConfig())?.apiKey).toBe('secret-key');
  });

  it('desktop: an existing plain key is moved across and deleted', async () => {
    const api = desktopApi();
    (window as any).electronAPI = api;
    window.localStorage.setItem('zoteroApiKey', 'old-key');
    const service = await loadService('desktop');
    await service.migrateLegacyKey();
    expect(api.setZoteroKey).toHaveBeenCalledWith('old-key');
    expect(window.localStorage.getItem('zoteroApiKey')).toBeNull();
  });

  it('desktop: if sealing fails the plain copy is kept so nothing is lost', async () => {
    const api = desktopApi();
    api.setZoteroKey.mockResolvedValue({ stored: false });
    (window as any).electronAPI = api;
    window.localStorage.setItem('zoteroApiKey', 'old-key');
    const service = await loadService('desktop');
    await service.migrateLegacyKey();
    expect(window.localStorage.getItem('zoteroApiKey')).toBe('old-key');
  });

  it('desktop: Clear asks the main process to forget the key', async () => {
    const api = desktopApi('k');
    (window as any).electronAPI = api;
    const service = await loadService('desktop');
    service.clearConfig();
    expect(api.clearZoteroKey).toHaveBeenCalled();
  });

  it('web: the key still works from localStorage and logout clears all four entries', async () => {
    const service = await loadService();
    await service.saveConfig({ apiKey: 'secret-key', userId: '42', libraryType: 'group', groupId: '7' });
    expect(service.getConfig()?.apiKey).toBe('secret-key');
    const { clearSessionCache } = await import('../utils/sessionCleanup');
    clearSessionCache();
    KEYS.forEach((k) => expect(window.localStorage.getItem(k)).toBeNull());
  });
});
