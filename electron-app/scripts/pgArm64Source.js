'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PIN_FILE = path.join(__dirname, 'postgres-win-arm64.json');
const LEGACY_PIN_FILE = path.join(__dirname, 'postgres-win-arm64-legacy.json');
const FILE_ENV = 'ONTOCODE_PG_ARM64_FILE';
const LEGACY_FILE_ENV = 'ONTOCODE_PG_ARM64_LEGACY_FILE';
const SHA256 = /^[0-9a-f]{64}$/;

function loadPin(file = PIN_FILE) {
    const pin = JSON.parse(fs.readFileSync(file, 'utf8'));
    const shaOk = pin.sha256 === null || SHA256.test(String(pin.sha256 || ''));
    if (!pin.version || !shaOk) {
        throw new Error(`${file} needs a version and a 64-character lower-case sha256 (or null until it is built)`);
    }
    return pin;
}

function major(pin) {
    return String(pin.version).split('.')[0];
}

function resolveSource({ env = process.env, pinFile = PIN_FILE, fileEnv = FILE_ENV } = {}) {
    const pin = loadPin(pinFile);
    if (!pin.sha256) return null;
    if (env[fileEnv]) {
        return { kind: 'file', file: env[fileEnv], sha256: pin.sha256, version: pin.version };
    }
    if (pin.url) {
        return { kind: 'url', url: pin.url, sha256: pin.sha256, version: pin.version };
    }
    return null;
}

function sha256Of(file) {
    return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function verify(file, expected) {
    const actual = sha256Of(file);
    return { ok: actual === expected, actual };
}

module.exports = { PIN_FILE, LEGACY_PIN_FILE, FILE_ENV, LEGACY_FILE_ENV, loadPin, major, resolveSource, sha256Of, verify };
