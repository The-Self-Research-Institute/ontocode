import { readFileSync } from 'fs';
import path from 'path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { startLocalCheck } from '../../src/local';

const { contributes } = JSON.parse(readFileSync(path.resolve(__dirname, '../../package.json'), 'utf8'));
const VIEWS = ['ontocode.issues', 'ontocode.entities', 'ontocode.details', 'ontocode.graph', 'ontocode.problem'];

describe('starting the checks without sign-in', () => {
  const registered = new Set<string>();
  const shown = new Set<string>();
  const lines: string[] = [];
  const disposable = { dispose: vi.fn() };
  const context = {
    extensionPath: 'C:/studio',
    extensionUri: vscode.Uri.file('C:/studio'),
    subscriptions: [] as vscode.Disposable[],
  } as unknown as vscode.ExtensionContext;
  const register = (id: string) => {
    registered.add(id);
    return disposable;
  };
  const show = (id: string) => {
    shown.add(id);
    return { ...disposable, onDidChangeVisibility: () => disposable };
  };

  beforeEach(() => {
    registered.clear();
    shown.clear();
    lines.length = 0;
    vscode.commands.registerCommand = register;
    vscode.window.createOutputChannel = () => ({ appendLine: (line: string) => lines.push(line), dispose() {} });
    vscode.window.createTreeView = show;
    vscode.window.registerWebviewViewProvider = show;
    for (const event of ['ActiveTextEditor', 'TextEditorSelection']) {
      vscode.window['onDidChange' + event] = () => disposable;
    }
    for (const event of ['onDidChangeTextDocument', 'onDidSaveTextDocument']) {
      vscode.workspace[event] = () => disposable;
    }
    for (const kind of ['Definition', 'Reference', 'CodeActions']) {
      vscode.languages['register' + kind + 'Provider'] = () => disposable;
    }
  });

  it('fills every new view and gives every button there something to do', () => {
    startLocalCheck(context);
    expect(lines).toEqual([]);
    expect([...shown].sort()).toEqual([...VIEWS].sort());
    const buttons = [
      ...Object.values<{ command: string; when?: string }[]>(contributes.menus).flat()
        .filter(({ when }) => VIEWS.some((view) => when?.includes(view))).map(({ command }) => command),
      ...contributes.viewsWelcome.filter(({ view }: { view: string }) => VIEWS.includes(view))
        .flatMap(({ contents }: { contents: string }) => [...contents.matchAll(/command:([\w.]+)/g)].map((match) => match[1])),
    ];
    expect(buttons.length).toBeGreaterThan(20);
    expect(buttons.filter((command) => !registered.has(command))).toEqual([]);
  });

  it('opens the guide of this extension inside VS Code from the help button', async () => {
    const actions = new Map<string, () => unknown>();
    vscode.commands.registerCommand = (id: string, action: () => unknown) => {
      actions.set(id, action);
      return disposable;
    };
    const run = vi.fn(async () => undefined);
    vscode.commands.executeCommand = run;
    startLocalCheck(context);
    await actions.get('ontocode.openHelp')?.();
    expect(run).toHaveBeenLastCalledWith('markdown.showPreview', vscode.Uri.joinPath(context.extensionUri, 'readme.md'));
  });

  it('does not stop the rest of Studio when something goes wrong here', () => {
    vscode.commands.registerCommand = () => { throw new Error('command \'ontocode.check\' already exists'); };
    expect(() => startLocalCheck(context)).not.toThrow();
    expect(lines).toEqual([expect.stringContaining('command \'ontocode.check\' already exists')]);
  });
});
