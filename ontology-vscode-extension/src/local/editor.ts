import * as vscode from 'vscode';
import type { CheckedFile } from './check/checkedFile';
import type { Session } from './check/session';
import { isLarge, openText } from './documents';
import { findEntity } from './places';

const SETTLE_TIME = 400;

export class EditorPlaces {
    moving = false;

    constructor(private readonly session: Session) { }

    async select(iri: string): Promise<void> {
        this.session.select(iri);
        const file = this.session.file;
        const document = file ? await this.visibleText(file) : null;
        const range = document ? findEntity(document, iri) : null;
        if (range) { await this.reveal(range); }
    }

    async reveal(range: vscode.Range, uri?: vscode.Uri): Promise<void> {
        const file = uri?.fsPath ?? this.session.file?.file;
        if (!file) { return; }
        this.moving = true;
        try {
            await showPlace(file, range);
        } finally {
            setTimeout(() => { this.moving = false; }, SETTLE_TIME);
        }
    }

    private async visibleText(file: CheckedFile): Promise<Awaited<ReturnType<typeof openText>> | null> {
        const editor = vscode.window.visibleTextEditors.find(e => e.document.fileName === file.file);
        if (editor) { return editor.document; }
        return file.large ? openText(file.file) : null;
    }
}

async function showPlace(file: string, range: vscode.Range): Promise<void> {
    if (isLarge(file)) {
        await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(file), { selection: range, preview: false });
        return;
    }
    const visible = vscode.window.visibleTextEditors.find(e => e.document.fileName.toLowerCase() === file.toLowerCase());
    const editor = visible ?? await vscode.window.showTextDocument(vscode.Uri.file(file), { preview: true, preserveFocus: true });
    editor.selection = new vscode.Selection(range.start, range.end);
    editor.revealRange(range, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
}
