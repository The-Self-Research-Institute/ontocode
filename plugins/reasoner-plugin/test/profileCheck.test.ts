import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cancelProfileJob, coverageNote, finishedLine, fixHint, groupViolations, incompleteNote, parseReport, parseSubmitted, reasonerHint, resultTitle, runProfileCheck,
  scopeLine, shortName, sizeLine, truncationLine,
} from '../src/profileCheck.ts';

const profile = (over: Record<string, unknown> = {}) => ({
  profile: 'EL', name: 'OWL 2 EL', state: 'conforms', violationCount: 0, truncated: false, violations: [], ...over,
});
const report = (over: Record<string, unknown> = {}) => ({
  complete: true, incompleteReasons: [], axiomCount: 12, scope: 'saved', ontologyRevision: 7,
  profiles: [profile()], ...over,
});

test('parseReport keeps the four fields the screen needs', () => {
  const r = parseReport(report({ profiles: [profile({ state: 'violates', violationCount: 2, violations: [
    { kind: 'UseOfIllegalClassExpression', message: 'bad', axiom: 'SubClassOf(a b)', entityIri: 'http://x/y#A' }] })] }));
  assert.equal(r.profiles[0].state, 'violates');
  assert.equal(r.profiles[0].violations[0].entityIri, 'http://x/y#A');
  assert.equal(r.ontologyRevision, 7);
  assert.equal(r.complete, true);
});

test('an unknown state is treated as not final, never as fitting', () => {
  assert.equal(parseReport(report({ profiles: [profile({ state: 'conformant' })] })).profiles[0].state, 'indeterminate');
  assert.equal(parseReport(report({ profiles: [profile({ state: undefined })] })).profiles[0].state, 'indeterminate');
});

test('a missing complete flag is treated as incomplete', () => {
  assert.equal(parseReport({ profiles: [profile()] }).complete, false);
});

test('a body without profiles is rejected', () => {
  assert.throws(() => parseReport({}), /unexpected answer/);
  assert.throws(() => parseReport(null), /unexpected answer/);
  assert.throws(() => parseReport({ profiles: 'x' }), /unexpected answer/);
});

test('titles are plain words and count problems', () => {
  assert.equal(resultTitle(parseReport(report()).profiles[0]), 'Fits');
  assert.equal(resultTitle(parseReport(report({ profiles: [profile({ state: 'violates', violationCount: 1 })] })).profiles[0]), 'Does not fit (1 problem)');
  assert.equal(resultTitle(parseReport(report({ profiles: [profile({ state: 'violates', violationCount: 5 })] })).profiles[0]), 'Does not fit (5 problems)');
  assert.equal(resultTitle(parseReport(report({ profiles: [profile({ state: 'indeterminate' })] })).profiles[0]), 'Not final');
});

test('scope line names the revision or the draft', () => {
  assert.equal(scopeLine(parseReport(report())), 'Checked the saved version (revision 7).');
  assert.equal(scopeLine(parseReport(report({ ontologyRevision: undefined }))), 'Checked the saved version.');
  assert.equal(scopeLine(parseReport(report({ scope: 'draft' }))), 'Checked your draft (unsaved changes).');
});

test('truncation line only appears when the list was cut', () => {
  const cut = parseReport(report({ profiles: [profile({ state: 'violates', violationCount: 500, truncated: true,
    violations: [{ message: 'a' }, { message: 'b' }] })] })).profiles[0];
  assert.equal(truncationLine(cut), 'Showing the first 2 of 500.');
  assert.equal(truncationLine(parseReport(report()).profiles[0]), null);
});

test('short names handle hash, slash and missing entities', () => {
  assert.equal(shortName('http://x.org/onto#Pizza'), 'Pizza');
  assert.equal(shortName('http://x.org/onto/Pizza'), 'Pizza');
  assert.equal(shortName(null), 'Whole ontology');
  assert.equal(shortName('http://x.org/onto#'), 'http://x.org/onto#');
});

