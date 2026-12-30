import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { checkedFile, type CheckedFile } from '../../src/local/check/checkedFile';
import { FileComparison } from '../../src/local/check/comparison';
import { Session } from '../../src/local/check/session';
import { pickBaseline } from '../../src/local/commands/compareWith';
import { TextSnapshot } from '../../src/local/documents';
import type { ComparisonReport } from '../../src/local/report';
import { comparisonRows } from '../../src/local/views/comparisonRows';

const HERE = 'C:/shop/after.ttl';
const THERE = 'C:/shop/before.ttl';
const SHOP = 'http://example.org/shop#';
const TEXT = `@prefix : <${SHOP}> .\n:Partner a :Class .\n:Reseller a :Class ;\n    :kind :Partner .\n`;
const NOTHING = { entities: [], entitiesTotal: 0, statements: [], statementsTotal: 0, names: [], namesTotal: 0 };
const LOST: ComparisonReport = {
  unnamed: 0,
  onlyHere: NOTHING,
  onlyThere: {
    ...NOTHING,
    statements: [{ text: 'Reseller is a kind of Partner', iris: [SHOP + 'Reseller', SHOP + 'Partner'] }], statementsTotal: 1,
    names: ['Kunde', 'Rechnung'].map((text) => ({ text, iris: [SHOP + 'Partner'], language: 'de' })), namesTotal: 2,
  },
};

const fileNamed = (name: string): CheckedFile => {
  const document = new TextSnapshot(name, TEXT);
  return checkedFile(document, { file: name, brief: false }, {
    nearby: [], older: null, memory: '512m', thoroughSeconds: 30, failure: null, large: false, seen: TEXT,
  });
};

describe('comparing with another file', () => {
  let session: Session;
  let reports: ComparisonReport[];
  const run = vi.fn((_args: string[], onReport: (report: ComparisonReport) => void) => {
    reports.forEach(onReport);
    return { stop: vi.fn(), done: Promise.resolve({ kind: 'finished', detail: '' }) };
  });
  const comparison = () => new FileComparison({ run } as never, session);

  beforeEach(() => {
    vi.clearAllMocks();
    reports = [LOST];
    session = new Session();
    session.file = fileNamed(HERE);
    vscode.workspace.openTextDocument = vi.fn(async (name: string) => new TextSnapshot(name, TEXT));
  });

  it('lists what only the other file says and jumps to the line there', async () => {
    await comparison().start(THERE);
    const [row] = comparisonRows(session.comparison);
    expect([row.label, row.description]).toEqual(['Compared with before.ttl', '3 differences']);
    const [lost, close] = row.children();
    expect([lost.label, lost.description, close.label]).toEqual(['Only in before.ttl', '3', 'Close the comparison']);
    const [statement, names] = lost.children();
    expect([statement.label, statement.description, names.label]).toEqual(['Reseller is a kind of Partner', 'line 4', '2 German names']);
    expect(statement.command.arguments[1]).toMatchObject({ fsPath: THERE });
  });

  it('says so when both files say the same, or when one cannot be read', async () => {
    reports = [{ unnamed: 0, onlyHere: NOTHING, onlyThere: NOTHING }];
    await comparison().start(THERE);
    expect(comparisonRows(session.comparison)[0].children()[0].label).toBe('Both files say the same');
    reports = [{ error: 'line 3' }];
    await comparison().start(THERE);
    expect(comparisonRows(session.comparison)[0].children()[0].label).toBe('One of the files could not be read');
  });

  it('compares again after a check, stays when you look at the other file, and ends at a third one', async () => {
    const files = comparison();
    await files.start(THERE);
    files.again();
    expect(run).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(session.comparison?.state).toBe('done'));
    session.file = fileNamed(THERE);
    files.again();
    expect(session.comparison).not.toBeNull();
    session.file = fileNamed('C:/shop/third.ttl');
    files.again();
    expect(session.comparison).toBeNull();
  });

  it('offers another file when there is no Git', async () => {
    expect(await pickBaseline(session)).toBe('file');
  });
});
