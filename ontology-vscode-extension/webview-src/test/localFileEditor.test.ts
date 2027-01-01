import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { checkedFile } from '../../src/local/check/checkedFile';
import { Session } from '../../src/local/check/session';
import { TextSnapshot } from '../../src/local/documents';
import { type EditRequest, type EditServices, FileEditor } from '../../src/local/fixing/fileEditor';
import { LineStarts } from '../../src/local/lineStarts';
import { applyChanges } from '../../src/local/text/change';

const COWS = 'C:/farm/cows.ttl';
const DAISY = 'http://example.org/farm#daisy';
const NAME = 'http://example.org/farm#name';
const TEXT = '@prefix : <http://example.org/farm#> .\n:daisy a :Cow .\n';
const NAMED = '@prefix : <http://example.org/farm#> .\n:daisy a :Cow ; :name "Daisy" .\n';

const addName: EditRequest = {
  on: COWS,
  action: 'add',
  subject: DAISY,
  predicate: NAME,
  object: { text: 'Daisy', language: 'en' },
  plan: (text) => {
    const start = text.indexOf(' .', text.indexOf(':daisy'));
    return { changes: [{ start, end: start, text: ' ; :name "Daisy"' }] };
  },
  done: () => 'Added the name Daisy',
};

function openDocument(startText: string) {
  let text = startText;
  const document = {
    fileName: COWS,
    uri: vscode.Uri.file(COWS),
    isDirty: false,
    getText: () => text,
    positionAt: (offset: number) => new LineStarts(text).positionAt(offset),
    lineAt: (line: number) => new TextSnapshot(COWS, text).lineAt(line),
    get lineCount() { return new LineStarts(text).count; },
    save: vi.fn(async () => { document.isDirty = false; }),
    type: (newText: string) => {
      text = newText;
      document.isDirty = true;
    },
  };
  return document;
}

describe('changing the file', () => {
  let document: ReturnType<typeof openDocument>;
  let session: Session;
  let editor: FileEditor;
  const verify = vi.fn();
  const check = vi.fn();
  const showWarningMessage = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    verify.mockResolvedValue('as asked');
    document = openDocument(TEXT);
    vscode.window.showWarningMessage = showWarningMessage;
    vscode.workspace.openTextDocument = vi.fn(async () => document);
    vscode.workspace.applyEdit = async ({ replacements }: vscode.WorkspaceEdit) => {
      const lines = new LineStarts(document.getText());
      const offsetOf = ({ line, character }: vscode.Position) => lines.startOf(line) + character;
      document.type(applyChanges(document.getText(), replacements.map(({ range, text }) => (
        { start: offsetOf(range.start), end: offsetOf(range.end), text }))));
      return true;
    };
    session = new Session();
    session.file = checkedFile(new TextSnapshot(COWS, TEXT), { file: COWS, brief: false }, {
      nearby: [], older: null, memory: '512m', thoroughSeconds: 30, failure: null, large: false, seen: TEXT,
    });
    editor = new FileEditor({
      session,
      helper: { verify },
      checker: { check },
      display: { update: vi.fn() },
      places: { reveal: vi.fn() },
    } as unknown as EditServices);
  });

  const expectNothingChanged = (text = TEXT) => {
    expect(document.getText()).toBe(text);
    expect(session.fixes.any).toBe(false);
    expect(check).not.toHaveBeenCalled();
  };

  it('writes the change, remembers it and checks the file again', async () => {
    expect(await editor.apply(addName)).toBe(true);
    expect(document.getText()).toBe(NAMED);
    expect(session.fixes.unsaved).toEqual(['Added the name Daisy']);
    expect(check).toHaveBeenCalledWith({ file: COWS });
    expect(document.save).not.toHaveBeenCalled();
  });

  it('has the new text read again before it writes anything', async () => {
    verify.mockImplementation(async () => {
      expect(document.getText()).toBe(TEXT);
      return 'as asked';
    });
    await editor.apply(addName);
    expect(verify).toHaveBeenCalledWith(['ttl', 'add', DAISY, NAME, 'lit', 'Daisy', 'en', '', ''], TEXT, NAMED);
  });

  it('changes nothing when the new text says something else', async () => {
    verify.mockResolvedValue('different');
    expect(await editor.apply(addName)).toBe(false);
    expectNothingChanged();
    expect(showWarningMessage).toHaveBeenCalledOnce();
  });

  it('does not blame the change when the safety check could not finish', async () => {
    verify.mockResolvedValue('not finished');
    expect(await editor.apply(addName)).toBe(false);
    expectNothingChanged();
    expect(showWarningMessage).toHaveBeenCalledWith(expect.stringContaining('safety check could not finish'));
  });

  it('changes nothing when you typed in the meantime', async () => {
    const typed = TEXT + ':bella a :Cow .\n';
    verify.mockImplementation(async () => {
      document.type(typed);
      return 'as asked';
    });
    expect(await editor.apply(addName)).toBe(false);
    expectNothingChanged(typed);
  });

  it('changes nothing when another file is open by the time you answer', async () => {
    session.file = { ...session.file!, file: 'C:/farm/goats.ttl' };
    expect(await editor.apply(addName)).toBe(false);
    expectNothingChanged();
    expect(showWarningMessage).toHaveBeenCalledWith(expect.stringContaining('another file'));
  });

  it('changes nothing when you say no', async () => {
    const confirm = vi.fn(async () => false);
    expect(await editor.apply({ ...addName, confirm })).toBe(false);
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ text: NAMED }));
    expectNothingChanged();
  });

  it('changes nothing when VS Code does not accept it', async () => {
    vscode.workspace.applyEdit = async () => false;
    expect(await editor.apply(addName)).toBe(false);
    expectNothingChanged();
  });

  it('says why when the place cannot be changed safely', async () => {
    expect(await editor.apply({ ...addName, plan: () => ({ refusal: 'the name is not in this file' }) })).toBe(false);
    expect(showWarningMessage).toHaveBeenCalledWith('Nothing was changed: the name is not in this file.');
    expect(verify).not.toHaveBeenCalled();
    expectNothingChanged();
  });

  it('changes nothing in a file whose letters were not read correctly', async () => {
    const damaged = TEXT + ':cafe :name "Caf\uFFFD" .\n';
    document.type(damaged);
    expect(await editor.apply(addName)).toBe(false);
    expect(verify).not.toHaveBeenCalled();
    expectNothingChanged(damaged);
  });

  it('leaves files alone that are too large for VS Code to change', async () => {
    session.file.large = true;
    expect(await editor.apply(addName)).toBe(false);
    expect(vscode.workspace.openTextDocument).not.toHaveBeenCalled();
    expectNothingChanged();
  });

  it('saves the change too when you saved while it was being made', async () => {
    verify.mockImplementation(async () => {
      editor.savedDuringEdit(COWS);
      return 'as asked';
    });
    await editor.apply(addName);
    expect(document.save).toHaveBeenCalledOnce();
    expect(document.isDirty).toBe(false);
  });
});
