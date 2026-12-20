import { subject } from './clientSession';
import { isScopedDemo } from '../config/demoPrefix';

const PREFIX = 'ontocode.demo.';

export function storageKeys(storage: Storage): string[] {
  return Array.from({ length: storage.length }, (_, index) => storage.key(index))
    .filter((key): key is string => key !== null);
}

export function scopedStorage(storage: Storage, prefix: string): Storage {
  const keys = () => storageKeys(storage).filter(key => key.startsWith(prefix));
  return {
    get length() { return keys().length; },
    key(index: number) { return keys()[index]?.slice(prefix.length) ?? null; },
    getItem(key: string) { return storage.getItem(prefix + key); },
    setItem(key: string, value: string) { storage.setItem(prefix + key, value); },
    removeItem(key: string) { storage.removeItem(prefix + key); },
    clear() { keys().forEach(key => storage.removeItem(key)); },
  };
}

function appStorage(type: 'localStorage' | 'sessionStorage'): Storage {
  let bearer: string | null = null;
  const memory = type === 'localStorage' && !isScopedDemo() && (typeof window === 'undefined' || (window as any).__ONTOCODE_CONFIG__?.DEMO_SAME_ORIGIN !== 'true');
  if (memory && typeof window !== 'undefined') {
    try { window.localStorage.removeItem('authToken'); } catch {}
  }
  const storage: Storage = {
    get length() { return window[type].length; },
    key(index: number) { return window[type].key(index); },
    getItem(key: string) { return memory && key === 'authToken' ? bearer : window[type].getItem(key); },
    setItem(key: string, value: string) { if (memory && key === 'authToken') {
        bearer = value;
        const id = subject(value);
        if (id) window.sessionStorage.setItem('ontocode.session', id);
        else window.sessionStorage.removeItem('ontocode.session');
      } else window[type].setItem(key, value); },
    removeItem(key: string) { if (memory && key === 'authToken') {
        bearer = null;
        window.sessionStorage.removeItem('ontocode.session');
      }
      window[type].removeItem(key); },
    clear() { bearer = null; window[type].clear(); },
  };
  return isScopedDemo() ? scopedStorage(storage, PREFIX) : storage;
}

export const localStorage = appStorage('localStorage');
export const sessionStorage = appStorage('sessionStorage');
