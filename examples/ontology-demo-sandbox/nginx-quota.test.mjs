import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';

const enabled = process.env.RUN_DEMO_NGINX_TEST === 'true';
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim();
const mock = `
const http = require('http');
http.createServer((req, res) => {
  if (req.url === '/try/check') { res.writeHead(req.headers.cookie ? 204 : 401).end(); return; }
  if (req.url !== '/try/authorize-edit' || !req.headers.cookie) { res.writeHead(401).end(); return; }
  const method = req.headers['x-demo-method'];
  const path = req.headers['x-demo-path'];
  const id = req.headers['x-demo-operation-id'];
  if (method === 'POST' && path === '/api/limited' && id) {
    res.writeHead(403, { 'X-Demo-Reject': 'limited', 'Retry-After': '37' }).end(); return;
  }
  if (method === 'POST' && path === '/api/busy' && id) {
    res.writeHead(403, { 'X-Demo-Reject': 'busy', 'Retry-After': '55' }).end(); return;
  }
  if (method === 'POST' && path === '/api/duplicate' && id) {
    res.writeHead(403, { 'X-Demo-Reject': 'duplicate' }).end(); return;
  }
  if (method === 'POST' && path === '/api/edit' && id) { res.writeHead(204).end(); return; }
  if (method === 'POST' && path === '/api/server-forbidden') { res.writeHead(204).end(); return; }
  if (method === 'POST' && path === '/api/read') { res.writeHead(204).end(); return; }
  res.writeHead(403, { 'X-Demo-Reject': 'unsupported' }).end();
}).listen(3002, '0.0.0.0');
http.createServer((req, res) => {
  if (req.url === '/api/server-forbidden') { res.writeHead(403).end('upstream denied'); return; }
  res.writeHead(200).end(req.method + ' ' + req.url);
}).listen(80, '0.0.0.0');
`;

test('enforces quota decisions through the real sandbox proxy',
  { skip: !enabled && 'Set RUN_DEMO_NGINX_TEST=true to run with local Docker images' },
  async () => {
    const suffix = randomUUID().slice(0, 8);
    const network = 'ontocode-quota-test-' + suffix;
    const mockName = network + '-mock';
    const proxyName = network + '-proxy';
    let networkCreated = false;
    const started = [];
    try {
      docker('network', 'create', network);
      networkCreated = true;
      docker('run', '-d', '--rm', '--name', mockName, '--network', network,
        '--network-alias', 'demo-seed', '--network-alias', 'gateway', '--user', 'root',
        '--entrypoint', 'node', 'ontocode-sandbox-demo:local', '-e', mock);
      started.push(mockName);
      const config = fileURLToPath(new URL('./nginx.conf', import.meta.url));
      docker('run', '-d', '--rm', '--name', proxyName, '--network', network,
        '-p', '127.0.0.1::3000', '-v', config + ':/etc/nginx/conf.d/default.conf:ro',
        'ontocode-sandbox-web:local');
      started.push(proxyName);
      const mapping = docker('port', proxyName, '3000/tcp');
      const port = /:(\d+)$/.exec(mapping)?.[1];
      assert.ok(port, 'Proxy port was not published');
      const root = `http://127.0.0.1:${port}`;
      let ready = false;
      for (let attempt = 0; attempt < 30; attempt++) {
        try {
          await fetch(root + '/try/config');
          ready = true;
          break;
        } catch {
          await wait(100);
        }
      }
      assert.ok(ready, 'Proxy did not become ready');
      const request = (path, headers = {}) => fetch(root + '/try/editor' + path, {
        method: 'POST', headers: { Cookie: 'ontocode_demo=test', ...headers },
      });
      assert.equal((await request('/api/read')).status, 200);
      assert.equal((await request('/api/edit', { 'X-Demo-Operation-Id': randomUUID() })).status, 200);
      const limited = await request('/api/limited', { 'X-Demo-Operation-Id': randomUUID() });
      assert.equal(limited.status, 429);
      assert.equal(limited.headers.get('X-OntoCode-Demo-Edit-Limit'), '1');
      assert.equal(limited.headers.get('Retry-After'), '37');
      const busy = await request('/api/busy', { 'X-Demo-Operation-Id': randomUUID() });
      assert.equal(busy.status, 429);
      assert.equal(busy.headers.get('X-OntoCode-Demo-Busy'), '1');
      assert.equal(busy.headers.get('Retry-After'), '55');
      assert.equal((await request('/api/duplicate', { 'X-Demo-Operation-Id': randomUUID() })).status, 409);
      assert.equal((await request('/api/edit')).status, 403);
      assert.equal((await fetch(root + '/try/editor/api/read', { method: 'POST' })).status, 401);
      const forbidden = await request('/api/server-forbidden');
      assert.equal(forbidden.status, 403);
      assert.equal(await forbidden.text(), 'upstream denied');
      assert.equal((await fetch(root + '/try/authorize-edit')).status, 404);
      assert.equal((await fetch(root + '/_demo_edit_auth')).status, 404);
    } finally {
      for (const name of started.reverse()) docker('stop', name);
      if (networkCreated) docker('network', 'rm', network);
    }
  });
