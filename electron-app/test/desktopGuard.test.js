'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const guard = require('../services/DesktopGuard');
const windowGuards = require('../services/WindowGuards');

const KEY = 'launch-key-123';
const PORTS = [18085, 18083, 18084];
const CHROME = { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/130 Safari/537.36' };

test('the app window with the right key is allowed', () => {
    assert.equal(guard.allows(KEY, 'GET', '/api/projects', { ...CHROME, origin: 'null', 'x-ontocode-desktop-key': KEY }), true);
});

test('a website without the key is refused, including same-origin and old-browser shapes', () => {
    assert.equal(guard.allows(KEY, 'GET', '/api/projects', { ...CHROME, origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' }), false);
    assert.equal(guard.allows(KEY, 'GET', '/api/projects', { ...CHROME, 'sec-fetch-site': 'same-origin' }), false);
    assert.equal(guard.allows(KEY, 'GET', '/api/projects', { ...CHROME }), false);
    assert.equal(guard.allows(KEY, 'POST', '/api/x', { origin: 'https://evil.example' }), false);
});

test('a wrong or empty key is refused', () => {
    assert.equal(guard.allows(KEY, 'GET', '/api/projects', { ...CHROME, 'x-ontocode-desktop-key': 'nope' }), false);
    assert.equal(guard.allows(KEY, 'GET', '/api/projects', { ...CHROME, 'x-ontocode-desktop-key': '' }), false);
});

test('server-to-server calls, preflights and health checks pass without the key', () => {
    assert.equal(guard.allows(KEY, 'GET', '/api/projects', { 'user-agent': 'Java-http-client/25' }), true);
    assert.equal(guard.allows(KEY, 'GET', '/api/projects', { 'user-agent': 'node' }), true);
    assert.equal(guard.allows(KEY, 'GET', '/api/projects', {}), true);
    assert.equal(guard.allows(KEY, 'OPTIONS', '/api/projects', { ...CHROME, origin: 'https://evil.example' }), true);
    assert.equal(guard.allows(KEY, 'GET', '/actuator/health', { ...CHROME, origin: 'null' }), true);
    assert.equal(guard.allows(KEY, 'GET', '/actuator/env', { ...CHROME, origin: 'null' }), false);
});

test('with no key configured nothing is blocked', () => {
    assert.equal(guard.allows('', 'GET', '/api/projects', { ...CHROME, origin: 'https://evil.example' }), true);
});

test('the key is added only to the app window and only for local addresses', () => {
    const base = { requestHeaders: { Accept: '*/*' } };
    const added = windowGuards.withLaunchKey({ ...base, webContentsId: 7, url: 'http://127.0.0.1:18085/api/x' }, 7, KEY, PORTS);
    assert.equal(added['X-Ontocode-Desktop-Key'], KEY);
    assert.equal(added.Accept, '*/*');
    assert.equal(windowGuards.withLaunchKey({ ...base, webContentsId: 7, url: 'ws://127.0.0.1:18085/ws' }, 7, KEY, PORTS)['X-Ontocode-Desktop-Key'], KEY);
    assert.equal(windowGuards.withLaunchKey({ ...base, webContentsId: 8, url: 'http://127.0.0.1:18085/api/x' }, 7, KEY, PORTS)['X-Ontocode-Desktop-Key'], undefined);
    assert.equal(windowGuards.withLaunchKey({ ...base, webContentsId: 7, url: 'http://127.0.0.1:11434/api/chat' }, 7, KEY, PORTS)['X-Ontocode-Desktop-Key'], undefined);
    assert.equal(windowGuards.withLaunchKey({ ...base, webContentsId: 7, url: 'http://localhost:3000/x' }, 7, KEY, PORTS)['X-Ontocode-Desktop-Key'], undefined);
    assert.equal(windowGuards.withLaunchKey({ ...base, webContentsId: 7, url: 'http://127.0.0.1/x' }, 7, KEY, PORTS)['X-Ontocode-Desktop-Key'], undefined);
    assert.equal(windowGuards.withLaunchKey({ ...base, webContentsId: 7, url: 'http://127.0.0.1:18083/x' }, 7, KEY, PORTS)['X-Ontocode-Desktop-Key'], KEY);
    assert.equal(windowGuards.withLaunchKey({ ...base, webContentsId: 7, url: 'http://127.0.0.1:18085/x' }, 7, KEY, [])['X-Ontocode-Desktop-Key'], undefined);
    assert.equal(windowGuards.withLaunchKey({ ...base, webContentsId: 7, url: 'https://example.com/x' }, 7, KEY, PORTS)['X-Ontocode-Desktop-Key'], undefined);
    assert.equal(windowGuards.withLaunchKey({ ...base, webContentsId: 7, url: 'http://127.0.0.1.evil.example/x' }, 7, KEY, PORTS)['X-Ontocode-Desktop-Key'], undefined);
    assert.equal(windowGuards.withLaunchKey({ ...base, webContentsId: 7, url: 'http://127.0.0.1:1/x' }, 7, '', PORTS)['X-Ontocode-Desktop-Key'], undefined);
});

test('navigation stays inside the app and only web or mail links go to the system browser', () => {
    assert.equal(windowGuards.isAppUrl('file:///C:/app/renderer/dist/index.html', null), true);
    assert.equal(windowGuards.isAppUrl('https://example.com', null), false);
    assert.equal(windowGuards.isAppUrl('http://localhost:5173/page', 'http://localhost:5173'), true);
    assert.equal(windowGuards.isAppUrl('http://localhost:9999/page', 'http://localhost:5173'), false);
    assert.equal(windowGuards.isExternalLinkUrl('https://example.com'), true);
    assert.equal(windowGuards.isExternalLinkUrl('mailto:a@b.c'), true);
    assert.equal(windowGuards.isExternalLinkUrl('file:///C:/Windows/win.ini'), false);
    assert.equal(windowGuards.isExternalLinkUrl('javascript:alert(1)'), false);
    assert.equal(windowGuards.isExternalLinkUrl('not a url'), false);
});