test('incomplete note appears only for incomplete reports', () => {
  assert.equal(incompleteNote(parseReport(report())), null);
  assert.match(incompleteNote(parseReport(report({ complete: false })))!, /not final/);
});

test('parseSubmitted accepts an inline result or a job id and refuses anything else', () => {
  assert.equal(parseSubmitted({ async: false, result: report() }).kind, 'inline');
  assert.deepEqual(parseSubmitted({ async: true, jobId: 'j1' }), { kind: 'job', jobId: 'j1' });
  assert.deepEqual(parseSubmitted({ taskId: 't1' }), { kind: 'job', jobId: 't1' });
  assert.throws(() => parseSubmitted({}), /could not be started/);
  assert.throws(() => parseSubmitted(null), /could not be started/);
});

const res = (status: number, body: unknown) => ({
  ok: status >= 200 && status < 300, status, json: async () => body,
}) as unknown as Response;

const poll = async <T>(_id: string, check: () => Promise<T | undefined>): Promise<T> => {
  for (let i = 0; i < 5; i++) {
    const v = await check();
    if (v !== undefined) return v;
  }
  throw new Error('still running');
};

test('inline answer is returned without polling and the draft owner is sent', async () => {
  const calls: Array<{ url: string; body?: string }> = [];
  const out = await runProfileCheck({
    fetch: async (url, init) => { calls.push({ url, body: init?.body as string }); return res(200, { async: false, result: report() }); },
    poll,
  }, 'http://h/', 'proj 1', 'user-9');
  assert.equal(out.profiles.length, 1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'http://h/plugin-service/api/reasoner/proj%201/owl-profile');
  assert.equal(calls[0].body, JSON.stringify({ userId: 'user-9' }));
});

test('a saved check sends no user id', async () => {
  let body = '';
  await runProfileCheck({ fetch: async (_u, init) => { body = init?.body as string; return res(200, { async: false, result: report() }); }, poll }, 'http://h', 'p');
  assert.equal(body, '{}');
});

test('a worker job is polled until completed and parsed', async () => {
  const states = [{ status: 'QUEUED' }, { status: 'PROCESSING' }, { status: 'COMPLETED', ...report() }];
  let i = 0;
  const urls: string[] = [];
  const out = await runProfileCheck({
    fetch: async (url) => { urls.push(url); return url.endsWith('/owl-profile') ? res(202, { async: true, jobId: 'j/1' }) : res(200, states[i++]); },
    poll,
  }, 'http://h', 'p');
  assert.equal(out.complete, true);
  assert.equal(urls[1], 'http://h/api/dl-query/jobs/j%2F1');
  assert.equal(i, 3);
});

test('a failed job surfaces its message', async () => {
  await assert.rejects(runProfileCheck({
    fetch: async (url) => url.endsWith('/owl-profile') ? res(202, { jobId: 'j' }) : res(200, { status: 'FAILED', error: 'Out of memory' }),
    poll,
  }, 'http://h', 'p'), /Out of memory/);
});

test('busy and refusal responses show the server message', async () => {
  await assert.rejects(runProfileCheck({ fetch: async () => res(429, { error: 'Queue full' }), poll }, 'http://h', 'p'), /Queue full/);
  await assert.rejects(runProfileCheck({ fetch: async () => res(403, {}), poll }, 'http://h', 'p'), /failed \(403\)/);
});

test('a polling error response is reported', async () => {
  await assert.rejects(runProfileCheck({
    fetch: async (url) => url.endsWith('/owl-profile') ? res(202, { jobId: 'j' }) : res(404, { error: 'Job not found' }),
    poll,
  }, 'http://h', 'p'), /Job not found/);
});


test('Stop sends a DELETE for the job, and sending it twice is harmless', async () => {
  const calls: Array<{ url: string; method?: string }> = [];
  const fakeFetch = async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method });
    return new Response('{}', { status: 200 });
  };
  await cancelProfileJob(fakeFetch, 'http://h/api/dl-query/jobs/j1');
  await cancelProfileJob(fakeFetch, 'http://h/api/dl-query/jobs/j1');
  assert.deepEqual(calls, [
    { url: 'http://h/api/dl-query/jobs/j1', method: 'DELETE' },
    { url: 'http://h/api/dl-query/jobs/j1', method: 'DELETE' },
  ]);
});

