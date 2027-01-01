import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { checkedFile } from '../../src/local/check/checkedFile';
import { Session } from '../../src/local/check/session';
import { TextSnapshot } from '../../src/local/documents';
import { Watcher, type Watched } from '../../src/local/watching';

const COWS = 'C:/farm/cows.ttl';
const RULES = 'C:/farm/rules.ttl';
const IMPORTED = 'C:/farm/animals.ttl';
const TEXT = '@prefix : <http://example.org/farm#> .\n:daisy a :Cow .\n';

describe('checking by itself', () => {
  const events = {
    opened: new vscode.EventEmitter<unknown>(),
    selected: new vscode.EventEmitter<unknown>(),
    changed: new vscode.EventEmitter<unknown>(),
    saved: new vscode.EventEmitter<unknown>(),
  };
  const users = new Map<string, Set<string>>();
  const checkedFiles = new Set<string>();
  const check = vi.fn(async ({ file }: { file: string }) => { checkedFiles.add(file); });
  let settings: Record<string, boolean>;
  let session: Session;
  let watcher: Watcher;

  const documentOf = (file: string, text = TEXT) => new TextSnapshot(file, text);
  const checkedNames = () => check.mock.calls.map(([{ file }]) => file);
  const show = (document: TextSnapshot) => {
    vscode.window.activeTextEditor = { document };
    events.opened.fire(vscode.window.activeTextEditor);
  };
  const list = (document: TextSnapshot) => {
    checkedFiles.add(document.fileName);
    session.file = checkedFile(document, { file: document.fileName, brief: false }, {
      nearby: [], older: null, memory: '512m', thoroughSeconds: 30, failure: null, large: false, seen: document.getText(),
    });
  };

  beforeEach(() => {
    vi.useFakeTimers();
    check.mockClear();
    checkedFiles.clear();
    users.clear();
    settings = { onOpen: true, onSave: true };
    vscode.workspace.getConfiguration = () => ({ get: (name: string, usual: unknown) => settings[name] ?? usual });
    vscode.window.activeTextEditor = undefined;
    vscode.window.onDidChangeActiveTextEditor = events.opened.event;
    vscode.window.onDidChangeTextEditorSelection = events.selected.event;
    vscode.workspace.onDidChangeTextDocument = events.changed.event;
    vscode.workspace.onDidSaveTextDocument = events.saved.event;
    session = new Session();
    const rules = { filesUsing: (file: string) => users.get(file) ?? new Set() };
    watcher = new Watcher({
      session,
      checker: { available: true, checkedFiles, check, rules },
      display: { update: vi.fn() },
      places: { moving: false },
      editor: { savedDuringEdit: vi.fn() },
    } as unknown as Watched);
  });

  afterEach(() => {
    watcher.dispose();
    vi.useRealTimers();
  });

  it('checks a file once after it was opened', () => {
    const cows = documentOf(COWS);
    show(cows);
    expect(check).not.toHaveBeenCalled();
    vi.runAllTimers();
    show(cows);
    vi.runAllTimers();
    expect(checkedNames()).toEqual([COWS]);
  });

  it('does not check a file that was only passed by, or another kind of file', () => {
    show(documentOf(COWS));
    show(documentOf('C:/farm/readme.md'));
    vi.runAllTimers();
    expect(check).not.toHaveBeenCalled();
  });

  it('leaves files alone when the settings say so', () => {
    settings = { onOpen: false, onSave: false };
    const cows = documentOf(COWS);
    show(cows);
    vi.runAllTimers();
    list(cows);
    events.saved.fire(cows);
    vi.runAllTimers();
    expect(check).not.toHaveBeenCalled();
  });

  it('checks a file again when it is saved', () => {
    const cows = documentOf(COWS);
    list(cows);
    events.saved.fire(cows);
    expect(checkedNames()).toEqual([COWS]);
  });

  it('checks the data again when its SHACL rules are saved', () => {
    list(documentOf(COWS));
    users.set(RULES, new Set([COWS]));
    events.saved.fire(documentOf(RULES));
    expect(checkedNames()).toEqual([COWS]);
  });

  it('checks the data when you come back to it after changing its rules', () => {
    const [cows, rules] = [documentOf(COWS), documentOf(RULES)];
    list(cows);
    list(rules);
    users.set(RULES, new Set([COWS]));
    show(rules);
    events.saved.fire(rules);
    expect(checkedNames()).toEqual([RULES]);
    show(cows);
    vi.runAllTimers();
    expect(checkedNames()).toEqual([RULES, COWS]);
  });

  it('checks the data again when a file it imports is saved', () => {
    const cows = documentOf(COWS);
    list(cows);
    session.file!.nearby = [documentOf(IMPORTED)];
    events.saved.fire(documentOf(IMPORTED));
    expect(checkedNames()).toEqual([COWS]);
  });

  it('says that the list is old while the text is different', () => {
    const cows = documentOf(COWS);
    list(cows);
    const typed = Object.assign(documentOf(COWS, TEXT + ':bella a :Cow .\n'), { isDirty: true });
    events.changed.fire({ document: typed, contentChanges: [{}] });
    vi.runAllTimers();
    expect(session.file.stale).toBe(true);
    events.changed.fire({ document: cows, contentChanges: [{}] });
    vi.runAllTimers();
    expect(session.file.stale).toBe(false);
    expect(check).not.toHaveBeenCalled();
  });
});
