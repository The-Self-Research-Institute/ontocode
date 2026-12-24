import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createDemoServer } from './server.mjs';

for (const sameHost of [false, true]) test(`preloads private copies and resets the current visitor (same host: ${sameHost})`, async t => {
  const calls = [];
  const accounts = [];
  const reservations = [];
  let quotaResult = { status: 'reserved' };
  let currentTime = 0;
  const origin = 'http://localhost:3010';
  const fixture = await readFile(new URL('../../test-data/research-papers-demo.owl', import.meta.url));
  async function request(url, options) {
    const path = url.pathname;
    calls.push({ path, ...options });
    const json = (data, status = 200) => Response.json(data, { status });
    if (path === '/api/auth/signup') {
      const account = JSON.parse(options.body);
      assert.match(account.email, /^guest-[0-9a-f]{8}@demo\.invalid$/);
      accounts.push(account);
      return json({});
    }
    const number = accounts.length;
    if (path === '/api/auth/login') return json({ jwt: 'guest-' + number });
    if (path === '/api/workspaces') return json({ workspace: { workspaceId: 'w' + number } });
    if (path.endsWith('/select')) return json({ jwt: 'workspace-' + number });
    if (path === '/api/projects') {
      assert.equal(JSON.parse(options.body).shareWith, null);
      return json({ project: { projectId: 'p' + number } });
    }
    if (path.endsWith('/files')) {
      const file = options.body.get('file');
      assert.equal(file.name, 'Research Papers.owl');
      assert.match(await file.text(), /owl:Ontology/);
      return json({ fileId: 'f' + number });
    }
    if (path.includes('/upload-by-file-ref/')) {
      assert.equal(path, '/api/ontology/upload-by-file-ref/p' + number + '--f' + number);
      assert.equal(url.searchParams.get('parentProjectId'), 'p' + number);
      return json({ success: true });
    }
    if (path.includes('/status/')) {
      const polls = calls.filter(call => call.path === path).length;
      return polls === 1 ? json({}, 404)
        : json({ data: { graphReady: true, hierarchyReady: polls >= 3 } });
    }
    if (options.method === 'DELETE' || path === '/api/auth/account/delete') return json({});
    throw Error('Unexpected request ' + path);
  }

  const server = createDemoServer({
    gateway: 'http://gateway.test', origin, fixture, sameHost, request, pause: async () => {}, now: () => currentTime,
    reserveEdit: async (...args) => { reservations.push(args); return quotaResult; },
    downloads: { shape: 'sample shape', report: 'sample report', venues: 'sample venues' },
    page: { html: await readFile(new URL('./page/index.html', import.meta.url), 'utf8'), css: 'css', js: 'js', clips: { 'entities.webm': Buffer.from('clip') } },
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const root = 'http://127.0.0.1:' + server.address().port;
  const start = (path = '/try/start', cookie) => fetch(root + path, {
    method: 'POST', headers: { Origin: origin, 'X-OntoCode-Demo': '1', ...(cookie && { Cookie: cookie }) },
  });
  const check = cookie => fetch(root + '/try/check', { headers: { Cookie: cookie } });
  const authorize = (cookie, method, path, operationId = randomUUID()) => fetch(root + '/try/authorize-edit', {
    headers: { Cookie: cookie, 'X-Demo-Method': method, 'X-Demo-Path': path, 'X-Demo-Operation-Id': operationId },
  });
  const getCookie = response => response.headers.get('Set-Cookie').split(';')[0];

  const docs = await fetch(root + '/try/');
  assert.deepEqual(await (await fetch(root + '/try/config')).json(), {
    editorPrefix: sameHost ? '/try/editor' : '',
    storagePrefix: sameHost ? 'ontocode.demo.' : '',
  });
  assert.equal(docs.headers.get('Content-Type'), 'text/html; charset=utf-8');
  const docsPage = await docs.text();
  for (const tab of ['CodeView', 'Graph', 'SWRL', 'Entities']) assert.match(docsPage, new RegExp('data-tab="' + tab + '"'));
  for (const id of ['code-view', 'graph', 'swrl', 'entities', 'merge', 'import', 'shacl', 'reasoner']) {
    assert.match(docsPage, new RegExp('id="' + id + '"'));
  }
  assert.equal((docsPage.match(/<script/gi) || []).length, 1);
  assert.ok(docsPage.includes('<script src="/try/docs.js" defer></script>'));
  assert.equal((await fetch(root + '/try/docs.js')).headers.get('Content-Type'), 'text/javascript; charset=utf-8');
  assert.equal((await fetch(root + '/try/docs.css')).headers.get('Content-Type'), 'text/css; charset=utf-8');
  const clip = await fetch(root + '/try/clips/entities.webm');
  assert.equal(clip.headers.get('Content-Type'), 'video/webm');
  assert.equal(await clip.text(), 'clip');
  assert.equal((await fetch(root + '/try/clips/missing.webm')).status, 404);
  assert.equal((await fetch(root + '/try/bella.jpg')).status, 404);
  const report = await fetch(root + '/try/validation-report.ttl');
  assert.equal(report.headers.get('Content-Type'), 'text/turtle; charset=utf-8');
  assert.equal(await report.text(), 'sample report');
  assert.equal(accounts.length, 0);
  assert.equal((await fetch(root + '/try/start', { method: 'POST' })).status, 403);
  assert.equal((await fetch(root + '/try/start', {
    method: 'POST', headers: { Origin: 'https://other.example', 'X-OntoCode-Demo': '1' },
  })).status, 403);
  assert.equal((await check('ontocode_demo=forged')).status, 401);

  const first = await start();
  assert.equal(first.status, 201);
  assert.match(first.headers.get('Set-Cookie'), /HttpOnly; SameSite=Strict/);
  assert.match(first.headers.get('Set-Cookie'), sameHost ? /Path=\/try\// : /Path=\/;/);
  const firstCookie = getCookie(first);
  const firstSession = await first.json();
  assert.equal(firstSession.path, (sameHost ? '/try/editor' : '') + '/projects/Research%20Papers/files/Research%20Papers.owl');
  assert.equal(firstSession.remainingMs, 1800000);
  assert.equal((await check(firstCookie)).status, 204);
  assert.equal((await authorize('ontocode_demo=forged', 'POST', '/api/ontology/mutations/p')).status, 401);
  assert.equal((await authorize(firstCookie, 'POST', '/api/ontology/p/health-report')).status, 204);
  assert.equal(reservations.length, 0);
  assert.equal((await authorize(firstCookie, 'POST', '/api/ontology/p/unknown')).status, 403);
  assert.equal((await authorize(firstCookie, 'POST', '/api/ontology/mutations/p', 'invalid')).status, 403);
  const operationId = randomUUID();
  assert.equal((await authorize(firstCookie, 'POST', '/api/ontology/mutations/p', operationId)).status, 204);
  assert.equal(reservations.length, 1);
  assert.equal(reservations[0][1], operationId);
  assert.match(reservations[0][2], /^[0-9a-f]{64}$/);
  const firstVisitor = reservations[0][0];
  quotaResult = { status: 'limited', retryAfterSeconds: 42 };
  const limited = await authorize(firstCookie, 'POST', '/api/ontology/mutations/p');
  assert.equal(limited.status, 403);
  assert.equal(limited.headers.get('X-Demo-Reject'), 'limited');
  assert.equal(limited.headers.get('Retry-After'), '42');
  quotaResult = { status: 'reserved' };
  reservations.length = 1;
  currentTime = 1000;
  const reused = await start('/try/start', firstCookie);
  assert.equal(reused.status, 200);
  assert.equal((await reused.json()).remainingMs, firstSession.remainingMs - 1000);
  assert.equal(accounts.length, 1);
  assert.equal(calls.filter(call => call.path.startsWith('/api/ontology/status/')).length, 3);

  const second = await start();
  if (process.env.DEMO_SINGLE_GUEST === 'true') {
    assert.equal(second.status, 503);
    assert.equal(accounts.length, 1);
    const reset = await start('/try/reset', firstCookie);
    assert.equal(reset.status, 201);
    assert.equal((await authorize(getCookie(reset), 'POST', '/api/ontology/mutations/p')).status, 204);
    assert.equal(reservations[1][0], firstVisitor);
    assert.equal((await check(firstCookie)).status, 401);
    return;
  }
  assert.equal(second.status, 201);
  const secondCookie = getCookie(second);
  assert.notEqual(secondCookie, firstCookie);
  assert.notEqual((await second.json()).token, firstSession.token);

  const reset = await start('/try/reset', firstCookie);
  assert.equal(reset.status, 201);
  assert.equal((await authorize(getCookie(reset), 'POST', '/api/ontology/mutations/p')).status, 204);
  assert.equal(reservations[1][0], firstVisitor);
  assert.equal((await check(firstCookie)).status, 401);
  assert.equal((await check(secondCookie)).status, 204);
  const deletions = calls.filter(call => call.method === 'DELETE');
  assert.deepEqual(deletions.map(call => [call.path, call.headers.Authorization]),
    [['/api/projects/p1', 'Bearer workspace-1']]);

  currentTime += (await reset.json()).remainingMs;
  assert.equal((await check(getCookie(reset))).status, 401);
});
