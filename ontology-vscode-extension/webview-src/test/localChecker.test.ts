import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { Checker } from '../../src/local/check/checker';
import type { Display } from '../../src/local/check/display';
import { Session } from '../../src/local/check/session';
import { TextSnapshot } from '../../src/local/documents';
import { FixHistory } from '../../src/local/fixing/fixHistory';
import { moveMarks } from '../../src/local/fixing/moveMarks';
import { claimOf, questionOf } from '../../src/local/fixing/questions';
import { explainEnd, memoryFor, type Helper, type HelperEnd } from '../../src/local/helper';
import { finishIssue, Severity } from '../../src/local/issues/issue';
import { OWL, RDFS } from '../../src/local/text/format';

const FARM = 'http://example.org/farm#';
const TEXT = `@prefix : <${FARM}> .
@prefix owl: <${OWL}> .
:Cow a owl:Class .
`;

interface PretendRun {
  args: string[];
  report: (report: unknown) => void;
  finish: (end?: HelperEnd) => void;
  stopped: boolean;
}

function pretendHelper(runs: PretendRun[]): Helper {
  const run = (args: string[], report: (report: unknown) => void) => {
    let finish: (end: HelperEnd) => void;
    const done = new Promise<HelperEnd>((resolve) => { finish = resolve; });
    const started: PretendRun = {
      args, report, stopped: false, finish: (end = { kind: 'finished', detail: '' }) => finish(end),
    };
    runs.push(started);
    return { done, stop: () => { started.stopped = true; started.finish({ kind: 'stopped', detail: '' }); } };
  };
  return { installed: true, run } as unknown as Helper;
}

describe('running checks', () => {
  let folder: string;
  let cows: string;
  let runs: PretendRun[];
  let session: Session;
  let checker: Checker;
  const open = new Map<string, TextSnapshot>();
  const quick = (file: string, more = {}) => ({ file, brief: false, entities: [], findings: [], ...more });
  const write = (file: string, text: string, version = 1) => {
    fs.writeFileSync(file, text);
    open.set(file, new TextSnapshot(file, text, version));
  };
  const started = (amount: number) => vi.waitFor(() => expect(runs).toHaveLength(amount));

  beforeEach(() => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ontocode-test-'));
    cows = path.join(folder, 'cows.ttl');
    write(cows, TEXT);
    vscode.workspace.openTextDocument = async (file: string) => open.get(file);
    runs = [];
    session = new Session();
    const display = { busy: vi.fn(), message: vi.fn(), update: vi.fn() } as unknown as Display;
    checker = new Checker(pretendHelper(runs), session, display, () => undefined);
  });

  afterEach(() => {
    runs.forEach((run) => run.finish());
    fs.rmSync(folder, { recursive: true, force: true });
    open.clear();
  });

  it('joins a check of the same text that is already running', async () => {
    const both = [checker.check({ file: cows }), checker.check({ file: cows })];
    await started(1);
    const later = checker.check({ file: cows });
    runs[0].report(quick(cows));
    const [first, second, third] = await Promise.all([...both, later]);
    expect(first).toMatchObject({ issues: 0 });
    expect(second).toBe(first);
    expect(third).toBe(first);
    expect(runs).toHaveLength(1);
  });

  it('starts again when the text has changed, and drops the older check', async () => {
    const before = checker.check({ file: cows });
    await started(1);
    write(cows, TEXT + ':Pig a owl:Class .\n', 2);
    const after = checker.check({ file: cows });
    await started(2);
    runs[1].report(quick(cows));
    expect(runs[0].stopped).toBe(true);
    expect(await before).toBeNull();
    expect(await after).toMatchObject({ issues: 0 });
  });

  it('starts again for another file or a longer check', async () => {
    const pigs = path.join(folder, 'pigs.ttl');
    write(pigs, TEXT);
    void checker.check({ file: cows });
    await started(1);
    void checker.check({ file: pigs });
    await started(2);
    void checker.check({ file: pigs, seconds: 600 });
    await started(3);
    expect(runs[2].args).toContain('600');
    expect(runs.map((run) => run.stopped)).toEqual([true, true, false]);
  });

  it('checks again when the earlier check has finished', async () => {
    const first = checker.check({ file: cows });
    await started(1);
    runs[0].report(quick(cows));
    await first;
    void checker.check({ file: cows });
    await started(2);
  });

  it('adds what the thorough check finds afterwards', async () => {
    const check = checker.check({ file: cows });
    await started(1);
    runs[0].report(quick(cows, { deepComing: true }));
    expect(await check).toMatchObject({ serious: 0, thorough: 'running' });
    runs[0].report({ deep: 'done', consistent: false, why: [] });
    runs[0].finish();
    await vi.waitFor(() => expect(session.file.thorough).toBe('done'));
    expect(session.file.issues.map((issue) => issue.text)).toEqual(['The ontology contradicts itself']);
  });

  it('says so when the program stops, instead of showing no problems', async () => {
    const check = checker.check({ file: cows });
    await started(1);
    runs[0].finish({ kind: 'memory', detail: 'java.lang.OutOfMemoryError' });
    expect(await check).toMatchObject({ serious: 1 });
    expect(session.file.issues[0].text).toBe('This file needs more memory than the check may use');
  });

  it('starts nothing when the checking part is not installed', async () => {
    const missing = { installed: false } as unknown as Helper;
    const display = { busy: vi.fn(), message: vi.fn(), update: vi.fn() } as unknown as Display;
    expect(await new Checker(missing, session, display, () => undefined).check({ file: cows })).toBeNull();
    expect(display.busy).not.toHaveBeenCalled();
  });
});

