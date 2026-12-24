const crypto = require('crypto');

const KEY_HEADER = 'x-ontocode-desktop-key';
const BROWSER_ONLY_HEADERS = ['origin', 'sec-fetch-site', 'sec-fetch-mode', 'sec-fetch-dest', 'sec-fetch-user'];

function cameFromABrowser(headers) {
    if (BROWSER_ONLY_HEADERS.some((name) => headers[name] !== undefined)) return true;
    const agent = headers['user-agent'];
    return typeof agent === 'string' && agent.startsWith('Mozilla/');
}

function sameKey(expected, presented) {
    if (typeof presented !== 'string') return false;
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(presented, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function allows(key, method, url, headers) {
    if (!key || !key.trim()) return false;
    if (method === 'OPTIONS') return true;
    if (url === '/actuator/health' || (url || '').startsWith('/actuator/health/')) return true;
    if (!cameFromABrowser(headers)) return true;
    return sameKey(key, headers[KEY_HEADER]);
}

module.exports = { allows, cameFromABrowser, KEY_HEADER };
