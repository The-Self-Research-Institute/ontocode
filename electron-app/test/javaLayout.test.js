'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const {
    combineLibraries,
    jarBufferContentHash,
    jarContentHash,
    shareJavaLibraries,
} = require('../scripts/shareJavaLibraries');
const { sharedJarId } = require('../services/JavaLayout');

function fixture(t) {
    const jars = fs.mkdtempSync(path.join(os.tmpdir(), 'onto java '));
    t.after(() => fs.rmSync(jars, { recursive: true, force: true }));
    const first = path.join(jars, 'lib');
    const second = path.join(jars, 'swrl');
    fs.mkdirSync(first);
    fs.mkdirSync(second);
    return { jars, first, second };
}

test('identical dependencies share storage and both OWL API versions stay available', t => {
    const { first, second } = fixture(t);
    for (const dir of [first, second]) fs.writeFileSync(path.join(dir, 'shared.jar'), 'abc');
    fs.writeFileSync(path.join(first, 'owl-5.jar'), 'five');
    fs.writeFileSync(path.join(second, 'owl-4.jar'), 'four');
    assert.deepEqual(combineLibraries(first, second), { shared: 1, bytes: 3 });
    assert.deepEqual(fs.readdirSync(first).sort(), ['owl-4.jar', 'owl-5.jar', 'shared.jar']);
    assert.equal(fs.readFileSync(path.join(first, 'owl-4.jar'), 'utf8'), 'four');
});

test('same filename and size with different bytes stops packaging', t => {
    const { first, second } = fixture(t);
    for (const [dir, data] of [[first, 'abc'], [second, 'xyz']]) fs.writeFileSync(path.join(dir, 'same.jar'), data);
    assert.throws(() => combineLibraries(first, second), /same.jar/);
    assert.equal(fs.readFileSync(path.join(first, 'same.jar'), 'utf8'), 'abc');
});

test('equivalent jars with different zip metadata share one library', t => {
    const { first, second } = fixture(t);
    const original = fs.readFileSync(path.join(__dirname, '..', '..', 'ontology-swrl', 'target',
        'ontology-swrl-1.0.0.jar'));
    const comment = Buffer.from('metadata-only difference');
    const commented = Buffer.concat([original, comment]);
    const end = commented.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    assert.notEqual(end, -1);
    commented.writeUInt16LE(comment.length, end + 20);
    fs.writeFileSync(path.join(first, 'same.jar'), original);
    fs.writeFileSync(path.join(second, 'same.jar'), commented);
    assert.notEqual(original.equals(commented), true);
    assert.equal(jarContentHash(path.join(first, 'same.jar')), jarContentHash(path.join(second, 'same.jar')));
    assert.deepEqual(combineLibraries(first, second), { shared: 1, bytes: original.length });
});

test('no SWRL package leaves the original launcher alone', t => {
    const { jars } = fixture(t);
    const jar = path.join(jars, 'desktop.jar');
    fs.writeFileSync(jar, 'fat');
    shareJavaLibraries(jars);
    assert.equal(sharedJarId(jar), null);
    assert.equal(fs.readFileSync(jar, 'utf8'), 'fat');
});

test('changing a library invalidates the startup cache and a portable patch uses the normal launcher', t => {
    const { jars } = fixture(t);
    const jar = path.join(jars, 'desktop.jar');
    fs.writeFileSync(jar, 'thin');
    const write = bundle => fs.writeFileSync(path.join(jars, 'ontocode.json'), JSON.stringify({
        'desktop.jar': {
            libraries: [],
            libraryHashes: {},
            size: 4,
            launcher: crypto.hash('sha256', 'thin'),
            bundle,
        },
    }));
    write('one');
    const id = sharedJarId(jar);
    assert.ok(id);
    write('two');
    assert.notEqual(sharedJarId(jar), id);
    fs.writeFileSync(jar, 'edit');
    assert.equal(sharedJarId(jar), null);
    fs.writeFileSync(jar, 'standalone');
    assert.equal(sharedJarId(jar), null);
});

