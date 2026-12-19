'use strict';

const SEALED_KEY = 'zoteroKeySealed';

function createZoteroKey({ store, safeStorage, isSecure }) {
    let memoryKey = '';

    function get() {
        const secure = isSecure();
        const sealed = store.get(SEALED_KEY, null);
        if (secure && sealed) {
            try {
                return { value: safeStorage.decryptString(Buffer.from(sealed, 'base64')), secure };
            } catch {
                store.delete(SEALED_KEY);
            }
        }
        return { value: memoryKey, secure };
    }

    function set(key) {
        const secure = isSecure();
        const trimmed = typeof key === 'string' ? key.trim() : '';
        if (!trimmed) {
            return clear();
        }
        memoryKey = trimmed;
        if (!secure) {
            store.delete(SEALED_KEY);
            return { secure, stored: false };
        }
        try {
            store.set(SEALED_KEY, safeStorage.encryptString(trimmed).toString('base64'));
        } catch {
            store.delete(SEALED_KEY);
            return { secure, stored: false };
        }
        return { secure, stored: true };
    }

    function clear() {
        memoryKey = '';
        store.delete(SEALED_KEY);
        return { secure: isSecure(), stored: false };
    }

    return { get, set, clear };
}

function registerZoteroKeyIpc(ipcMain, zoteroKey) {
    ipcMain.handle('zoteroKey:get', () => zoteroKey.get());
    ipcMain.handle('zoteroKey:set', (_, key) => zoteroKey.set(key));
    ipcMain.handle('zoteroKey:clear', () => zoteroKey.clear());
}

module.exports = { createZoteroKey, registerZoteroKeyIpc, SEALED_KEY };
