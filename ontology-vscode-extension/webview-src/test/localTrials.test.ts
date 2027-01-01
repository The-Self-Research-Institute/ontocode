import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { checkedFile } from '../../src/local/check/checkedFile';
import { RuleCheck } from '../../src/local/check/ruleCheck';
import { Session } from '../../src/local/check/session';
import { checkFolder } from '../../src/local/commands/checkFolder';
import { TextSnapshot } from '../../src/local/documents';
import { type EditRequest, type EditServices, type FileEditor } from '../../src/local/fixing/fileEditor';
import { claimOf, rulesLast } from '../../src/local/fixing/questions';
import { StatementRemoval } from '../../src/local/fixing/removeStatement';
import { findTriple } from '../../src/local/statementPlaces';
import { removeStatement } from '../../src/local/text/edits';
import { EQUIVALENT } from '../../src/local/text/format';
import type { Issue } from '../../src/local/issues/issue';

const COWS = 'C:/farm/cows.ttl';
const COW = 'http://example.org/farm#Cow';
const PLANT = 'http://example.org/farm#Plant';
const SUBCLASS = 'http://www.w3.org/2000/01/rdf-schema#subClassOf';
const TEXT = '@prefix : <http://example.org/farm#> .\n:Cow a :Plant .\n';

const snapshot = () => new TextSnapshot(COWS, TEXT);
const openFile = () => checkedFile(snapshot(), { file: COWS, brief: false }, {
  nearby: [], older: null, memory: '512m', thoroughSeconds: 30, failure: null, large: false, seen: TEXT,
});

const helperSaying = (...reports: object[]) => ({
  run: (_args: string[], onReport: (report: object) => void) => {
    reports.forEach(onReport);
    return { done: Promise.resolve({ kind: 'done' }), stop: vi.fn() };
  },
});

