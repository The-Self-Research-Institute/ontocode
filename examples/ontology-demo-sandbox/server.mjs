import { createHash, randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';
import { classifyEditRequest } from './edit-routes.mjs';

const projectName = 'Research Papers';
const fileName = 'Research Papers.owl';
const lifetime = 1800;
const maxSessions = process.env.DEMO_SINGLE_GUEST === 'true' ? 1 : 12;
const filePath = '/projects/' + encodeURIComponent(projectName) + '/files/' + encodeURIComponent(fileName);

export function createDemoServer({ gateway, origin, fixture, downloads, page, reserveEdit, sameHost = false, request = fetch, pause = wait, now = Date.now }) {
  if (typeof reserveEdit !== 'function') throw Error('A persistent edit quota is required.');
  const guests = new Map();
  const secure = origin.startsWith('https:') ? '; Secure' : '';
  const editorPrefix = sameHost ? '/try/editor' : '';
  const storagePrefix = sameHost ? 'ontocode.demo.' : '';
  const pageAssets = new Map([
    ['/try/', ['text/html; charset=utf-8', page.html]],
    ['/try/docs.css', ['text/css; charset=utf-8', page.css]],
    ['/try/docs.js', ['text/javascript; charset=utf-8', page.js]],
    ['/try/paper-shape.ttl', ['text/turtle; charset=utf-8', downloads.shape]],
    ['/try/validation-report.ttl', ['text/turtle; charset=utf-8', downloads.report]],
    ['/try/conference-venues.owl', ['application/rdf+xml; charset=utf-8', downloads.venues]],
  ]);
  for (const [name, body] of Object.entries(page.clips ?? {})) pageAssets.set('/try/clips/' + name, ['video/webm', body]);
  async function api(path, { method = 'POST', token, body, allowMissing = false } = {}) {
    const headers = token ? { Authorization: 'Bearer ' + token } : {};
    if (body && !(body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(body);
    }
    const response = await request(new URL(path, gateway), {
      method, headers, body, redirect: 'error', signal: AbortSignal.timeout(20_000),
    });
    if (response.status === 404 && allowMissing) return {};
    if (!response.ok) throw Error(method + ' ' + path + ' returned ' + response.status);
    return response.status === 204 ? {} : response.json();
  }

  async function retire(id, guest) {
    if (guest.cleaning) return;
    guest.cleaning = true;
    guest.expires = 0;
    if (!guest.token) {
      guests.delete(id);
      return;
    }
    try {
      if (guest.projectId) {
        await api('/api/projects/' + guest.projectId, { method: 'DELETE', token: guest.token });
        guest.projectId = null;
      }
      await api('/api/auth/account/delete', { token: guest.token });
      guests.delete(id);
    } catch (error) {
      guest.cleaning = false;
      console.warn('Demo cleanup:', error.message);
    }
  }

  async function prepare(id, guest) {
    const username = 'guest-' + id.slice(0, 8);
    const password = 'Demo9!' + randomUUID();
    await api('/api/auth/signup', { body: { username, email: username + '@demo.invalid', password } });
    const login = await api('/api/auth/login', { body: { username, password } });
    guest.token = required(login.jwt, 'guest token');
    const workspace = await api('/api/workspaces', {
      token: guest.token, body: { name: 'My Private Workspace' },
    });
    const workspaceId = required(workspace.workspace?.workspaceId, 'workspace ID');
    const selected = await api('/api/workspaces/' + workspaceId + '/select', { token: guest.token });
    guest.token = required(selected.jwt, 'workspace token');
    const project = await api('/api/projects', {
      token: guest.token, body: { workspaceId, name: projectName, shareWith: null },
    });
    guest.projectId = required(project.project?.projectId, 'project ID');
    const form = new FormData();
    form.append('file', new Blob([fixture], { type: 'application/rdf+xml' }), fileName);
    form.set('fileName', fileName);
    form.set('fileType', 'application/rdf+xml');
    const upload = await api('/api/projects/' + guest.projectId + '/files', { token: guest.token, body: form });
    const fileId = required(upload.fileId, 'file ID');
    const graphId = encodeURIComponent(guest.projectId + '--' + fileId);
    const params = new URLSearchParams({ fileId, workspaceId, parentProjectId: guest.projectId });
    const imported = await api('/api/ontology/upload-by-file-ref/' + graphId + '?' + params, { token: guest.token });
    if (!imported.success) throw Error('Demo import was rejected.');
    for (let attempt = 0; attempt < 45; attempt++) {
      const { data: status = {} } = await api('/api/ontology/status/' + graphId, {
        method: 'GET', token: guest.token, allowMissing: true,
      });
      if (status.graphReady && status.hierarchyReady) return;
      if (['ERROR', 'FAILED'].includes(status.status)) break;
      await pause(1000);
    }
    throw Error('Demo ontology did not become ready.');
  }

  const server = createServer(async (req, res) => {
    const id = req.headers.cookie?.match(/(?:^|;\s*)ontocode_demo=([0-9a-f-]{36})(?:;|$)/)?.[1];
    const found = guests.get(id);
    const active = found?.expires > now() ? found : undefined;
    res.setHeader('Cache-Control', 'no-store');
    if (req.url === '/try/check') {
      res.writeHead(active ? 204 : 401).end();
      return;
    }
    if (req.url === '/try/authorize-edit') {
      if (!active) {
        res.writeHead(401).end();
        return;
      }
      const method = req.headers['x-demo-method'];
      const path = req.headers['x-demo-path'];
      const classification = classifyEditRequest(method, path, req.headers['x-demo-query']);
      if (classification === 'read') {
        res.writeHead(204).end();
        return;
      }
      if (classification !== 'edit') {
        res.writeHead(403, { 'X-Demo-Reject': 'unsupported' }).end();
        return;
      }
      const operationId = req.headers['x-demo-operation-id'];
      if (typeof operationId !== 'string' ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(operationId)) {
        res.writeHead(403, { 'X-Demo-Reject': 'invalid-operation' }).end();
        return;
      }
      const fingerprint = createHash('sha256').update(method + '\0' + path).digest('hex');
      try {
        const result = await reserveEdit(active.visitorId, operationId, fingerprint, now());
        if (result.status === 'reserved') {
          res.writeHead(204).end();
        } else {
          res.writeHead(403, {
            'X-Demo-Reject': result.status,
            ...(result.retryAfterSeconds && { 'Retry-After': String(result.retryAfterSeconds) }),
          }).end();
        }
      } catch (error) {
        console.error('Demo edit quota unavailable:', error.message);
        res.writeHead(503).end();
      }
      return;
    }
    if (req.method === 'GET' && req.url === '/try/config') {
      reply(res, 200, { editorPrefix, storagePrefix });
      return;
    }
    if (req.method === 'GET' && pageAssets.has(req.url)) {
      const [type, body] = pageAssets.get(req.url);
      res.writeHead(200, { 'Content-Type': type }).end(body);
      return;
    }
    const reset = req.url === '/try/reset';
    if ((!reset && req.url !== '/try/start') || req.method !== 'POST') {
      reply(res, 404, { error: 'Page not found.' });
      return;
    }
    if (req.headers.origin !== origin || req.headers['x-ontocode-demo'] !== '1') {
      reply(res, 403, { error: 'Open this page from its own address.' });
      return;
    }
    if (active && !reset) {
      reply(res, 200, { token: active.token, path: editorPrefix + filePath, remainingMs: active.expires - now() });
      return;
    }
    if (active) await retire(id, active);
    if (guests.size >= maxSessions) {
      const soonest = Math.min(...[...guests.values()].map(other => other.expires ?? now() + 60_000));
      const minutes = Math.max(1, Math.ceil((soonest - now()) / 60_000));
      reply(res, 503, { error: 'All private copies are in use. A place frees up in about ' + minutes + (minutes === 1 ? ' minute.' : ' minutes.') });
      return;
    }
    const guestId = randomUUID();
    const visitorCookie = req.headers.cookie?.match(/(?:^|;\s*)ontocode_demo_visitor=([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})(?:;|$)/i)?.[1];
    const guest = { visitorId: active?.visitorId || visitorCookie || randomUUID() };
    guests.set(guestId, guest);
    try {
      await prepare(guestId, guest);
      guest.expires = now() + lifetime * 1000;
      const cookiePath = sameHost ? '/try/' : '/';
      res.setHeader('Set-Cookie', [
        'ontocode_demo=' + guestId + '; Path=' + cookiePath + '; HttpOnly; SameSite=Strict; Max-Age=' + lifetime + secure,
        'ontocode_demo_visitor=' + guest.visitorId + '; Path=' + cookiePath + '; HttpOnly; SameSite=Strict; Max-Age=604800' + secure,
      ]);
      reply(res, 201, { token: guest.token, path: editorPrefix + filePath, remainingMs: lifetime * 1000 });
    } catch (error) {
      console.warn('Demo setup:', error.message);
      await retire(guestId, guest);
      reply(res, 503, { error: 'The ontology could not be prepared. Try again shortly.' });
    }
  });
  const cleanup = setInterval(() => {
    for (const [id, guest] of guests) {
      if (guest.expires !== undefined && guest.expires <= now()) void retire(id, guest);
    }
  }, 30_000);
  cleanup.unref();
  server.once('close', () => clearInterval(cleanup));
  return server;
}

function required(value, label) {
  if (typeof value !== 'string' || !value) throw Error('Missing ' + label);
  return value;
}

function reply(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(data));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { default: pg } = await import('pg');
  const { initializeEditQuota, reserveEdit } = await import('./edit-quota.mjs');
  const pool = new pg.Pool();
  await initializeEditQuota(pool);
  const origin = new URL(process.env.DEMO_ORIGIN).origin;
  const editorPrefix = process.env.DEMO_EDITOR_PREFIX || '';
  if (editorPrefix && editorPrefix !== '/try/editor') throw Error('Unsupported demo editor prefix.');
  const [fixture, shape, report, venues] = await Promise.all([
    readFile('/opt/demo-health-report/research-papers-demo.owl'),
    readFile('/opt/demo-health-report/paper-shape.ttl'),
    readFile('/opt/demo-health-report/validation-report.ttl'),
    readFile('/opt/demo-health-report/conference-venues.owl'),
  ]);
  const [html, css, js] = await Promise.all(['index.html', 'docs.css', 'docs.js'].map(name =>
    readFile(new URL('./page/' + name, import.meta.url), 'utf8')));
  const clipDir = new URL('./page/clips/', import.meta.url);
  const names = (await readdir(clipDir).catch(() => [])).filter(name => name.endsWith('.webm'));
  const clips = Object.fromEntries(await Promise.all(names.map(async name => [name, await readFile(new URL(name, clipDir))])));
  createDemoServer({ origin, fixture, gateway: 'http://gateway:80', sameHost: editorPrefix === '/try/editor',
    reserveEdit: (visitorId, operationId, fingerprint, at) => reserveEdit(pool, visitorId, operationId, fingerprint, at),
    downloads: { shape, report, venues }, page: { html, css, js, clips } })
    .listen(3002, '0.0.0.0');
}
