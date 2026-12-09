type GraphHost = { baseUrl: string; local: Storage; session: Storage };

let host: GraphHost | undefined;

export function configureGraphHost(config: GraphHost): void {
  host = config;
}

export function isScopedGraphHost(): boolean {
  return !!host;
}

function storage(type: 'local' | 'session'): Storage {
  if (host) return host[type];
  return type === 'local' ? window.localStorage : window.sessionStorage;
}

function storageFacade(type: 'local' | 'session'): Storage {
  return {
    get length() { return storage(type).length; },
    key(index: number) { return storage(type).key(index); },
    getItem(key: string) { return storage(type).getItem(key); },
    setItem(key: string, value: string) { storage(type).setItem(key, value); },
    removeItem(key: string) { storage(type).removeItem(key); },
    clear() { storage(type).clear(); },
  };
}

export const localStorage = storageFacade('local');
export const sessionStorage = storageFacade('session');

export function storageKeys(store: Storage): string[] {
  return Array.from({ length: store.length }, (_, index) => store.key(index))
    .filter((key): key is string => key !== null);
}

export function graphApiBaseUrl(fallback?: string): string {
  return host?.baseUrl ?? fallback ?? ((window as any).__DESKTOP_API_URL__ || (window as any).API_BASE_URL || '');
}
