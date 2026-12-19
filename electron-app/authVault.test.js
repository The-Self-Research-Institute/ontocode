const test = require('node:test');
const assert = require('node:assert/strict');
const vault = require('./services/authVault');
for (const secure of [true, false]) {
    test(secure ? 'encrypted persistence and logout' : 'offline memory only', () => {
        const store = new Map([['authToken', 'old']]);
        const crypto = { encryptString: () => Buffer.from('sealed'), decryptString: () => 'sample' };
        const create = () => vault(store, crypto, () => secure);
        const first = create();
        assert.equal(first.read(), null);
        first.save('sample');
        assert.equal(first.read(), 'sample');
        assert.equal(store.has('authToken'), false);
        assert.equal(store.size, secure ? 1 : 0);
        assert.equal(create().read(), secure ? 'sample' : null);
        first.clear();
        assert.equal(first.read(), null);
    });
}
