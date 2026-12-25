import * as vscode from 'vscode';
import { indexOfDocument } from '../entityIndex';
import type { FolderSearch } from './folderSearch';

export class NavigationProvider implements vscode.DefinitionProvider, vscode.ReferenceProvider {
    constructor(private readonly search: FolderSearch) { }

    async provideDefinition(document: vscode.TextDocument, position: vscode.Position,
        token: vscode.CancellationToken): Promise<vscode.Location[] | null> {
        const iri = nameAt(document, position);
        return iri ? this.search.definitions(document, iri, token) : null;
    }

    async provideReferences(document: vscode.TextDocument, position: vscode.Position, context: vscode.ReferenceContext,
        token: vscode.CancellationToken): Promise<vscode.Location[] | null> {
        const iri = nameAt(document, position);
        return iri ? this.search.uses(document, iri, context.includeDeclaration, token) : null;
    }
}

function nameAt(document: vscode.TextDocument, position: vscode.Position): string | undefined {
    return indexOfDocument(document).at(document.offsetAt(position))?.iri;
}
