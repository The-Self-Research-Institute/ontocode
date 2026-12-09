'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const pins = require('../scripts/pgArm64Source');

const REPO = path.resolve(__dirname, '..', '..');
const PATCH = path.join(REPO, 'electron-app', 'postgres-patches', 'mas-sandbox-ipc.patch');
const WORKFLOW = path.join(REPO, '.github', 'workflows', 'build-postgres-macos-mas.yml');

test('both Mac App Store pins name PostgreSQL 19', () => {
    for (const arch of ['arm64', 'x64']) {
        const pin = pins.loadPin(path.join(REPO, 'electron-app', 'scripts', `postgres-macos-mas-${arch}.json`));
        assert.equal(pins.major(pin), '19', arch);
    }
});

test('the build job checks the same patch that is in the repository', () => {
    const expected = /PATCH_SHA256:\s*([0-9a-f]{64})/.exec(fs.readFileSync(WORKFLOW, 'utf8'));
    assert.ok(expected, 'PATCH_SHA256 missing from the workflow');
    const actual = crypto.createHash('sha256').update(fs.readFileSync(PATCH)).digest('hex');
    assert.equal(actual, expected[1]);
});

test('the patch keeps LF line endings so it applies on the Mac runner', () => {
    assert.equal(fs.readFileSync(PATCH, 'latin1').includes('\r'), false);
});

test('the patch changes only the semaphore, interlock and dynamic shared memory code', () => {
    const files = [...fs.readFileSync(PATCH, 'utf8').matchAll(/^\+\+\+ b\/(\S+)/gm)].map((m) => m[1]).sort();
    assert.deepEqual(files, [
        'meson.build',
        'meson_options.txt',
        'src/backend/port/posix_sema.c',
        'src/backend/port/sysv_shmem.c',
        'src/bin/initdb/initdb.c',
        'src/include/storage/dsm_impl.h',
    ]);
});

test('every change in the patch is behind the sandbox build option', () => {
    const text = fs.readFileSync(PATCH, 'utf8');
    for (const block of text.split(/^diff -ru /m).filter((b) => b.includes('.c\n') || b.includes('.h\n'))) {
        assert.match(block, /PG_SANDBOX_IPC_PREFIX/);
    }
});
