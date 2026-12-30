import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { checkedFile } from '../../src/local/check/checkedFile';
import { RuleCheck } from '../../src/local/check/ruleCheck';
import { Session } from '../../src/local/check/session';
import { checkFolder } from '../../src/local/commands/checkFolder';
import { TextSnapshot } from '../../src/local/documents';
import { type EditRequest, type EditServices, type FileEditor } from '../../src/local/fixing/fileEditor';
import { StatementRemoval } from '../../src/local/fixing/removeStatement';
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
    const services = { session, helper: helperSaying(...reports), display: { busy: vi.fn() } } as unknown as EditServices;
    await new StatementRemoval(services, { apply } as unknown as FileEditor).remove(issue, reason);
    return showWarningMessage.mock.calls[0][1].detail;
  }

  const quick = { file: COWS, brief: false, deepComing: true };

  it('says what is solved once the full check has finished', async () => {
    expect(await preview(quick, { deep: 'done' })).toContain('This solves:');
  });

  it('claims nothing solved when the full check was cut off', async () => {
    const detail = await preview(quick, { deep: 'stopped' });
    expect(detail).not.toContain('This solves');
    expect(detail).toContain('cannot say what this solves');
  });

  it('claims nothing solved when the trial could not be read', async () => {
    const detail = await preview({ ...quick, deepComing: false, error: 'OutOfMemoryError' });
    expect(detail).not.toContain('This solves');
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
