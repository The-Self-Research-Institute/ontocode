'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { readEntries, entryBytes } = require('./swrlJar');

function bundleHash(file) {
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

function libraryHashes(dir, names) {
    return Object.fromEntries(names.map(name => [
        name,
        bundleHash(path.join(dir, name)),
    ]));
}

function jarBufferContentHash(buffer) {
    const entries = readEntries(buffer);
    const names = new Set();
    const hash = crypto.createHash('sha256');
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
        if (names.has(entry.name)) throw new Error('Duplicate JAR entry: ' + entry.name);
        names.add(entry.name);
        hash.update(entry.name);
        hash.update('\0');
        hash.update(entryBytes(buffer, entry));
        hash.update('\0');
    }
    return hash.digest('hex');
}

function jarContentHash(file) {
    return jarBufferContentHash(fs.readFileSync(file));
}

function equivalentLibraries(first, second) {
    if (fs.readFileSync(first).equals(fs.readFileSync(second))) return true;
    try {
        return jarContentHash(first) === jarContentHash(second);
    } catch {
        return false;
    }
}

function combineLibraries(first, second) {
    let shared = 0;
    let bytes = 0;
    for (const name of fs.readdirSync(second)) {
        const src = path.join(second, name);
        const dest = path.join(first, name);
        if (!fs.existsSync(dest)) {
            fs.renameSync(src, dest);
            continue;
        }
        if (!equivalentLibraries(src, dest)) {
            throw new Error('Different Java libraries have the same filename: ' + name);
        }
        shared++;
        bytes += fs.statSync(dest).size;
    }
    return { shared, bytes };
}

function shareJavaLibraries(jars) {
    const names = ['desktop.jar', 'swrl.jar'];
    if (!fs.existsSync(path.join(jars, 'swrl.jar'))) return;
    const staging = fs.mkdtempSync(path.join(jars, 'spring-'));
    try {
        const info = {};
        const builds = names.map(name => {
            const source = path.join(jars, name);
            const dir = path.join(staging, name + '-out');
            execFileSync('java', ['-Djarmode=tools', '-jar', source, 'extract', '--destination', dir],
                { windowsHide: true, timeout: 120000 });
            const launcher = fs.readFileSync(path.join(dir, name));
            info[name] = {
                libraries: fs.readdirSync(path.join(dir, 'lib')).sort(),
                size: launcher.length,
                launcher: crypto.hash('sha256', launcher),
                bundle: bundleHash(source),
            };
            return dir;
        });
        const lib = path.join(builds[0], 'lib');
        const result = combineLibraries(lib, path.join(builds[1], 'lib'));
        if (!result.shared) return;
        for (const entry of Object.values(info)) {
            entry.libraryHashes = libraryHashes(lib, entry.libraries);
        }
        fs.writeFileSync(path.join(staging, 'ontocode.json'), JSON.stringify(info));
        fs.renameSync(lib, path.join(jars, 'lib'));
        fs.renameSync(path.join(staging, 'ontocode.json'), path.join(jars, 'ontocode.json'));
        for (const [index, name] of names.entries()) {
            fs.renameSync(path.join(builds[index], name), path.join(jars, name));
        }
        console.log('Shared ' + result.shared + ' Java libraries (' + (result.bytes / 1048576).toFixed(2) + ' MiB)');
        return result;
    } finally {
        fs.rmSync(staging, { recursive: true, force: true });
    }
}

module.exports = async function afterPack({ appOutDir, electronPlatformName, packager }) {
    const resources = electronPlatformName === 'darwin' || electronPlatformName === 'mas'
        ? path.join(appOutDir, packager.appInfo.productFilename + '.app', 'Contents', 'Resources')
        : path.join(appOutDir, 'resources');
    shareJavaLibraries(path.join(resources, 'backend', 'jars'));
};

module.exports.shareJavaLibraries = shareJavaLibraries;
module.exports.combineLibraries = combineLibraries;
module.exports.jarContentHash = jarContentHash;
module.exports.jarBufferContentHash = jarBufferContentHash;
