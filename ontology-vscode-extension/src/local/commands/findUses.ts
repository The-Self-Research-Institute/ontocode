import * as vscode from 'vscode';
import type { Session } from '../check/session';
import type { EditorPlaces } from '../editor';
import type { FolderSearch } from '../navigation/folderSearch';

export async function findUses(session: Session, places: EditorPlaces, search: FolderSearch, iri: string): Promise<number> {
    const { file } = session;
    if (!file) { return 0; }
    if (file.large) {
        void vscode.window.showInformationMessage('Finding all uses works in files up to 50 MB.');
        return 0;
    }
    const document = await vscode.workspace.openTextDocument(file.file);
    const uses = await search.uses(document, iri, true);
    if (!uses.length) {
        void vscode.window.showInformationMessage(session.name(iri) + ' is not used in this folder.');
        return 0;
    }
    await places.select(iri);
    await vscode.window.showTextDocument(document, { preview: true });
    const [definition] = await search.definitions(document, iri);
    const isHere = (location?: vscode.Location): boolean => location?.uri.toString() === document.uri.toString();
    const start = isHere(definition) ? definition : uses.find(isHere) ?? uses[0];
    await vscode.commands.executeCommand('editor.action.showReferences', document.uri, start.range.start, uses);
    return uses.length;
}
