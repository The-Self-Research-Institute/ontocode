import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';

const enabled = process.env.RUN_DEMO_NGINX_TEST === 'true';
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim();
const seed = `
import http from 'node:http';
import pg from '/demo/examples/ontology-demo-sandbox/node_modules/pg/lib/index.js';
import { createDemoServer } from '/demo/examples/ontology-demo-sandbox/server.mjs';
import { initializeEditQuota, reserveEdit } from '/demo/examples/ontology-demo-sandbox/edit-quota.mjs';
const pool = new pg.Pool();
await initializeEditQuota(pool);
let accounts = 0;
const request = async (url, options) => {
  const path = url.pathname;
  const json = data => Response.json(data);
  if (path === '/api/auth/signup') { accounts++; return json({}); }
  if (path === '/api/auth/login') return json({jwt:'guest-' + accounts});
  if (path === '/api/workspaces') return json({workspace:{workspaceId:'w' + accounts}});
  if (path.endsWith('/select')) return json({jwt:'workspace-' + accounts});
  if (path === '/api/projects') return json({project:{projectId:'p' + accounts}});
  if (path.endsWith('/files')) return json({fileId:'f' + accounts});
  if (path.includes('/upload-by-file-ref/')) return json({success:true});
  if (path.includes('/status/')) return json({data:{graphReady:true,hierarchyReady:true}});
  if (options.method === 'DELETE' || path === '/api/auth/account/delete') return json({});
  throw Error('Unexpected mocked gateway request ' + path);
};
createDemoServer({
  origin:'http://sandbox.test', gateway:'http://gateway', fixture:Buffer.from('fixture'),
  sameHost:true, request, pause:async()=>{},
  reserveEdit:(visitor,id,hash,now)=>reserveEdit(pool,visitor,id,hash,now),
  downloads:{shape:'',report:'',venues:''}, page:{html:'',css:'',js:''},
}).listen(3002,'0.0.0.0');
http.createServer((req,res)=>res.writeHead(200).end('ok')).listen(80,'0.0.0.0');
`;

test('enforces a persistent 30-edit sandbox limit through Nginx',
  { skip: !enabled && 'Set RUN_DEMO_NGINX_TEST=true to run with local Docker images', timeout: 120_000 },
  async () => {
    const name = 'ontocode-quota-e2e-' + randomUUID().slice(0, 8);
    const database = name + '-db';
    const server = name + '-seed';
    const proxy = name + '-proxy';
    const password = randomUUID().replaceAll('-', '');
    const started = [];
    let networkCreated = false;
    try {
      docker('network', 'create', name);
      networkCreated = true;
      docker('run', '-d', '--rm', '--name', database, '--network', name,
        '--network-alias', 'postgres', '-e', 'POSTGRES_USER=quota_tester',
        '-e', 'POSTGRES_DB=quota_test', '-e', 'POSTGRES_PASSWORD=' + password, 'postgres:19');
      started.push(database);
      let databaseReady = false;
      for (let attempt = 0; attempt < 60; attempt++) {
        try {
          docker('exec', database, 'pg_isready', '-U', 'quota_tester', '-d', 'quota_test');
          databaseReady = true;
          break;
        } catch {
          await wait(500);
        }
      }
      assert.ok(databaseReady, 'PostgreSQL did not become ready');
      const source = fileURLToPath(new URL('.', import.meta.url)).replace(/[\\/]$/, '');
      docker('run', '-d', '--rm', '--name', server, '--network', name,
        '--network-alias', 'demo-seed', '--network-alias', 'gateway', '--user', 'root',
        '-v', source + ':/demo/examples/ontology-demo-sandbox:ro',
        '-e', 'PGHOST=postgres', '-e', 'PGUSER=quota_tester', '-e', 'PGDATABASE=quota_test',
        '-e', 'PGPASSWORD=' + password, '--entrypoint', 'node', 'ontocode-sandbox-demo:local',
        '--input-type=module', '-e', seed);
      started.push(server);
      const config = fileURLToPath(new URL('./nginx.conf', import.meta.url));
      docker('run', '-d', '--rm', '--name', proxy, '--network', name,
        '-p', '127.0.0.1::3000', '-v', config + ':/etc/nginx/conf.d/default.conf:ro',
        'ontocode-sandbox-web:local');
      started.push(proxy);
      const port = /:(\d+)$/.exec(docker('port', proxy, '3000/tcp'))?.[1];
      assert.ok(port, 'Proxy port was not published');
      const root = `http://127.0.0.1:${port}`;
      const ready = async () => {
        for (let attempt = 0; attempt < 60; attempt++) {
          try {
            if ((await fetch(root + '/try/config')).status === 200) return;
          } catch {}
          await wait(250);
        }
        throw Error('Sandbox seed did not become ready');
      };
      await ready();
      const start = cookie => fetch(root + '/try/start', {
        method: 'POST', headers: { Origin: 'http://sandbox.test', 'X-OntoCode-Demo': '1', ...(cookie && { Cookie: cookie }) },
      });
      const cookies = response => response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
      const first = await start();
      assert.equal(first.status, 201);
      const firstCookies = cookies(first);
      const call = (path, cookie, operationId = randomUUID()) => fetch(root + '/try/editor' + path, {
        method: 'POST', headers: { Cookie: cookie, 'X-Demo-Operation-Id': operationId },
      });
      const firstId = randomUUID();
      assert.equal((await call('/api/ontology/mutations/p', firstCookies, firstId)).status, 200);
      assert.equal((await call('/api/ontology/mutations/p', firstCookies, firstId)).status, 409);
      for (let i = 1; i < 30; i++) {
        assert.equal((await call('/api/ontology/mutations/p', firstCookies)).status, 200);
      }
      const limited = await call('/api/ontology/mutations/p', firstCookies);
      assert.equal(limited.status, 429);
      assert.equal(limited.headers.get('X-OntoCode-Demo-Edit-Limit'), '1');
      assert.ok(Number(limited.headers.get('Retry-After')) > 3500);
      assert.equal((await call('/api/ontology/p/health-report', firstCookies)).status, 200);
      assert.equal((await call('/api/ontology/p/undo', firstCookies)).status, 200);
      assert.equal((await call('/api/ontology/p/changes/c/rollback?dryRun=true', firstCookies)).status, 200);
      assert.equal((await call('/api/ontology/p/changes/c/rollback?dryRun=false', firstCookies)).status, 429);
      const reset = await fetch(root + '/try/reset', {
        method: 'POST', headers: { Cookie: firstCookies, Origin: 'http://sandbox.test', 'X-OntoCode-Demo': '1' },
      });
      assert.equal(reset.status, 201);
      const resetCookies = cookies(reset);
      assert.equal((await call('/api/ontology/mutations/p', resetCookies)).status, 429);
      const second = await start();
      assert.equal(second.status, 201);
      assert.equal((await call('/api/ontology/mutations/p', cookies(second))).status, 200);
      docker('restart', server);
      await ready();
      const restarted = await start(resetCookies);
      assert.equal(restarted.status, 201);
      assert.equal((await call('/api/ontology/mutations/p', cookies(restarted))).status, 429);
    } finally {
      for (const container of started.reverse()) docker('stop', container);
      if (networkCreated) docker('network', 'rm', name);
    }
  });