describe('the helper program', () => {
  it('gets more memory for bigger files', () => {
    expect([1e6, 21e6, 61e6].map(memoryFor)).toEqual(['512m', '1g', '2g']);
  });

  it('explains in plain words why it did not run', () => {
    expect(explainEnd({ kind: 'missing', detail: 'ENOENT' }, '512m')).toContain('virus scanner');
    expect(explainEnd({ kind: 'blocked', detail: 'EACCES' }, '512m')).toContain('Company rules');
    expect(explainEnd({ kind: 'memory', detail: 'Could not reserve enough space' }, '2g')).toContain('no 2 GB of memory free');
    expect(explainEnd({ kind: 'stopped', detail: '  at a.b(C.java:1)\nError: no luck' }, '512m')).toBe('Error: no luck');
  });
});

describe('undo and redo of a fix', () => {
  it('recognises a fix by the text before and after it', () => {
    const history = new FixHistory();
    history.record('Label added to Cow', 'one', 'two');
    expect(history.unsaved).toEqual(['Label added to Cow']);
    expect(history.undo('something else')).toBe(false);
    expect(history.undo('one')).toBe(true);
    expect(history.unsaved).toEqual([]);
    expect(history.redo('two')).toBe(true);
    expect(history.unsaved).toEqual(['Label added to Cow']);
  });

  it('forgets undone fixes after a new one', () => {
    const history = new FixHistory();
    history.record('first', 'one', 'two');
    history.undo('one');
    history.record('second', 'one', 'three');
    expect(history.redo('two')).toBe(false);
    expect(history.unsaved).toEqual(['second']);
  });
});

describe('keeping marks on the right line', () => {
  const issueAt = (line: number) => finishIssue({
    severity: Severity.Problem, code: 'NAME', text: '', range: new vscode.Range(line, 0, line, 3),
    reasons: [
      { text: 'here', range: new vscode.Range(line, 0, line, 3) },
      { text: 'other file', range: new vscode.Range(line, 0, line, 3), uri: vscode.Uri.file('C:/farm/other.ttl') },
    ],
  });

  it('moves marks below an added line, but not above it or in other files', () => {
    const before = 'aaa\nbbb\nccc\n';
    const issues = [issueAt(0), issueAt(2)];
    moveMarks(issues, before, 'aaa\nnew\nbbb\nccc\n', [{ start: 4, end: 4, text: 'new\n' }]);
    expect(issues.map((issue) => issue.range.start.line)).toEqual([0, 3]);
    expect(issues.map((issue) => issue.range.end.character)).toEqual([3, 3]);
    expect(issues[1].reasons.map((reason) => reason.range.start.line)).toEqual([3, 2]);
  });
});

describe('asking which statement is wrong', () => {
  const kindOf = (a: string, b: string): [string, string, string] => [FARM + a, RDFS + 'subClassOf', FARM + b];
  const name = (iri: string) => iri.slice(FARM.length).toLowerCase();

  it('asks in the words of the ontology', () => {
    const issue = finishIssue({
      severity: Severity.Serious, code: 'IMPOSSIBLE', iri: FARM + 'Coral', text: '',
      clash: { about: FARM + 'Coral', both: [FARM + 'Plant', FARM + 'Animal'] },
      reasons: [
        { text: '', statement: kindOf('Coral', 'Plant') },
        { text: '', statement: kindOf('Coral', 'Animal') },
        { text: '', statement: [FARM + 'Plant', OWL + 'disjointWith', FARM + 'Animal'] },
      ],
    });
    expect(questionOf(issue, name)).toBe('“coral” is listed as both “plant” and “animal”. What is wrong?');
    expect(issue.reasons.map((reason) => claimOf(reason, name))).toEqual([
      '“coral” is not a “plant”',
      '“coral” is not a “animal”',
      'Something can be both “plant” and “animal”',
    ]);
  });
});
