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
  const storage: Storage = {
    get length() { return window[type].length; },
    key(index: number) { return window[type].key(index); },
    getItem(key: string) { return window[type].getItem(key); },
    setItem(key: string, value: string) { window[type].setItem(key, value); },
    removeItem(key: string) { window[type].removeItem(key); },
    clear() { window[type].clear(); },
  };
  return isScopedDemo() ? scopedStorage(storage, PREFIX) : storage;
}

export const localStorage = appStorage('localStorage');
export const sessionStorage = appStorage('sessionStorage');
