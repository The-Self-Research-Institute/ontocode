import * as path from 'path';
import * as vscode from 'vscode';
import { ONTOLOGY_ENDINGS, ONTOLOGY_FILE, ONTOLOGY_GLOB } from '../documents';

const MOST_FILES = 200;

export async function pickOtherFile(file: string): Promise<string | undefined> {
    const found = await vscode.workspace.findFiles(ONTOLOGY_GLOB, '**/node_modules/**', MOST_FILES);
    const same = (uri: vscode.Uri): boolean => uri.fsPath.toLowerCase() === file.toLowerCase();
    const nearFirst = (uri: vscode.Uri): number => Number(path.dirname(uri.fsPath) !== path.dirname(file));
    const folderOf = (uri: vscode.Uri): string => path.dirname(vscode.workspace.asRelativePath(uri, false)).replace(/^\.$/, '');
    const items = found.filter(uri => !same(uri)).sort((a, b) => nearFirst(a) - nearFirst(b) || a.fsPath.localeCompare(b.fsPath))
        .map(uri => ({ label: path.basename(uri.fsPath), description: folderOf(uri), file: uri.fsPath }));
    const picked = await vscode.window.showQuickPick([...items, { label: 'Browse…', description: 'a file from another folder', file: '' }], {
        title: 'Compare ' + path.basename(file) + ' with…', placeHolder: 'Pick the other file, for example the earlier version', matchOnDescription: true
    });
    if (!picked) { return undefined; }
    return picked.file || browse(file);
}

async function browse(file: string): Promise<string | undefined> {
    const [uri] = await vscode.window.showOpenDialog({
        defaultUri: vscode.Uri.file(path.dirname(file)), filters: { 'Ontology files': ONTOLOGY_ENDINGS }, openLabel: 'Compare'
    }) ?? [];
    return uri && ONTOLOGY_FILE.test(uri.fsPath) ? uri.fsPath : undefined;
}
