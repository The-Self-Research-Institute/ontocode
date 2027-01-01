'use strict';

const pgArm64 = require('./pgArm64Source');
const pins = require('./bundled-java.json');

const BUNDLED_JAVA_MAJOR = pins.major;

function downloadFor(platform, arch) {
    return pins.downloads[`${platform}-${arch}`] || null;
}

function verifyDownload(file, download) {
    const check = pgArm64.verify(file, download.sha256);
    if (!check.ok) {
        throw new Error(`Checksum mismatch for ${download.url}\n       expected: ${download.sha256}\n       got:      ${check.actual}`);
    }
}

module.exports = { BUNDLED_JAVA_MAJOR, downloadFor, verifyDownload };