test('a failing cancel request never throws into the screen', async () => {
  await cancelProfileJob(async () => { throw new Error('offline'); }, 'http://h/api/dl-query/jobs/j1');
});

test('runProfileCheck tells the caller the job address as soon as the job exists', async () => {
  let announced = '';
  const fakeFetch = async (url: string) => url.endsWith('/owl-profile')
    ? new Response(JSON.stringify({ async: true, jobId: 'j7' }), { status: 202 })
    : new Response(JSON.stringify({ status: 'COMPLETED', ...report() }), { status: 200 });
  const poll = async <T,>(_id: string, check: () => Promise<T | undefined>) => (await check()) as T;
  await runProfileCheck({ fetch: fakeFetch, poll, onJob: (u) => { announced = u; } }, 'http://h', 'P1');
  assert.equal(announced, 'http://h/api/dl-query/jobs/j7');
});

test('a profile cut short on a fully read ontology is Not checked, and the note says finished ones are final', () => {
  const r = parseReport(report({
    complete: false, inputComplete: true, incompleteReasons: ['The check was stopped before it finished'],
    profiles: [profile({ profile: 'DL', state: 'conforms' }), profile({ profile: 'EL', state: 'indeterminate' })],
  }));
  assert.equal(resultTitle(r.profiles[0], r), 'Fits');
  assert.equal(resultTitle(r.profiles[1], r), 'Not checked');
  assert.match(incompleteNote(r) ?? '', /finished and are final/);
});

test('an ontology that was not read completely says nothing fits and labels every profile Not final', () => {
  const r = parseReport(report({
    complete: false, inputComplete: false, incompleteReasons: ['Import not loaded: http://x/y'],
    profiles: [profile({ state: 'indeterminate' })],
  }));
  assert.equal(resultTitle(r.profiles[0], r), 'Not final');
  assert.match(incompleteNote(r) ?? '', /Nothing is reported as fitting/);
});

test('a certain No on a partly read ontology is shown as final', () => {
  const r = parseReport(report({
    complete: false, inputComplete: false, incompleteReasons: ['3 triples could not be read as axioms and were left out'],
    profiles: [profile({ state: 'violates', violationCount: 1 })],
  }));
  assert.equal(resultTitle(r.profiles[0], r), 'Does not fit (1 problem)');
  assert.match(incompleteNote(r) ?? '', /marked Does not fit are final/);
});

test('an older answer without the input flag is treated as incomplete when complete is false', () => {
  assert.equal(parseReport(report({ complete: false })).inputComplete, false);
  assert.equal(parseReport(report({ complete: true })).inputComplete, true);
});

test('the scope line warns when a newer version was saved during the check', () => {
  const r = parseReport(report({ ontologyRevision: 10, revisionCurrent: false }));
  assert.match(scopeLine(r), /revision 10\)\. A newer version has been saved since/);
  assert.doesNotMatch(scopeLine(parseReport(report({ ontologyRevision: 10, revisionCurrent: true }))), /newer/);
  assert.equal(
    scopeLine(parseReport(report({ scope: 'draft', revisionCurrent: false }))),
    'Checked your draft (unsaved changes). The draft has been edited since, so check again.',
  );
  assert.doesNotMatch(scopeLine(parseReport(report({ scope: 'draft', revisionCurrent: true }))), /edited since/);
});

test('finishedLine copes with a missing or invalid time', () => {
  assert.equal(finishedLine(parseReport(report())), null);
  assert.equal(finishedLine(parseReport(report({ checkedAt: 'not a date' }))), null);
  assert.match(finishedLine(parseReport(report({ checkedAt: '2026-12-14T10:15:00Z' }))) ?? '', /^Finished at /);
});

