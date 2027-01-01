import * as vscode from 'vscode';
import type { CheckedFile } from '../check/checkedFile';
import type { Checker } from '../check/checker';
import type { Display } from '../check/display';
import type { Session } from '../check/session';
import type { EditorPlaces } from '../editor';
import type { Helper } from '../helper';
import { wholeLine } from '../places';
import { ChangePlan, StatementObject, TextChange, applyChanges } from '../text/change';
import { formatOf } from '../text/format';
import { moveMarks } from './moveMarks';

const UNREADABLE_LETTER = '\uFFFD';

export interface Proposal {
    file: CheckedFile;
    document: vscode.TextDocument;
    text: string;
    changes: TextChange[];
    abandoned?: () => boolean;
}

export interface EditRequest {
    on: string;
    action: 'add' | 'add-labels' | 'remove' | 'change' | 'rename' | 'split';
    subject: string;
    predicate?: string;
    object?: StatementObject;
    replacement?: string;
    plan: (text: string) => ChangePlan;
    confirm?: (proposal: Proposal) => Promise<boolean>;
    done: (file: CheckedFile) => string;
}

export interface EditServices {
    helper: Helper;
    session: Session;
    checker: Checker;
    display: Display;
    places: EditorPlaces;
}

export class FileEditor {
    private editing: { file: string; saveAfter: boolean } | null = null;

    constructor(private readonly services: EditServices) { }

    savedDuringEdit(file: string): void {
        if (this.editing?.file === file) { this.editing.saveAfter = true; }
    }

    canEdit(file: CheckedFile): boolean {
        if (file.large) { return refuse('VS Code does not let extensions change files above 50 MB'); }
        return file.editable || refuse('this kind of file can be checked, but not changed from here. Please change the text yourself');
    }

    async apply(request: EditRequest): Promise<boolean> {
        const { file } = this.services.session;
        if (file?.file !== request.on) { return refuse('you moved to another file while this edit was open. Go back and try again'); }
        if (!this.canEdit(file)) { return false; }
        const editing = { file: file.file, saveAfter: false };
        this.editing = editing;
        try {
            const document = await vscode.workspace.openTextDocument(file.file);
            const changed = await this.change(file, document, request);
            if (changed && editing.saveAfter && document.isDirty) { await document.save(); }
            return changed;
        } finally {
            if (this.editing === editing) { this.editing = null; }
        }
    }

    private async change(file: CheckedFile, document: vscode.TextDocument, request: EditRequest): Promise<boolean> {
        const before = document.getText();
        if (before.includes(UNREADABLE_LETTER)) { return refuse('some letters in this file could not be read. Reopen it with its own encoding first'); }
        const { changes, refusal } = request.plan(before);
        if (!changes) {
            return refuse(file.style
                ? 'only files written as RDF/XML or Turtle can be changed here, and this one is written in ' + file.style : refusal);
        }
        const text = applyChanges(before, changes);
        let abandoned = false;
        const answer = request.confirm?.({ file, document, text, changes, abandoned: () => abandoned });
        const verdict = await this.services.helper.verify(verifyArguments(before, request), before, text);
        if (verdict !== 'as asked') {
            abandoned = true;
            return refuse(verdict === 'different' ? 'the new text did not say exactly what you asked for'
                : 'the safety check could not finish. Close other programs and try again');
        }
        if (answer && !await answer) {
            this.services.display.update();
            return false;
        }
        if (document.getText() !== before) { return refuse('the text changed in the meantime'); }
        if (!await applyToDocument(document, changes)) { return refuse('VS Code did not accept the edit'); }
        moveMarks(file.issues, before, text, changes);
        this.services.session.fixes.record(request.done(file), before, text);
        await this.services.places.reveal(changedLine(document, changes[0]));
        this.services.display.update();
        this.services.session.refresh();
        void this.services.checker.check({ file: file.file });
        return true;
    }
}

function refuse(why: string): false {
    void vscode.window.showWarningMessage('Nothing was changed: ' + why + '.');
    return false;
}

async function applyToDocument(document: vscode.TextDocument, changes: TextChange[]): Promise<boolean> {
    const edit = new vscode.WorkspaceEdit();
    for (const { start, end, text } of changes) {
        edit.replace(document.uri, new vscode.Range(document.positionAt(start), document.positionAt(end)), text);
    }
    return vscode.workspace.applyEdit(edit);
}

function changedLine(document: vscode.TextDocument, { start, end, text }: TextChange): vscode.Range {
    const firstName = Math.max(0, text.search(/<\w|\w+:|</));
    const { line } = document.positionAt(start + firstName);
    const opensTag = end > start && text.startsWith('>');
    return wholeLine(document, Math.min(document.lineCount - 1, line + (opensTag ? 1 : 0)));
}

function verifyArguments(text: string, request: EditRequest): string[] {
    const { action, subject, predicate = '', object, replacement = '' } = request;
    const kind = !object ? '' : object.iri === undefined ? 'lit' : 'iri';
    return [formatOf(text) === 'xml' ? 'xml' : 'ttl', action, subject, predicate, kind,
        object?.iri ?? object?.text ?? '', object?.language ?? '', '', replacement];
}
