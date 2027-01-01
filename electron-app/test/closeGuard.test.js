'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createCloseGuard, EXIT } = require('../services/CloseGuard');
const { allows } = require('../services/DesktopGuard');

const KEY = 'launch-key';

async function backend(t, { draft = { hasDraft: true }, saveStatus = 200 } = {}) {
    const seen = [];
    const server = http.createServer((req, res) => {
        if (!allows(KEY, req.method, req.url, req.headers)) {
            res.writeHead(403).end('{"error":"Only the OntoCode window may use this local service."}');
            return;
        }
        seen.push(`${req.method} ${req.url}`);
        res.writeHead(req.method === 'POST' ? saveStatus : 200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(req.method === 'POST' ? { saved: saveStatus === 200, hasDraft: saveStatus !== 200, ...(saveStatus === 200 ? {} : { error: 'disk full' }) } : draft));
    });
    await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
    t.after(() => { server.closeAllConnections(); server.close(); });
    return { seen, url: `http://127.0.0.1:${server.address().port}` };
}

function guardFor(url, { project = 'p--1', answers = [] } = {}) {
    const questions = [];
    const guard = createCloseGuard({
        baseUrl: () => url,
        key: KEY,
        openProject: async () => project,
        ask: async (question) => { questions.push(question); return answers.shift(); },
        log: () => {},
    });
    return { guard, questions };
}

test('unsaved work is noticed through the guarded local service and the user is asked', async (t) => {
    const { url, seen } = await backend(t);
    const { guard, questions } = guardFor(url, { answers: [EXIT.CANCEL] });
    assert.equal(await guard.mayClose(), false);
    assert.equal(questions.length, 1);
    assert.equal(questions[0].message, 'You have unsaved changes');
    assert.deepEqual(questions[0].buttons, ['Save and Exit', 'Exit Without Saving', 'Cancel']);
    assert.deepEqual(seen, ['GET /api/desktop/draft-status/p--1']);
});

test('Save and Exit saves before the window may close', async (t) => {
    const { url, seen } = await backend(t);
    const { guard } = guardFor(url, { answers: [EXIT.SAVE] });
    assert.equal(await guard.mayClose(), true);
    assert.equal(seen.at(-1), 'POST /api/desktop/save/p--1');
});

test('Exit Without Saving closes and saves nothing', async (t) => {
    const { url, seen } = await backend(t);
    const { guard } = guardFor(url, { answers: [EXIT.DISCARD] });
    assert.equal(await guard.mayClose(), true);
    assert.ok(!seen.some((line) => line.startsWith('POST')));
});

test('a failed save is reported and the user decides whether to stay', async (t) => {
    const { url } = await backend(t, { saveStatus: 500 });
    const staying = guardFor(url, { answers: [EXIT.SAVE, EXIT.CANCEL] });
    assert.equal(await staying.guard.mayClose(), false);
    assert.equal(staying.questions[1].message, 'Your changes could not be saved');
    assert.match(staying.questions[1].detail, /disk full/);
    const leaving = guardFor(url, { answers: [EXIT.SAVE, EXIT.DISCARD] });
    assert.equal(await leaving.guard.mayClose(), true);
});

test('the recovery promise is not made when the recovery copy failed', async (t) => {
    const { url } = await backend(t, { draft: { hasDraft: true, saveError: 'disk full' } });
    const { guard, questions } = guardFor(url, { answers: [EXIT.CANCEL] });
    await guard.mayClose();
    assert.doesNotMatch(questions[0].detail, /recovered next time/);
    assert.match(questions[0].detail, /disk full/);
});

test('nothing is asked without unsaved work or without an open project', async (t) => {
    const { url, seen } = await backend(t, { draft: { hasDraft: false } });
    const clean = guardFor(url);
    assert.equal(await clean.guard.mayClose(), true);
    const closed = guardFor(url, { project: null });
    assert.equal(await closed.guard.mayClose(), true);
    assert.equal(clean.questions.length + closed.questions.length, 0);
    assert.equal(seen.length, 1);
});

test('an unreachable or silent service never traps the user in the app', async (t) => {
    const gone = guardFor('http://127.0.0.1:1');
    assert.equal(await gone.guard.mayClose(), true);
    const server = http.createServer(() => {});
    await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
    t.after(() => { server.closeAllConnections(); server.close(); });
    const silent = createCloseGuard({
        baseUrl: () => `http://127.0.0.1:${server.address().port}`, key: KEY, statusTimeoutMs: 150,
        openProject: async () => 'p--1', ask: async () => assert.fail('must not ask'), log: () => {},
    });
    assert.equal(await silent.mayClose(), true);
});

test('closing twice asks once, and a yes is remembered for the quit that follows', async (t) => {
    const { url } = await backend(t);
    const { guard, questions } = guardFor(url, { answers: [EXIT.DISCARD] });
    assert.equal(guard.isConfirmed(), false);
    assert.deepEqual(await Promise.all([guard.mayClose(), guard.mayClose()]), [true, true]);
    assert.equal(guard.isConfirmed(), true);
    assert.equal(await guard.mayClose(), true);
    assert.equal(questions.length, 1);
});

test('after Cancel the next attempt asks again', async (t) => {
    const { url } = await backend(t);
    const { guard, questions } = guardFor(url, { answers: [EXIT.CANCEL, EXIT.DISCARD] });
    assert.equal(await guard.mayClose(), false);
    assert.equal(guard.isConfirmed(), false);
    assert.equal(await guard.mayClose(), true);
    assert.equal(questions.length, 2);
});