test('a refused run says nothing was loaded and shows no axiom count or finish time', () => {
  const r = parseReport(report({
    refused: true, complete: false, inputComplete: false, axiomCount: undefined, checkedAt: undefined,
    incompleteReasons: ['Too big to load'], profiles: [profile({ state: 'indeterminate', reason: 'Too big to load' })],
  }));
  assert.equal(r.refused, true);
  assert.equal(scopeLine(r), 'The saved version was not loaded.');
  assert.equal(scopeLine({ ...r, scope: 'draft' }), 'Your draft was not loaded.');
  assert.equal(sizeLine(r), null);
  assert.equal(finishedLine(r), null);
  assert.equal(resultTitle(r.profiles[0], r), 'Not loaded');
  assert.equal(incompleteNote(r), 'Nothing was checked.');
});

test('an empty ontology that was really read still shows its zero count', () => {
  const r = parseReport(report({ axiomCount: 0, checkedAt: '2026-12-15T10:00:00Z' }));
  assert.equal(r.refused, false);
  assert.equal(sizeLine(r), '0 axioms.');
  assert.notEqual(finishedLine(r), null);
  assert.equal(scopeLine(r), 'Checked the saved version (revision 7).');
});

test('left-out rules are disclosed next to the answer', () => {
  assert.equal(coverageNote(parseReport(report())), null);
  assert.match(coverageNote(parseReport(report({ excludedRules: 1 })))!, /^1 disabled or query rule was left out/);
  assert.match(coverageNote(parseReport(report({ excludedRules: 3 })))!, /^3 disabled or query rules were left out/);
  assert.equal(coverageNote(parseReport(report({ excludedRules: 3, refused: true }))), null);
});

test('cancelling reports whether the server accepted the stop', async () => {
  const respond = (status: number, body: object = { cancelled: true }) => async () => new Response(JSON.stringify(body), { status });
  assert.equal(await cancelProfileJob(respond(200), 'http://h/j'), true);
  assert.equal(await cancelProfileJob(respond(200, { success: true, cancelled: false }), 'http://h/j'), false);
  assert.equal(await cancelProfileJob(respond(200, { cancelled: false, status: 'COMPLETED' }), 'http://h/j'), true);
  assert.equal(await cancelProfileJob(async () => new Response('not json', { status: 200 }), 'http://h/j'), false);
  assert.equal(await cancelProfileJob(respond(404), 'http://h/j'), false);
  assert.equal(await cancelProfileJob(respond(403), 'http://h/j'), false);
  assert.equal(await cancelProfileJob(async () => { throw new Error('down'); }, 'http://h/j'), false);
});

test('the reasoner hint follows the EL result and says nothing when EL was not decided', () => {
  const build = (state: string) => parseReport({
    complete: true, inputComplete: true, incompleteReasons: [], axiomCount: 1, scope: 'saved',
    profiles: [{ profile: 'EL', name: 'OWL 2 EL', state, violationCount: state === 'violates' ? 1 : 0, truncated: false, violations: [] }],
  });
  assert.match(reasonerHint(build('conforms')) ?? '', /whole ontology/);
  assert.match(reasonerHint(build('violates')) ?? '', /skip the parts/);
  assert.equal(reasonerHint(build('indeterminate')), null);
});

test('problems of the same kind are grouped, largest group first, and keep their rule names', () => {
  const v = (label: string, message: string, axiomType = 'Rule') => ({ kind: 'UseOfIllegalAxiom', message, axiom: `Rule(${label})`, entityIri: null, axiomType, label });
  const groups = groupViolations([v('A', 'Not allowed'), v('B', 'Other', 'SubClassOf'), v('C', 'Not allowed')]);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].items.length, 2);
  assert.deepEqual(groups[0].items.map((i) => i.label), ['A', 'C']);
});

test('fixHint tells the user how to fix an undeclared name and stays silent otherwise', () => {
  assert.match(fixHint('Use of undeclared annotation property') ?? '', /annotation property to the ontology/);
  assert.match(fixHint('Use of undeclared class') ?? '', /listed class to the ontology/);
  assert.equal(fixHint('Class expressions not allowed in profile'), null);
});
