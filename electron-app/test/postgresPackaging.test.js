'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const marker = require('../scripts/postgresBuildMarker');

test('Desktop installers exclude cached PostgreSQL 17 files', () => {
    const config = fs.readFileSync(path.join(__dirname, '..', 'electron-builder.yml'), 'utf8');
    const backend = config.split('  - from: resources/backend')[1].split('  - from:')[0];
    assert.ok(backend.includes('"!postgres-legacy/**"'));
});

test('stale PostgreSQL 17 binaries and templates cannot be packaged as 19', t => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'onto-pg-version-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const major = path.join(root, 'PG_MAJOR');
    const template = path.join(root, 'cluster-template');
    assert.throws(() => marker.checkRuntime(root), /PostgreSQL 19/);
    fs.writeFileSync(major, '17');
    assert.throws(() => marker.checkRuntime(root), /PostgreSQL 19/);
    fs.writeFileSync(major, '19');
    marker.checkRuntime(root);
    fs.mkdirSync(template);
    fs.writeFileSync(path.join(template, 'PG_VERSION'), '17');
    assert.throws(() => marker.checkRuntime(root), /PostgreSQL 19/);
    fs.writeFileSync(path.join(template, 'PG_VERSION'), '19');
    marker.checkRuntime(root);
});

test('preparing the Windows backend only requires the current PostgreSQL runtime', t => {
    const app = fs.mkdtempSync(path.join(os.tmpdir(), 'onto-pg-package-'));
    t.after(() => fs.rmSync(app, { recursive: true, force: true }));
    const scripts = path.join(app, 'scripts');
    fs.cpSync(path.join(__dirname, '..', 'scripts'), scripts, { recursive: true });
    const backend = path.join(app, 'resources', 'backend');
    const root = path.join(backend, 'postgres', 'win32');
    fs.mkdirSync(path.join(root, 'bin'), { recursive: true });
    fs.writeFileSync(path.join(root, 'bin', 'postgres.exe'), 'fixture');
    fs.writeFileSync(path.join(root, 'PG_MAJOR'), '19');
    assert.throws(() => marker.checkRuntime(root), /initdb.exe/);
    fs.writeFileSync(path.join(root, 'bin', 'initdb.exe'), 'fixture');
    assert.throws(() => marker.checkRuntime(root), /pg_ctl.exe/);
    fs.writeFileSync(path.join(root, 'bin', 'pg_ctl.exe'), 'fixture');
    assert.throws(() => marker.checkRuntime(root), /postgres.bki/);
    fs.mkdirSync(path.join(root, 'share'));
    fs.writeFileSync(path.join(root, 'share', 'postgres.bki'), 'fixture');
    marker.checkRuntime(root);
    marker.write(root, marker.label('win32', 'x64', '19.0.0'));
    const { execFileSync } = require('node:child_process');
    execFileSync(process.execPath, ['-e', [
        "require('node:https').get = () => { throw new Error('Unexpected download'); };",
        "require('./scripts/prepare-resources').copyPostgres().then(ok => { if (!ok) process.exitCode = 1; });",
    ].join(' ')], { cwd: app, env: { ...process.env, TARGET_PLATFORM: 'win32', TARGET_ARCH: 'x64' } });
    assert.equal(fs.existsSync(path.join(backend, 'postgres-legacy')), false);
    assert.equal(fs.existsSync(path.join(root, 'cluster-template')), false);
    assert.equal(fs.readFileSync(path.join(root, 'PG_MAJOR'), 'utf8'), '19');
});

test('Windows installers and portable copies omit the same unused database resources', () => {
    const config = fs.readFileSync(path.join(__dirname, '..', 'electron-builder.yml'), 'utf8');
    for (const rule of marker.windowsExclusions) assert.ok(config.includes('"!' + rule + '"'));
    const skip = file => marker.excludeFromPackage(path.join('postgres', 'win32', file));
    for (const file of ['cluster-template', 'cluster-template/base/1/123',
        'bin/wxbase3212u_vc_x64_custom.dll', 'bin/wxmsw3212u_core_vc_x64_custom.dll',
        'share/locale/fr/LC_MESSAGES/psql-19.mo', 'share/locale/de/LC_MESSAGES/pg_dump-19.mo']) {
        assert.equal(skip(file), true, file);
    }
    for (const file of ['PG_MAJOR', 'bin/postgres.exe', 'bin/initdb.exe', 'bin/pg_ctl.exe',
        'bin/libpq.dll', 'bin/icudt78.dll', 'share/timezone/UTC', 'share/extension/plpgsql.control',
        ...['postgres', 'initdb', 'pg_ctl', 'libpq5', 'plpgsql'].map(name => 'share/locale/fr/LC_MESSAGES/' + name + '-19.mo')]) {
        assert.equal(skip(file), false, file);
    }
    assert.equal(marker.excludeFromPackage('postgres-legacy'), true);
    assert.equal(marker.excludeFromPackage('postgres/linux/cluster-template/PG_VERSION'), false);
    assert.equal(marker.excludeFromPackage('postgres/darwin/cluster-template/PG_VERSION'), false);
});
