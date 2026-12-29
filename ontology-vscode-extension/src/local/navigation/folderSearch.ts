import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { localName } from '../../../webview-src/utils/healthLabelSuggestion';
import { ONTOLOGY_FILE, ONTOLOGY_GLOB } from '../documents';
import { EntityIndex, indexOf, indexOfDocument } from '../entityIndex';

const LARGEST_SEARCHED = 20e6;
const MOST_FILES = 300;
const MOST_FOLDER_ENTRIES = 2000;

interface SearchedFile {
    uri: vscode.Uri;
    index: EntityIndex;
}

export class FolderSearch {
    constructor(private readonly log: (text: string) => void) { }

    async definitions(document: vscode.TextDocument, iri: string, token?: vscode.CancellationToken): Promise<vscode.Location[]> {
        const found = (await this.filesNaming(document, iri, token)).flatMap(({ uri, index }) => {
            const definition = index.definition(iri);
            return definition ? [{ uri, declared: definition.declared, range: index.rangeOf(definition.use) }] : [];
        });
        const declared = found.filter(d => d.declared);
        const here = declared.filter(d => d.uri.toString() === document.uri.toString());
        const best = [here, declared, found].find(list => list.length) ?? [];
        return best.map(({ uri, range }) => new vscode.Location(uri, range));
    }

    async uses(document: vscode.TextDocument, iri: string, withDefinition: boolean, token?: vscode.CancellationToken): Promise<vscode.Location[]> {
        return (await this.filesNaming(document, iri, token)).flatMap(({ uri, index }) => {
            const definition = index.definition(iri)?.use;
            return index.uses(iri).filter(use => withDefinition || use !== definition)
                .map(use => new vscode.Location(uri, index.rangeOf(use)));
        });
    }

    private async filesNaming(document: vscode.TextDocument, iri: string, token?: vscode.CancellationToken): Promise<SearchedFile[]> {
        const found: SearchedFile[] = [{ uri: document.uri, index: indexOfDocument(document) }];
        const name = localName(iri);
        const tooLarge: string[] = [];
        for (const uri of await otherFiles(document)) {
            if (token?.isCancellationRequested) { break; }
            const result = await searchFile(uri, name).catch(() => null);
            if (result === 'too large') { tooLarge.push(path.basename(uri.fsPath)); } else if (result) { found.push({ uri, index: result }); }
        }
        if (tooLarge.length) { this.log('Not searched, larger than 20 MB: ' + tooLarge.join(', ')); }
        return found;
    }
}

async function searchFile(uri: vscode.Uri, name: string): Promise<EntityIndex | 'too large' | null> {
    const open = vscode.workspace.textDocuments.find(d => d.uri.fsPath.toLowerCase() === uri.fsPath.toLowerCase());
    if (open) { return open.getText().includes(name) ? indexOfDocument(open) : null; }
    const { size, mtimeMs } = await fs.promises.stat(uri.fsPath);
    if (size > LARGEST_SEARCHED) { return 'too large'; }
    const text = await fs.promises.readFile(uri.fsPath, 'utf8');
    return text.includes(name) ? indexOf(uri.toString(), 'm' + mtimeMs + '/' + size, text) : null;
}

async function otherFiles(document: vscode.TextDocument): Promise<vscode.Uri[]> {
    const files = new Map<string, vscode.Uri>();
    const add = (uri: vscode.Uri): void => {
        if (ONTOLOGY_FILE.test(uri.fsPath)) { files.set(uri.fsPath.toLowerCase(), uri); }
    };
    if (vscode.workspace.getWorkspaceFolder(document.uri)) {
        (await vscode.workspace.findFiles(ONTOLOGY_GLOB, '**/node_modules/**', MOST_FILES)).forEach(add);
    }
    const folder = path.dirname(document.uri.fsPath);
    const names = await fs.promises.readdir(folder).catch(() => []);
    names.slice(0, MOST_FOLDER_ENTRIES).forEach(name => add(vscode.Uri.file(path.join(folder, name))));
    files.delete(document.uri.fsPath.toLowerCase());
    return [...files.values()].slice(0, MOST_FILES);
}
