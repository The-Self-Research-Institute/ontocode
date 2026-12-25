import * as fs from 'fs';
import * as vscode from 'vscode';
import { LineStarts } from './lineStarts';

export const ONTOLOGY_FILE = /\.(owl|ttl|rdf)$/i;
export const ONTOLOGY_GLOB = '**/*.{owl,ttl,rdf}';
export const LARGEST_EDITABLE = 50 * 1024 * 1024;

export interface OntologyText {
    readonly fileName: string;
    readonly uri: vscode.Uri;
    readonly version: number;
    readonly isDirty: boolean;
    readonly lineCount: number;
    getText(): string;
    positionAt(offset: number): vscode.Position;
    lineAt(line: number): { text: string; firstNonWhitespaceCharacterIndex: number };
}

export class TextSnapshot implements OntologyText {
    readonly isDirty = false;
    readonly uri: vscode.Uri;
    private readonly lines: LineStarts;

    constructor(readonly fileName: string, private readonly text: string, readonly version = 0) {
        this.uri = vscode.Uri.file(fileName);
        this.lines = new LineStarts(text);
    }

    get lineCount(): number {
        return this.lines.count;
    }

    getText(): string {
        return this.text;
    }

    positionAt(offset: number): vscode.Position {
        return this.lines.positionAt(offset);
    }

    lineAt(line: number): { text: string; firstNonWhitespaceCharacterIndex: number } {
        const end = line + 1 < this.lines.count ? this.lines.startOf(line + 1) - 1 : this.text.length;
        const text = this.text.slice(this.lines.startOf(line), end).replace(/\r$/, '');
        return { text, firstNonWhitespaceCharacterIndex: Math.max(0, text.search(/\S/)) };
    }
}

let lastLarge: TextSnapshot | null = null;

export function isLarge(file: string): boolean {
    try {
        return fs.statSync(file).size > LARGEST_EDITABLE;
    } catch {
        return false;
    }
}

export async function openText(file: string): Promise<OntologyText> {
    if (!isLarge(file)) { return vscode.workspace.openTextDocument(file); }
    const changed = fs.statSync(file).mtimeMs;
    if (lastLarge?.fileName !== file || lastLarge.version !== changed) {
        lastLarge = new TextSnapshot(file, fs.readFileSync(file, 'utf8'), changed);
    }
    return lastLarge;
}

export async function currentOntology(): Promise<OntologyText | null> {
    const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
    if (input instanceof vscode.TabInputText && input.uri.scheme === 'file' && ONTOLOGY_FILE.test(input.uri.fsPath)) {
        return openText(input.uri.fsPath);
    }
    const editor = vscode.window.activeTextEditor ?? vscode.window.visibleTextEditors[0];
    return editor && ONTOLOGY_FILE.test(editor.document.fileName) ? editor.document : null;
}
