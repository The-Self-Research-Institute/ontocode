'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function fileHash(file) {
    const hash = crypto.createHash('sha256');
    const buffer = Buffer.allocUnsafe(1024 * 1024);
    const fd = fs.openSync(file, 'r');
    try {
        let size;
        while ((size = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) {
            hash.update(buffer.subarray(0, size));
        }
        return hash.digest('hex');
    } finally {
        fs.closeSync(fd);
    }
}

function sharedJarId(jar) {
    const index = path.join(path.dirname(jar), 'ontocode.json');
    if (!fs.existsSync(index)) return null;
    let entry;
    try {
        entry = JSON.parse(fs.readFileSync(index, 'utf8'))[path.basename(jar)];
    } catch {
        throw new Error('Cannot read the Java package index. Reinstall the complete Desktop package.');
    }
    if (!entry || !Array.isArray(entry.libraries) || !entry.libraryHashes
            || !entry.bundle || !entry.launcher) {
        throw new Error('Incomplete Java package index. Reinstall the complete Desktop package.');
    }
    if (entry.size !== fs.statSync(jar).size) return null;
    if (fileHash(jar) !== entry.launcher) return null;
    const lib = path.join(path.dirname(jar), 'lib');
    const present = new Set(fs.existsSync(lib)
        ? fs.readdirSync(lib, { withFileTypes: true }).filter(file => file.isFile()).map(file => file.name)
        : []);
    const missing = entry.libraries.find(name => !present.has(name));
    if (missing) {
        throw new Error('Missing Java library ' + missing + ' for ' + path.basename(jar)
            + '. Reinstall the complete Desktop package.');
    }
    const changed = entry.libraries.find(name => fileHash(path.join(lib, name)) !== entry.libraryHashes[name]);
    if (changed) {
        throw new Error('Modified Java library ' + changed + ' for ' + path.basename(jar)
            + '. Reinstall the complete Desktop package.');
    }
    return 'shared:' + jar + ':' + entry.bundle;
}

module.exports = { sharedJarId };