describe('what removing a statement would solve', () => {
  const showWarningMessage = vi.fn();
  const reason = { text: 'it is a Plant', statement: [COW, SUBCLASS, PLANT] as [string, string, string] };
  const issue = { id: 'clash', text: 'A cow cannot be a plant', iri: COW, reasons: [reason], fromRules: false } as unknown as Issue;

  beforeEach(() => {
    vi.clearAllMocks();
    vscode.window.showWarningMessage = showWarningMessage;
    vscode.window.showInformationMessage = vi.fn();
    vscode.workspace.openTextDocument = vi.fn(async () => snapshot());
    vscode.workspace.getConfiguration = () => ({ get: (_key: string, fallback: unknown) => fallback });
  });

  async function preview(...reports: object[]): Promise<string> {
    const session = new Session();
    session.file = openFile();
    session.file.issues = [issue];
    const apply = vi.fn(async (request: EditRequest) => request.confirm!({
      file: session.file!, document: snapshot() as unknown as vscode.TextDocument,
      text: TEXT, changes: [{ start: 0, end: 1, text: '' }],
    }));
    const services = { session, helper: helperSaying(...reports), display: { busy: vi.fn(), update: vi.fn() } } as unknown as EditServices;
    await new StatementRemoval(services, { apply } as unknown as FileEditor).remove(issue, reason);
    return showWarningMessage.mock.calls[0][1].detail;
  }

  const quick = { file: COWS, brief: false, deepComing: true };

  it('shows a fix result before it is chosen and does not check it twice', async () => {
    const session = new Session();
    session.file = openFile();
    session.file.issues = [{ ...issue, severity: 0 } as Issue];
    const full = '<http://example.org/farm#Cow> <' + SUBCLASS + '> <http://example.org/farm#Plant> .\n';
    vscode.workspace.openTextDocument = vi.fn(async () => new TextSnapshot(COWS, full));
    const helper = helperSaying({ ...quick, deepComing: false, kinds: { gained: { classes: [{ iri: COW, kinds: [PLANT], more: 0 }], more: 0 }, lost: { classes: [], more: 0 } } });
    const run = vi.spyOn(helper, 'run');
    const apply = vi.fn(async (request: EditRequest) => {
      const planned = request.plan(full).changes!;
      const [{ start, end, text }] = planned;
      return request.confirm!({
        file: session.file!, document: new TextSnapshot(COWS, full) as unknown as vscode.TextDocument,
        text: full.slice(0, start) + text + full.slice(end), changes: planned,
      });
    });
    const services = { session, helper, display: { busy: vi.fn(), update: vi.fn() } } as unknown as EditServices;
    const removal = new StatementRemoval(services, { apply } as unknown as FileEditor);
    const chosen = session.file.issues[0];

    expect(await removal.preview(reason)).toEqual({ action: 'Remove line 1', code: full.trim() });
    const summary = await removal.compare(chosen, reason);
    expect(summary).toContain('Clears 1 of 1 serious problems.');
    expect(summary).toContain('Then these also follow:\n•  Now a kind of Plant: Cow');
    expect(apply).not.toHaveBeenCalled();
    await removal.remove(chosen, reason);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('says which facts start and stop following', async () => {
    const kinds = {
      gained: { classes: [{ iri: COW, kinds: [PLANT], more: 2 }], more: 3 },
      lost: { classes: [{ iri: PLANT, kinds: [COW], more: 0 }], more: 0 },
    };
    const detail = await preview({ ...quick, kinds }, { deep: 'done' });
    expect(detail).toContain('Check these new conclusions. After this change:\n•  Now a kind of Plant: Cow\n•  and 3 more classes\n•  Some kinds are not listed.');
    expect(detail.indexOf('Check these new conclusions')).toBeLessThan(detail.indexOf('new problems'));
    expect(detail).toContain('The quick check no longer finds these:\n•  No longer a kind of Cow: Plant');
  });

  it('admits it when the facts could not be compared', async () => {
    expect(await preview(quick, { deep: 'done' })).toContain('I could not work out which');
  });

  it('says what is solved once the full check has finished', async () => {
    expect(await preview(quick, { deep: 'done' })).toContain('After this change the check no longer reports:');
  });

  it('does not blame the fix for a mistake that the contradiction was hiding', async () => {
    const detail = await preview(quick, { deep: 'done', consistent: true, impossible: [PLANT], why: [] });
    expect(detail).toContain("These were already there, hidden until now:\n•  Plant can't have members");
    expect(detail).toContain('This check finds no new problems.');
    expect(detail).not.toContain('This brings');
  });

  it('claims nothing solved when the full check was cut off', async () => {
    const detail = await preview(quick, { deep: 'stopped' });
    expect(detail).not.toContain('no longer reports');
    expect(detail).toContain('cannot say which problems go away');
  });

  it('still shows what a cut off check found, without claiming anything solved', async () => {
    const detail = await preview(quick, { deep: 'stopped', consistent: false, impossible: [PLANT], why: [] });
    expect(detail).toContain("Plant can't have members");
    expect(detail).not.toContain('no longer reports');
  });

  it('asks nothing when the safety check has already refused the change', async () => {
    const session = new Session();
    session.file = openFile();
    session.file.issues = [issue];
    const apply = vi.fn(async (request: EditRequest) => request.confirm!({
      file: session.file!, document: snapshot() as unknown as vscode.TextDocument,
      text: TEXT, changes: [{ start: 0, end: 1, text: '' }], abandoned: () => true,
    }));
    const services = { session, helper: helperSaying(quick, { deep: 'done' }), display: { busy: vi.fn(), update: vi.fn() } } as unknown as EditServices;
    expect(await new StatementRemoval(services, { apply } as unknown as FileEditor).remove(issue, reason)).toBe(false);
    expect(showWarningMessage).not.toHaveBeenCalled();
  });

  it('claims nothing solved when the trial could not be read', async () => {
    const detail = await preview({ ...quick, deepComing: false, error: 'OutOfMemoryError' });
    expect(detail).not.toContain('no longer reports');
    expect(detail).toContain('could not find out');
  });
});

describe('the summary after checking a folder', () => {
  const message = vi.fn();

  async function check(files: number): Promise<string> {
    vscode.workspace.findFiles = async (_include: unknown, _exclude: unknown, most: number) =>
      Array.from({ length: Math.min(files, most) }, (_, i) => vscode.Uri.file(`C:/farm/${i}.ttl`));
    vscode.commands.executeCommand = vi.fn();
    const display = { busy: vi.fn(), update: vi.fn(), message, mark: vi.fn() };
    await checkFolder(helperSaying() as never, new Session(), display as never);
    return message.mock.calls[0][0];
  }

  beforeEach(() => vi.clearAllMocks());

  it('shows no success tick when files could not be checked', async () => {
    const summary = await check(3);
    expect(summary).toContain('$(warning)');
    expect(summary).toContain('3 not checked');
  });

  it('says when the folder held more files than it tries', async () => {
    expect(await check(500)).toContain('only the first 200 were tried');
  });
});

describe('rule problems when comparing with an earlier version', () => {
  const RULES = '@prefix sh: <http://www.w3.org/ns/shacl#> .\n@prefix : <http://example.org/farm#> .\n:CowShape a sh:NodeShape ; sh:targetClass :Cow .\n';
  const finding = (who: string) => ({
    severity: 'ERROR', message: who + ' is too old', iri: 'http://example.org/farm#' + who, label: null,
    shape: null, shapeLabel: null, path: null, value: null, constraint: null,
  });

  beforeEach(() => {
    vscode.workspace.textDocuments = [];
  });

  async function compared(before: object): Promise<Array<[string, boolean | undefined]>> {
    const rules = new TextSnapshot('C:/farm/rules.ttl', RULES);
    const reports = [{ n: 0, found: [finding('daisy'), finding('bella')] }, before];
    const helper = {
      run: (_args: string[], onReport: (report: object) => void) => {
        onReport(reports.shift()!);
        return { done: Promise.resolve({ kind: 'done' }), stop: vi.fn() };
      },
    };
    const file = openFile();
    file.older = { content: Buffer.from(TEXT), text: TEXT };
    await new RuleCheck(helper as never).run(file, rules, () => true, vi.fn());
    return file.issues.filter((i) => i.fromRules).map((i) => [i.text.split(':')[0], i.isNew]);
  }

  it('marks only the problems the earlier version did not have', async () => {
    expect(await compared({ n: 0, found: [finding('daisy')] })).toEqual([['daisy', false], ['bella', true]]);
  });

  it('calls nothing new or old when the earlier version could not be checked', async () => {
    expect(await compared({ n: 0, status: 'TIMED_OUT' })).toEqual([['daisy', undefined], ['bella', undefined]]);
  });
});

describe('removing that two classes have the same members', () => {
  const DOG = 'http://example.org/farm#GuideDog';
  const PONY = 'http://example.org/farm#MiniPony';
  const PREFIXES = '@prefix : <http://example.org/farm#> .\n@prefix owl: <http://www.w3.org/2002/07/owl#> .\n';
  const same = { text: 'GuideDog is the same as MiniPony', statement: [DOG, EQUIVALENT, PONY] as [string, string, string] };
  const apart = { text: 'cannot overlap', statement: [DOG, 'http://www.w3.org/2002/07/owl#disjointWith', PONY] as [string, string, string] };

  it('asks about it in plain words and offers it before the no-overlap rule', () => {
    expect(claimOf(same, iri => iri.split('#')[1])).toBe('“GuideDog” and “MiniPony” do not have the same members');
    expect(rulesLast([apart, same])).toEqual([same, apart]);
  });

  it('finds the statement in a later block of the same subject, written either way round', () => {
    const text = PREFIXES + ':GuideDog a owl:Class .\n:MiniPony a owl:Class .\n:GuideDog owl:equivalentClass :MiniPony .\n';
    const document = new TextSnapshot(COWS, text);
    expect(findTriple(document, [DOG, EQUIVALENT, PONY])!.start.line).toBe(4);
    expect(findTriple(document, [PONY, EQUIVALENT, DOG])!.start.line).toBe(4);
  });

  it('takes the line out of the text', () => {
    const text = PREFIXES + ':GuideDog owl:equivalentClass :MiniPony .\n:GuideDog owl:disjointWith :MiniPony .\n';
    const [change] = removeStatement(text, DOG, EQUIVALENT, { iri: PONY }).changes!;
    expect(text.slice(0, change.start) + change.text + text.slice(change.end)).toBe(PREFIXES + ':GuideDog owl:disjointWith :MiniPony .\n');
  });
});
