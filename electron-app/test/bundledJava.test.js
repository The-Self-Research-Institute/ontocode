'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { BUNDLED_JAVA_MAJOR, downloadFor, verifyDownload } = require('../scripts/bundledJava');

const TARGETS = [
    ['win32', 'x64'], ['win32', 'arm64'],
    ['linux', 'x64'], ['linux', 'arm64'],
    ['darwin', 'x64'], ['darwin', 'arm64'],
];

function readFromRepo(file) {
    return fs.readFileSync(path.join(__dirname, '..', '..', file), 'utf8');
}

test('every platform we ship has its own checked Java download', () => {
    const seen = new Set();
    for (const [platform, arch] of TARGETS) {
        const download = downloadFor(platform, arch);
        assert.ok(download, `${platform}-${arch}`);
        assert.match(download.url, /^https:\/\//);
        assert.match(download.url, new RegExp(`(jdk-|jre)${BUNDLED_JAVA_MAJOR}\\.`));
        assert.match(download.url, platform === 'win32' ? /\.zip$/ : /\.tar\.gz$/);
        assert.match(download.sha256, /^[0-9a-f]{64}$/);
        seen.add(download.sha256);
    }
    assert.equal(seen.size, TARGETS.length);
});

test('a platform without a Java download gives nothing', () => {
    assert.equal(downloadFor('linux', 'riscv64'), null);
});

test('a changed or cut-off download is refused and an exact one is accepted', (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'onto-java-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const file = path.join(dir, 'jre.zip');
    fs.writeFileSync(file, 'complete file');
    const download = {
        url: 'https://example.org/jre.zip',
        sha256: crypto.createHash('sha256').update('complete file').digest('hex'),
    };
    assert.doesNotThrow(() => verifyDownload(file, download));
    fs.writeFileSync(file, 'complete');
    assert.throws(() => verifyDownload(file, download), /Checksum mismatch/);
});

test('the bundled Java is the version the backend is compiled for', () => {
    for (const pom of ['pom.xml', 'ontology-desktop/pom.xml', 'ontology-plugin-service/pom.xml']) {
        assert.match(readFromRepo(pom), new RegExp(`<java\\.version>${BUNDLED_JAVA_MAJOR}</java\\.version>`), pom);
    }
});

test('the app accepts no Java older than the bundled one', () => {
    assert.match(readFromRepo('electron-app/scripts/detect-java.js'), new RegExp(`major >= ${BUNDLED_JAVA_MAJOR}\\b`));
});
