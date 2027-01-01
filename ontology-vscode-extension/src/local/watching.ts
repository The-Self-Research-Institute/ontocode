import * as vscode from 'vscode';
import { fingerprint } from './check/checkedFile';
import type { Checker } from './check/checker';
import type { Display } from './check/display';
import type { Session } from './check/session';
import { ONTOLOGY_FILE } from './documents';
import type { EditorPlaces } from './editor';
import type { FileEditor } from './fixing/fileEditor';
import { blocksOf } from './places';
import { checksOnOpen, checksOnSave } from './settings';

const LARGEST_OPENED = 5e6;
const AFTER_OPENING = 600;
const AFTER_TYPING = 500;
const AFTER_MOVING = 150;
const AFTER_UNDO = 300;

export interface Watched {
    session: Session;
    checker: Checker;
    display: Display;
    places: EditorPlaces;
    editor: FileEditor;
}

export class Watcher implements vscode.Disposable {
    private readonly timers = new Map<string, NodeJS.Timeout>();
    private readonly subscriptions: vscode.Disposable[];

    constructor(private readonly watched: Watched) {
        const { session, display, editor } = watched;
        this.subscriptions = [
            vscode.window.onDidChangeActiveTextEditor(active => this.opened(active)),
            vscode.window.onDidChangeVisibleTextEditors(editors => display.colour(editors)),
            vscode.window.onDidChangeTextEditorSelection(event => this.moved(event)),
            vscode.workspace.onDidChangeTextDocument(event => this.changed(event)),
            vscode.workspace.onDidSaveTextDocument(document => {
                editor.savedDuringEdit(document.fileName);
                this.saved(document);
            }),
            session.onDidChange(() => this.noticeMissedChange())
        ];
        this.opened(vscode.window.activeTextEditor);
    }

    dispose(): void {
        this.timers.forEach(timer => clearTimeout(timer));
        this.subscriptions.forEach(subscription => subscription.dispose());
    }

    private opened(active: vscode.TextEditor | undefined): void {
        const { checker, places } = this.watched;
        const document = active?.document;
        if (!document || places.moving || !checksOnOpen() || !checker.available || !this.isUnchecked(document)) { return; }
        this.later('open', AFTER_OPENING, () => {
            const stillOpen = vscode.window.activeTextEditor?.document === document;
            if (stillOpen && this.isUnchecked(document)) { void checker.check({ file: document.fileName }); }
        });
    }

    private isUnchecked(document: vscode.TextDocument): boolean {
        return document.uri.scheme === 'file' && ONTOLOGY_FILE.test(document.fileName)
            && !this.watched.checker.checkedFiles.has(document.fileName) && document.getText().length <= LARGEST_OPENED;
    }

    private saved(document: vscode.TextDocument): void {
        const { session, checker } = this.watched;
        const isShown = session.file?.file === document.fileName;
        if (isShown) {
            session.fixes.clear();
            session.refresh();
        }
        if (!checksOnSave()) { return; }
        const filesWithTheseRules = checker.rules.filesUsing(document.fileName);
        const isImported = session.file?.nearby.some(other => other.fileName === document.fileName) ?? false;
        filesWithTheseRules.forEach(file => checker.checkedFiles.delete(file));
        const isActive = vscode.window.activeTextEditor?.document === document;
        if (checker.checkedFiles.has(document.fileName) && (isShown || isActive)) {
            void checker.check({ file: document.fileName });
        } else if (session.file && (isImported || filesWithTheseRules.has(session.file.file))) {
            void checker.check({ file: session.file.file });
        }
    }

    private changed({ document, reason, contentChanges }: vscode.TextDocumentChangeEvent): void {
        const { session, checker } = this.watched;
        if (session.file?.file !== document.fileName || !contentChanges.length) { return; }
        this.later('typing', AFTER_TYPING, () => this.compareText(document));
        if (reason === undefined || !session.fixes.any) { return; }
        const text = document.getText();
        const moved = reason === vscode.TextDocumentChangeReason.Undo ? session.fixes.undo(text) : session.fixes.redo(text);
        if (moved) { this.later('undo', AFTER_UNDO, () => { void checker.check({ file: document.fileName }); }); }
    }

    private noticeMissedChange(): void {
        const { file } = this.watched.session;
        const document = file && !file.large && !file.stale
            ? vscode.workspace.textDocuments.find(d => d.fileName === file.file) : undefined;
        if (document) { this.later('typing', AFTER_TYPING, () => this.compareText(document)); }
    }

    private compareText(document: vscode.TextDocument): void {
        const { session, checker, display } = this.watched;
        const { file } = session;
        if (file?.file !== document.fileName || file.seen === undefined) { return; }
        const text = fingerprint(document, file.large);
        if (text === checker.beingChecked) { return; }
        const stale = text !== file.seen;
        if (stale && !document.isDirty && checksOnSave()) {
            void checker.check({ file: document.fileName });
            return;
        }
        if (stale === file.stale) { return; }
        file.stale = stale;
        display.update();
        session.refresh();
    }

    private moved({ textEditor, kind, selections }: vscode.TextEditorSelectionChangeEvent): void {
        const { session, places } = this.watched;
        const { document } = textEditor;
        const byHand = kind === vscode.TextEditorSelectionChangeKind.Mouse || kind === vscode.TextEditorSelectionChangeKind.Keyboard;
        if (!byHand || places.moving || session.file?.file !== document.fileName) { return; }
        this.later('move', AFTER_MOVING, () => {
            const iri = this.nameAround(document, document.offsetAt(selections[0].active));
            if (iri && iri !== session.selected) { session.select(iri); }
        });
    }

    private nameAround(document: vscode.TextDocument, offset: number): string | null {
        const known = this.watched.session.file?.byIri;
        let best: { iri: string; length: number } | null = null;
        for (const [iri, { start, nameEnd, end }] of blocksOf(document)) {
            const stop = end || nameEnd;
            const holds = start <= offset && offset <= stop && known?.has(iri);
            if (holds && (!best || stop - start < best.length)) { best = { iri, length: stop - start }; }
        }
        return best?.iri ?? null;
    }

    private later(name: string, milliseconds: number, action: () => void): void {
        clearTimeout(this.timers.get(name));
        this.timers.set(name, setTimeout(action, milliseconds));
    }
}
