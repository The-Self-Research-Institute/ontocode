module.exports = function authVault(store, crypto, secure) {
    const key = 'encryptedAuthToken';
    let memory = null;
    store.delete('authToken');
    function clear() {
        memory = null;
        store.delete(key);
    }
    function save(token) {
        clear();
        if (!token || typeof token !== 'string') return;
        try {
            if (secure()) {
                store.set(key, crypto.encryptString(token).toString('base64'));
                return;
            }
        } catch {}
        memory = token;
    }
    function read() {
        if (memory) return memory;
        try {
            const encrypted = store.get(key);
            if (encrypted && secure()) return crypto.decryptString(Buffer.from(encrypted, 'base64'));
        } catch { clear(); }
        return null;
    }
    return { read, save, clear };
};
