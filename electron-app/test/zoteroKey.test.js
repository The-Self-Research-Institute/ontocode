'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createZoteroKey, registerZoteroKeyIpc, SEALED_KEY } = require('../services/ZoteroKey');

function memoryStore() {
    const data = new Map();
    return {
        get: (k, d) => (data.has(k) ? data.get(k) : d),
        set: (k, v) => data.set(k, v),
        delete: (k) => data.delete(k),
        data,
    };
}

function fakeSafeStorage({ failEncrypt = false } = {}) {
    return {
        encryptString: (s) => {
            if (failEncrypt) throw new Error('no keyring');
            return Buffer.from(`sealed:${s}`);
        },
        decryptString: (b) => {
            const text = b.toString();
            if (!text.startsWith('sealed:')) throw new Error('bad');
            return text.slice(7);
        },
    };
}

function make({ secure = true, failEncrypt = false } = {}) {
    const store = memoryStore();
    const zk = createZoteroKey({ store, safeStorage: fakeSafeStorage({ failEncrypt }), isSecure: () => secure });
    return { store, zk };
}

test('the stored value is sealed, not readable as text', () => {
    const { store, zk } = make();
    assert.deepEqual(zk.set('  abc123  '), { secure: true, stored: true });
    const sealed = store.get(SEALED_KEY);
    assert.notEqual(sealed, 'abc123');
    assert.notEqual(sealed, '  abc123  ');
    assert.equal(zk.get().value, 'abc123');
});

test('without secure storage nothing is written to disk but the key works this session', () => {
    const { store, zk } = make({ secure: false });
    assert.deepEqual(zk.set('abc'), { secure: false, stored: false });
    assert.equal(store.data.size, 0);
    assert.equal(zk.get().value, 'abc');
});

test('a sealed value that cannot be decrypted is dropped', () => {
    const { store, zk } = make();
    store.set(SEALED_KEY, Buffer.from('garbage').toString('base64'));
    assert.equal(zk.get().value, '');
    assert.equal(store.get(SEALED_KEY, null), null);
});

test('a failed seal reports not stored and leaves nothing on disk', () => {
    const { store, zk } = make({ failEncrypt: true });
    assert.deepEqual(zk.set('abc'), { secure: true, stored: false });
    assert.equal(store.data.size, 0);
});

test('clear removes the sealed value and the session copy', () => {
    const { store, zk } = make();
    zk.set('abc');
    zk.clear();
    assert.equal(zk.get().value, '');
    assert.equal(store.get(SEALED_KEY, null), null);
});

test('setting an empty key clears', () => {
    const { zk } = make();
    zk.set('abc');
    zk.set('   ');
    assert.equal(zk.get().value, '');
});

test('the IPC handlers are registered', () => {
    const { zk } = make();
    const names = [];
    registerZoteroKeyIpc({ handle: (n) => names.push(n) }, zk);
    assert.deepEqual(names, ['zoteroKey:get', 'zoteroKey:set', 'zoteroKey:clear']);
});