test('a changed shared library is rejected before a stale CDS archive is reused', t => {
    const { jars, first } = fixture(t);
    const jar = path.join(jars, 'desktop.jar');
    const library = path.join(first, 'shared.jar');
    fs.writeFileSync(jar, 'thin');
    fs.writeFileSync(library, 'original');
    fs.writeFileSync(path.join(jars, 'ontocode.json'), JSON.stringify({
        'desktop.jar': {
            libraries: ['shared.jar'],
            libraryHashes: { 'shared.jar': crypto.hash('sha256', 'original') },
            size: 4,
            launcher: crypto.hash('sha256', 'thin'),
            bundle: 'build',
        },
    }));
    assert.ok(sharedJarId(jar));
    fs.writeFileSync(library, 'tampered');
    assert.throws(() => sharedJarId(jar), /Modified Java library shared.jar/);
});

test('a missing shared library identifies the affected service without blocking the other', t => {
    const { jars, first } = fixture(t);
    const entry = { size: 4, launcher: crypto.hash('sha256', 'thin'), bundle: 'build' };
    fs.writeFileSync(path.join(jars, 'desktop.jar'), 'thin');
    fs.writeFileSync(path.join(jars, 'swrl.jar'), 'thin');
    fs.writeFileSync(path.join(first, 'owl-5.jar'), 'test');
    fs.writeFileSync(path.join(jars, 'ontocode.json'), JSON.stringify({
        'desktop.jar': {
            ...entry,
            libraries: ['owl-5.jar'],
            libraryHashes: { 'owl-5.jar': crypto.hash('sha256', 'test') },
        },
        'swrl.jar': {
            ...entry,
            libraries: ['owl-4.jar'],
            libraryHashes: { 'owl-4.jar': crypto.hash('sha256', 'missing') },
        },
    }));
    assert.ok(sharedJarId(path.join(jars, 'desktop.jar')));
    assert.throws(() => sharedJarId(path.join(jars, 'swrl.jar')), /owl-4.jar for swrl.jar/);
    fs.rmSync(first, { recursive: true });
    assert.throws(() => sharedJarId(path.join(jars, 'desktop.jar')), /Reinstall/);
});

test('packaged launchers keep the complete Maven classpaths in order', t => {
    const { readEntries, entryBytes } = require('../scripts/swrlJar');
    const root = path.resolve(__dirname, '..', '..');
    const names = ['desktop', 'swrl'];
    const original = name => path.join(root, 'ontology-' + name, 'target', 'ontology-' + name + '-1.0.0.jar');
    if (!names.every(name => fs.existsSync(original(name)))) return t.skip('Build both Java services first');
    const jars = fs.mkdtempSync(path.join(os.tmpdir(), 'onto package '));
    t.after(() => fs.rmSync(jars, { recursive: true, force: true }));
    for (const name of names) fs.copyFileSync(original(name), path.join(jars, name + '.jar'));
    const result = shareJavaLibraries(jars);
    assert.ok(result.shared > 0);
    for (const name of names) {
        const file = path.join(jars, name + '.jar');
        assert.ok(sharedJarId(file));
        const thin = fs.readFileSync(file);
        const manifest = entryBytes(thin, readEntries(thin).find(e => e.name === 'META-INF/MANIFEST.MF'))
            .toString().replace(/\r?\n /g, '');
        const actual = /^Class-Path: (.+)$/m.exec(manifest)[1].trim().split(/\s+/);
        const fat = fs.readFileSync(original(name));
        const entries = new Map(readEntries(fat).map(e => [e.name, e]));
        const expected = entryBytes(fat, entries.get('BOOT-INF/classpath.idx')).toString().trim()
            .split(/\r?\n/).map(line => JSON.parse(line.slice(2)).replace(/^BOOT-INF\//, ''));
        assert.deepEqual(actual, expected);
        for (const entry of expected) {
            const expectedLibrary = entryBytes(fat, entries.get('BOOT-INF/' + entry));
            const packagedLibrary = fs.readFileSync(path.join(jars, entry));
            assert.equal(jarBufferContentHash(expectedLibrary), jarBufferContentHash(packagedLibrary), entry);
        }
        const index = JSON.parse(fs.readFileSync(path.join(jars, 'ontocode.json'), 'utf8'))[name + '.jar'];
        for (const [library, hash] of Object.entries(index.libraryHashes)) {
            assert.equal(hash, crypto.hash('sha256', fs.readFileSync(path.join(jars, 'lib', library))), library);
        }
    }
});
