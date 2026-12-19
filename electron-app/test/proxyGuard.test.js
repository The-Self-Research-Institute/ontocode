'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const net = require('node:net');

const KEY = 'proxy-test-key';
const managerPath = require.resolve('../services/ServiceManager');
require.cache[managerPath] = {
    id: managerPath, filename: managerPath, loaded: true,
    exports: {
        DESKTOP_LAUNCH_KEY: KEY,
        noteActivity() {}, beginRequest() {}, endRequest() {},
        resumeAfterIdle: async () => {}, ensureSwrl: async () => {},
    },
};
const proxy = require('../services/ProxyServer');

function freePort() {
    return new Promise((resolve) => {
        const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
    });
}

function call(port, { method = 'GET', path = '/api/x', headers = {} } = {}) {
    return new Promise((resolve, reject) => {
        const req = http.request({ host: '127.0.0.1', port, method, path, headers }, (res) => {
            let body = '';
            res.on('data', (c) => { body += c; });
            res.on('end', () => resolve({ status: res.statusCode, body, headers: res.headers }));
        });
        req.on('error', reject);
        req.end();
    });
}

function upgrade(port, headers) {
    return new Promise((resolve) => {
        const socket = net.connect(port, '127.0.0.1', () => {
            const lines = ['GET /ws HTTP/1.1', `Host: 127.0.0.1:${port}`, 'Upgrade: websocket', 'Connection: Upgrade',
                'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==', 'Sec-WebSocket-Version: 13',
                ...Object.entries(headers).map(([k, v]) => `${k}: ${v}`), '', ''];
            socket.write(lines.join('\r\n'));
        });
        let data = '';
        socket.on('data', (c) => { data += c; if (data.includes('\r\n')) { socket.destroy(); resolve(data.split('\r\n')[0]); } });
        socket.on('close', () => resolve(data.split('\r\n')[0]));
        socket.on('error', () => resolve('error'));
    });
}

test('the routing proxy only answers the app window for browser requests', async (t) => {
    const seen = [];
    const backend = http.createServer((req, res) => { seen.push(req.url); res.end('backend'); });
    backend.on('upgrade', (req, socket) => { seen.push('upgrade'); socket.end('HTTP/1.1 101 Switching Protocols\r\n\r\n'); });
    const backendPort = await new Promise((r) => backend.listen(0, '127.0.0.1', () => r(backend.address().port)));
    const proxyPort = await freePort();
    await proxy.start(backendPort, await freePort(), proxyPort);
    t.after(async () => { await proxy.stop(); backend.close(); });
    const browser = { 'User-Agent': 'Mozilla/5.0 Chrome/130', Origin: 'https://evil.example' };

    const refused = await call(proxyPort, { headers: browser });
    assert.equal(refused.status, 403);
    assert.deepEqual(seen, []);

    const allowed = await call(proxyPort, { headers: { ...browser, Origin: 'null', 'X-Ontocode-Desktop-Key': KEY } });
    assert.equal(allowed.status, 200);
    assert.equal(allowed.body, 'backend');

    const serverToServer = await call(proxyPort, { headers: { 'User-Agent': 'Java-http-client/25' } });
    assert.equal(serverToServer.status, 200);

    const preflight = await call(proxyPort, { method: 'OPTIONS', headers: {
        ...browser, 'Access-Control-Request-Headers': 'authorization,content-type,x-ontocode-user-id',
        'Access-Control-Request-Private-Network': 'true' } });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers['access-control-allow-headers'], 'authorization,content-type,x-ontocode-user-id');
    assert.equal(preflight.headers['access-control-allow-private-network'], 'true');

    assert.match(await upgrade(proxyPort, browser), /403/);
    assert.match(await upgrade(proxyPort, { ...browser, 'X-Ontocode-Desktop-Key': KEY }), /101/);
});
