export class Position {
  constructor(
    readonly line: number,
    readonly character: number,
  ) {}
}

export class Range {
  readonly start: Position;
  readonly end: Position;

  constructor(start: Position | number, end: Position | number, endLine?: number, endCharacter?: number) {
    this.start = typeof start === 'number' ? new Position(start, end as number) : start;
    this.end = typeof start === 'number' ? new Position(endLine, endCharacter) : (end as Position);
  }

  intersection(other: Range): Range | undefined {
    const isBefore = (a: Position, b: Position) => a.line < b.line || (a.line === b.line && a.character < b.character);
    const start = isBefore(this.start, other.start) ? other.start : this.start;
    const end = isBefore(this.end, other.end) ? this.end : other.end;
    return isBefore(end, start) ? undefined : new Range(start, end);
  }
}

export class Selection extends Range {}

export class Uri {
  readonly scheme = 'file';

  private constructor(readonly fsPath: string) {}

  static file(fsPath: string): Uri {
    return new Uri(fsPath);
  }

  static parse(value: string): Uri {
    return new Uri(value);
  }

  static joinPath(base: Uri, ...parts: string[]): Uri {
    return new Uri([base.fsPath, ...parts].join('/'));
  }

  toString(): string {
    return 'file:///' + this.fsPath;
  }
}

export class EventEmitter<T> {
  private readonly listeners = new Set<(value: T) => void>();

  readonly event = (listener: (value: T) => void) => {
    this.listeners.add(listener);
    return { dispose: () => this.listeners.delete(listener) };
  };

  fire(value?: T): void {
    this.listeners.forEach((listener) => listener(value));
  }

  dispose(): void {
    this.listeners.clear();
  }
}

export class Location {
  constructor(
    readonly uri: Uri,
    readonly range: Range,
  ) {}
}

export class DiagnosticRelatedInformation {
  constructor(
    readonly location: Location,
    readonly message: string,
  ) {}
}

export class Diagnostic {
  source?: string;
  relatedInformation?: DiagnosticRelatedInformation[];

  constructor(
    readonly range: Range,
    readonly message: string,
    readonly severity: number,
  ) {}
}

export class WorkspaceEdit {
  readonly replacements: { uri: Uri; range: Range; text: string }[] = [];

  replace(uri: Uri, range: Range, text: string): void {
    this.replacements.push({ uri, range, text });
  }
}

export class CodeAction {
  command?: Command;
  isPreferred?: boolean;

  constructor(
    readonly title: string,
    readonly kind: string,
  ) {}
}

export class TabInputText {
  constructor(readonly uri: Uri) {}
}

export class ThemeColor {
  constructor(readonly id: string) {}
}

export class ThemeIcon {
  constructor(
    readonly id: string,
    readonly color?: ThemeColor,
  ) {}
}

export class TreeItem {
  iconPath?: ThemeIcon;
  description?: string;
  tooltip?: string;
  contextValue?: string;
  command?: Command;

  constructor(
    readonly label: string,
    readonly collapsibleState: TreeItemCollapsibleState,
  ) {}
}

export enum TreeItemCollapsibleState {
  None,
  Collapsed,
  Expanded,
}

export interface TreeDataProvider<T> {
  getTreeItem(row: T): TreeItem;
  getChildren(row?: T): T[];
}

export interface Disposable {
  dispose(): unknown;
}

export interface Command {
  command: string;
  title: string;
  arguments?: unknown[];
}

export type CancellationToken = any;
export type TextEditorDecorationType = any;
export type CodeActionProvider = any;
export type DefinitionProvider = any;
export type DocumentFilter = any;
export type ExtensionContext = any;
export type QuickPick<T> = any;
export type QuickPickItem = any;
export type ReferenceContext = any;
export type ReferenceProvider = any;
export type TextDocument = any;
export type TextDocumentChangeEvent = any;
export type TextEditor = any;
export type TextEditorSelectionChangeEvent = any;
export type TreeView<T> = any;
export type ViewBadge = any;
export type Webview = any;
export type WebviewOptions = any;
export type WebviewPanel = any;
export type WebviewView = any;
export type WebviewViewProvider = any;

export const CodeActionKind = { QuickFix: 'quickfix' };
export const DiagnosticSeverity = { Error: 0, Warning: 1, Information: 2, Hint: 3 };
export const ProgressLocation = { Notification: 15 };
export const TextDocumentChangeReason = { Undo: 1, Redo: 2 };
export const TextEditorRevealType = { InCenterIfOutsideViewport: 2 };
export const TextEditorSelectionChangeKind = { Keyboard: 1, Mouse: 2, Command: 3 };
export const StatusBarAlignment = { Left: 1, Right: 2 };
export const ViewColumn = { One: 1, Beside: -2 };

const nothing = async (): Promise<undefined> => undefined;

export const commands: any = { executeCommand: nothing };
export const env: any = { openExternal: nothing };
export const extensions: any = { getExtension: () => undefined };
export const languages: any = { createDiagnosticCollection: () => ({ set() {}, dispose() {} }) };
export const window: any = {
  createStatusBarItem: () => ({ show() {}, dispose() {} }),
  createTextEditorDecorationType: () => ({ dispose() {} }),
  onDidChangeVisibleTextEditors: () => ({ dispose() {} }),
  showErrorMessage: nothing,
  showInformationMessage: nothing,
  tabGroups: { activeTabGroup: {} },
  visibleTextEditors: [],
};
export const workspace: any = {
  getConfiguration: () => ({ get: (_name: string, usual: unknown) => usual }),
  openTextDocument: nothing,
  textDocuments: [],
};
