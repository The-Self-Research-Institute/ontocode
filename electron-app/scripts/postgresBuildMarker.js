'use strict';

const fs = require('fs');
const path = require('path');

const MAJOR = '19';
const MARKER = '.prepared-for';

const windowsExclusions = [
    'postgres/win32/cluster-template/**',
    'postgres/win32/bin/wx*3212u*_vc_x64_custom.dll',
    'postgres/win32/share/locale/*/LC_MESSAGES/{ecpg,pg_amcheck,pg_archivecleanup,pg_basebackup,pg_checksums,pg_combinebackup,pg_config,pg_controldata,pg_dump,pg_resetwal,pg_rewind,pg_test_fsync,pg_test_timing,pg_upgrade,pg_verifybackup,pg_waldump,pg_walsummary,pgscripts,postgresql-regress,psql}-19.mo',
];

function excludeFromPackage(relative) {
    const file = relative.split(path.sep).join('/');
    if (file === 'postgres-legacy' || file.startsWith('postgres-legacy/')) return true;
    if (!file.startsWith('postgres/win32/')) return false;
    return file === 'postgres/win32/cluster-template' || windowsExclusions.some(pattern => path.matchesGlob(file, pattern));
}

function label(platform, arch, version) {
    return `${platform}-${arch}-${version}`;
}

function matches(dir, wanted) {
    try {
        return fs.readFileSync(path.join(dir, MARKER), 'utf8').trim() === wanted;
    } catch {
        return false;
    }
}

function write(dir, wanted) {
    fs.writeFileSync(path.join(dir, MARKER), wanted, 'utf8');
}

function checkRuntime(root) {
    const version = path.join(root, 'PG_MAJOR');
    const template = path.join(root, 'cluster-template', 'PG_VERSION');
    if (!fs.existsSync(version) || fs.readFileSync(version, 'utf8').trim() !== MAJOR
        || (fs.existsSync(template) && fs.readFileSync(template, 'utf8').trim() !== MAJOR)) {
        throw new Error("Desktop needs PostgreSQL " + MAJOR + " and a matching database template if present. Prepare fresh backend resources.");
    }
    if (path.basename(root) === 'win32') {
        for (const file of ['bin/postgres.exe', 'bin/initdb.exe', 'bin/pg_ctl.exe', 'share/postgres.bki']) {
            if (!fs.statSync(path.join(root, file), { throwIfNoEntry: false })?.isFile()) {
                throw new Error('Incomplete Windows PostgreSQL runtime. Missing ' + file);
            }
        }
    }
}

module.exports = { MAJOR, checkRuntime, excludeFromPackage, windowsExclusions, MARKER, label, matches, write };
