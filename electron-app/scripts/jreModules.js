'use strict';

const fs = require('fs');
const path = require('path');

function installedModules(jreDir) {
    try {
        const text = fs.readFileSync(path.join(jreDir, 'release'), 'utf8');
        const match = text.match(/^MODULES="([^"]*)"/m);
        return match ? match[1].split(/\s+/).filter(Boolean) : null;
    } catch {
        return null;
    }
}

function missingModules(jreDir, required) {
    const have = installedModules(jreDir);
    if (!have) return [...required];
    return required.filter((name) => !have.includes(name));
}

function javaMajor(jreDir) {
    try {
        const match = fs.readFileSync(path.join(jreDir, 'release'), 'utf8').match(/^JAVA_VERSION="(\d+)/m);
        return match ? parseInt(match[1], 10) : null;
    } catch {
        return null;
    }
}

module.exports = { installedModules, missingModules, javaMajor };
