import * as path from 'path';
import * as vscode from 'vscode';
import { ONTOLOGY_ENDINGS, ONTOLOGY_FILE, ONTOLOGY_GLOB } from '../documents';

const MOST_FILES = 200;

export async function pickOtherFile(file: string): Promise<string | undefined> {
    const found = await vscode.workspace.findFiles(ONTOLOGY_GLOB, '**/node_modules/**', MOST_FILES);
    const same = (uri: vscode.Uri): boolean => uri.fsPath.toLowerCase() === file.toLowerCase();
    const nearFirst = (uri: vscode.Uri): number => Number(path.dirname(uri.fsPath) !== path.dirname(file));
    const items = found.filter(uri => !same(uri)).sort((a, b) => nearFirst(a) - nearFirst(b) || a.fsPath.localeCompare(b.fsPath))
        .map(uri => ({ label: path.basename(uri.fsPath), description: folderOf(uri), file: uri.fsPath }));
    const picked = await vscode.window.showQuickPick([...items, { label: 'Browse…', description: 'a file from another folder', file: '' }], {
        title: 'Compare ' + path.basename(file) + ' with…', placeHolder: 'Pick the other file, for example the earlier version', matchOnDescription: true
    });
    if (!picked) { return undefined; }
    return picked.file || browse(file, 'Compare');
}

export async function pickFileToCheck(): Promise<string | undefined> {
    const found = await vscode.workspace.findFiles(ONTOLOGY_GLOB, '**/node_modules/**', MOST_FILES);
    if (!found.length) { return browse(undefined, 'Check'); }
    const items = found.sort((a, b) => a.fsPath.localeCompare(b.fsPath))
        .map(uri => ({ label: path.basename(uri.fsPath), description: folderOf(uri), file: uri.fsPath }));
    const picked = await vscode.window.showQuickPick([...items, { label: 'Browse…', description: 'a file from another folder', file: '' }], {
        title: 'Check which file?', placeHolder: 'Pick an ontology file', matchOnDescription: true
    });
    if (!picked) { return undefined; }
    return picked.file || browse(undefined, 'Check');
}

function folderOf(uri: vscode.Uri): string {
    return path.dirname(vscode.workspace.asRelativePath(uri, false)).replace(/^\.$/, '');
}

async function browse(near: string | undefined, openLabel: string): Promise<string | undefined> {
    const [uri] = await vscode.window.showOpenDialog({
        defaultUri: near ? vscode.Uri.file(path.dirname(near)) : undefined, filters: { 'Ontology files': ONTOLOGY_ENDINGS }, openLabel
    }) ?? [];
    return uri && ONTOLOGY_FILE.test(uri.fsPath) ? uri.fsPath : undefined;
}
