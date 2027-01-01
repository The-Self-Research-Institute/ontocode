'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const yaml = require('js-yaml');

const APP = path.join(__dirname, '..');
const ROOT = path.join(APP, '..');
const read = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), 'utf8');

test('the desktop app ships the notices next to the licence texts they link to', () => {
    const { extraResources } = yaml.load(read('electron-app', 'electron-builder.yml'));
    const shipped = Object.fromEntries(extraResources.map((entry) => [entry.to, entry.from]));
    assert.equal(shipped['THIRD_PARTY_NOTICES.md'], '../THIRD_PARTY_NOTICES.md');
    assert.equal(shipped.licenses, '../licenses');
    for (const source of ['../THIRD_PARTY_NOTICES.md', '../licenses']) {
        assert.ok(fs.existsSync(path.join(APP, source)), source);
    }
});

test('every file the notices link to is shipped with them', () => {
    const links = [...read('THIRD_PARTY_NOTICES.md').matchAll(/\]\((licenses\/[^)]+)\)/g)].map((match) => match[1]);
    assert.ok(links.length >= 2);
    for (const link of links) assert.ok(fs.existsSync(path.join(ROOT, link)), link);
});

test('the remote desktop build receives the notices', () => {
    const script = read('scripts', 'deploy-coretopia-release.sh');
    const copies = script.split(/\brsync\b/).filter((part) => /electron-app\/ ontology-vscode-extension/.test(part));
    assert.ok(copies.length >= 1);
    for (const copy of copies) assert.match(copy, /THIRD_PARTY_NOTICES\.md/);
});

test('packaging the VS Code extension always copies the notices in', () => {
    const { scripts } = JSON.parse(read('ontology-vscode-extension', 'package.json'));
    assert.match(scripts['vscode:prepublish'], /copy-notices\.js/);
    const ignored = read('ontology-vscode-extension', '.vscodeignore').split(/\r?\n/);
    for (const rule of ['*.md', '**/*.md', 'licenses/**', 'THIRD_PARTY_NOTICES.md']) assert.ok(!ignored.includes(rule), rule);
});
