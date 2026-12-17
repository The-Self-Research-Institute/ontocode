import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialPanelState, panelReducer, STOPPED_MESSAGE, type PanelAction, type PanelState } from '../src/profileCheckState.ts';
import { parseReport } from '../src/profileCheck.ts';

const reportFor = (revision: number) => parseReport({
  complete: true, inputComplete: true, incompleteReasons: [], axiomCount: 5, scope: 'saved', ontologyRevision: revision,
  profiles: [{ profile: 'DL', name: 'OWL 2 DL', state: 'conforms', violationCount: 0, truncated: false, violations: [] }],
});

const play = (actions: PanelAction[], from: PanelState = initialPanelState) => actions.reduce(panelReducer, from);

test('a failed recheck never leaves the earlier successful report on screen', () => {
  const state = play([
    { type: 'start', runId: 1 }, { type: 'done', runId: 1, report: reportFor(7) },
    { type: 'start', runId: 2 }, { type: 'failed', runId: 2, message: 'The profile check failed (502).' },
  ]);
  assert.equal(state.phase, 'failed');
  assert.equal(state.report, null);
  assert.equal(state.message, 'The profile check failed (502).');
});

test('starting a recheck hides the old report straight away', () => {
  const state = play([{ type: 'start', runId: 1 }, { type: 'done', runId: 1, report: reportFor(7) }, { type: 'start', runId: 2 }]);
  assert.equal(state.phase, 'running');
  assert.equal(state.report, null);
});

test('a late answer from an older run cannot replace a newer run', () => {
  const state = play([
    { type: 'start', runId: 1 }, { type: 'start', runId: 2 },
    { type: 'done', runId: 1, report: reportFor(1) },
  ]);
  assert.equal(state.phase, 'running');
  assert.equal(state.runId, 2);
  assert.equal(state.report, null);
  const finished = panelReducer(state, { type: 'done', runId: 2, report: reportFor(2) });
  assert.equal(finished.report?.ontologyRevision, 2);
});

test('a late failure from an older run is ignored too', () => {
  const state = play([
    { type: 'start', runId: 1 }, { type: 'start', runId: 2 }, { type: 'failed', runId: 1, message: 'old' },
  ]);
  assert.equal(state.phase, 'running');
  assert.equal(state.message, null);
});

test('changing project or draft clears the result and ignores the run that was in flight', () => {
  const afterDone = play([{ type: 'start', runId: 1 }, { type: 'done', runId: 1, report: reportFor(3) }, { type: 'reset' }]);
  assert.deepEqual(afterDone, initialPanelState);
  const inFlight = play([{ type: 'start', runId: 4 }, { type: 'reset' }, { type: 'done', runId: 4, report: reportFor(4) }]);
  assert.deepEqual(inFlight, initialPanelState);
});

test('Stop shows the stopped note and a late answer cannot bring a result back', () => {
  const state = play([
    { type: 'start', runId: 1 }, { type: 'stop', runId: 1 }, { type: 'done', runId: 1, report: reportFor(9) },
  ]);
  assert.equal(state.phase, 'stopped');
  assert.equal(state.report, null);
  assert.equal(state.message, STOPPED_MESSAGE);
});

test('Stop pressed twice, or after the run finished, changes nothing', () => {
  const stopped = play([{ type: 'start', runId: 1 }, { type: 'stop', runId: 1 }]);
  assert.equal(panelReducer(stopped, { type: 'stop', runId: 1 }), stopped);
  const done = play([{ type: 'start', runId: 2 }, { type: 'done', runId: 2, report: reportFor(1) }]);
  assert.equal(panelReducer(done, { type: 'stop', runId: 2 }), done);
});

test('after a failure the user can retry and get a normal result', () => {
  const state = play([
    { type: 'start', runId: 1 }, { type: 'failed', runId: 1, message: 'down' },
    { type: 'start', runId: 2 }, { type: 'done', runId: 2, report: reportFor(5) },
  ]);
  assert.equal(state.phase, 'done');
  assert.equal(state.message, null);
  assert.equal(state.report?.ontologyRevision, 5);
});

test('Stop after a failure, before any new run, is ignored', () => {
  const failed = play([{ type: 'start', runId: 1 }, { type: 'failed', runId: 1, message: 'x' }]);
  assert.equal(panelReducer(failed, { type: 'stop', runId: 1 }), failed);
});

test('a refused stop confirmation changes the stopped note for that run only', () => {
  const stopped = play([{ type: 'start', runId: 1 }, { type: 'stop', runId: 1 }]);
  assert.equal(stopped.message, STOPPED_MESSAGE);
  const unconfirmed = panelReducer(stopped, { type: 'stopUnconfirmed', runId: 1 });
  assert.equal(unconfirmed.phase, 'stopped');
  assert.match(unconfirmed.message!, /did not confirm/);
  assert.equal(panelReducer(stopped, { type: 'stopUnconfirmed', runId: 2 }), stopped);
  const restarted = play([{ type: 'start', runId: 2 }], stopped);
  assert.equal(panelReducer(restarted, { type: 'stopUnconfirmed', runId: 1 }), restarted);
});

test('stopping a recheck restores only the previous result in the same project', () => {
  const stopped = play([{ type: 'start', runId: 1 }, { type: 'done', runId: 1, report: reportFor(7) },
    { type: 'start', runId: 2 }, { type: 'stop', runId: 2 }, { type: 'done', runId: 2, report: reportFor(8) }]);
  assert.equal(stopped.report?.ontologyRevision, 7);
  assert.equal(stopped.phase, 'stopped');
  const switched = play([{ type: 'reset' }, { type: 'start', runId: 3 }, { type: 'stop', runId: 3 }], stopped);
  assert.equal(switched.report, null);
});
