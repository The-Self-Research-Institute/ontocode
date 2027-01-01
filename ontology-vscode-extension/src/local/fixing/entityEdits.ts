import * as path from 'path';
import * as vscode from 'vscode';
import { localName, suggestLabel } from '../../../webview-src/utils/healthLabelSuggestion';
import type { CheckedFile } from '../check/checkedFile';
import type { Session } from '../check/session';
import { ChangePlan, StatementObject, applyChanges } from '../text/change';
import { WrittenLabel, addStatement, changeText, commonLabelLanguage, labelsOf, renameEntity, splitPredicate } from '../text/edits';
import { RDFS } from '../text/format';
import { compareNames } from '../views/outline';
import type { FileEditor } from './fileEditor';

const LABEL = RDFS + 'label';
const SAFE_NAME = /^[A-Za-z_][\w-]*(\.[\w-]+)*$/;

export class EntityEdits {
    constructor(private readonly session: Session, private readonly editor: FileEditor) { }

    async addLabel(iri: string, given?: string): Promise<boolean> {
        const file = this.editable();
        if (!file) { return false; }
        const language = commonLabelLanguage(await textOf(file));
        const text = (given ?? await vscode.window.showInputBox({
            title: 'Add a label to ' + localName(iri), value: suggestLabel(iri),
            prompt: 'Adds one line to ' + path.basename(file.file) + (language ? ' (language: ' + language + ')' : '')
                + '. Undo and Save work as usual.'
        }))?.trim();
        return text ? this.add(file.file, iri, LABEL, { text, language }, 'label added', 'MISSING_LABEL') : false;
    }

    async addLabels(labels: Array<{ iri: string; text: string }>, confirm: (language: string) => Promise<boolean>): Promise<boolean> {
        const file = this.editable();
        if (!file || !labels.length) { return false; }
        const language = commonLabelLanguage(await textOf(file));
        return this.editor.apply({
            on: file.file, action: 'add-labels', subject: labels[0].iri, predicate: LABEL, object: { text: '', language },
            replacement: labels.flatMap(({ iri, text }) => [iri, text]).join('\u0001'),
            plan: content => addLabelsTo(content, labels, language),
            confirm: () => confirm(language),
            done: checked => {
                labels.forEach(({ iri }) => markFixed(checked, iri, 'MISSING_LABEL', 'label added'));
                return labels.length === 1 ? '1 label added' : labels.length + ' labels added';
            }
        });
    }

    async changeLabel(iri: string, given?: string): Promise<boolean> {
        const file = this.editable();
        if (!file) { return false; }
        const labels = labelsOf(await textOf(file), iri);
        if (!labels.length) { return this.addLabel(iri, given); }
        const label = labels.length === 1 || given !== undefined ? labels[0] : await pickLabel(labels);
        if (!label) { return false; }
        const text = given ?? await vscode.window.showInputBox({
            title: 'Change the label of ' + localName(iri), value: label.text, prompt: 'Undo and Save work as usual.'
        });
        if (!text || text === label.text) { return false; }
        return this.editor.apply({
            on: file.file, action: 'change', subject: iri, predicate: LABEL, object: label, replacement: text,
            plan: content => changeText(content, iri, LABEL, label, text),
            done: checked => {
                const entity = checked.byIri.get(iri);
                if (entity) { entity.label = text; }
                return localName(iri) + ': label changed to ' + text;
            }
        });
    }

    async rename(iri: string, given?: string): Promise<boolean> {
        const file = this.editable();
        if (!file) { return false; }
        const oldName = localName(iri);
        const start = iri.slice(0, iri.length - oldName.length);
        const name = given ?? await vscode.window.showInputBox({
            title: 'Rename ' + oldName, value: oldName,
            prompt: 'Changes the web address everywhere in ' + path.basename(file.file) + '. Other files that use it are not changed. '
                + 'To change only the visible name, use “Change the label”.',
            validateInput: value => {
                if (!SAFE_NAME.test(value)) { return 'Use letters, numbers, - and _ only'; }
                return value !== oldName && file.byIri.has(start + value) ? 'This name is already used' : undefined;
            }
        });
        return name && name !== oldName
            ? this.renameTo(file.file, iri, start + name, false, () => oldName + ' renamed to ' + name) : false;
    }

    async useSuggestion(iri: string, suggestion: string, code: string): Promise<boolean> {
        const current = this.editable();
        if (!current) { return false; }
        return this.renameTo(current.file, iri, suggestion, true, file => {
            const description = localName(iri) + ' changed to ' + localName(suggestion);
            markFixed(file, iri, code, description);
            return description;
        });
    }

    async splitWord(iri: string, into: string[], code: string): Promise<boolean> {
        const current = this.editable();
        if (!current) { return false; }
        return this.editor.apply({
            on: current.file, action: 'split', subject: iri, replacement: into.join(' '), plan: text => splitPredicate(text, iri, into),
            done: file => {
                const description = localName(iri) + ' changed to ' + into.map(localName).join(' and ');
                markFixed(file, iri, code, description);
                return description;
            }
        });
    }

    async addParent(iri: string, given?: string): Promise<boolean> {
        const file = this.editable();
        if (!file) { return false; }
        const parent = given ?? await this.pickParent(file, iri);
        return parent ? this.add(file.file, iri, RDFS + 'subClassOf', { iri: parent }, 'parent added') : false;
    }

    private editable(): CheckedFile | null {
        const { file } = this.session;
        return file && this.editor.canEdit(file) ? file : null;
    }

    private add(on: string, iri: string, predicate: string, object: StatementObject, what: string, solves?: string): Promise<boolean> {
        return this.editor.apply({
            on, action: 'add', subject: iri, predicate, object,
            plan: text => addStatement(text, iri, predicate, object),
            done: file => {
                const description = this.session.name(iri) + ': ' + what;
                if (solves) { markFixed(file, iri, solves, description); }
                return description;
            }
        });
    }

    private renameTo(on: string, iri: string, to: string, allowExisting: boolean, done: (file: CheckedFile) => string): Promise<boolean> {
        return this.editor.apply({
            on, action: 'rename', subject: iri, replacement: to, plan: text => renameEntity(text, iri, to, allowExisting), done
        });
    }

    private async pickParent(file: CheckedFile, iri: string): Promise<string | undefined> {
        const classes = file.entities.filter(e => e.kind === 'class' && e.iri !== iri)
            .map(e => ({ label: this.session.name(e.iri), detail: e.iri }))
            .sort((a, b) => compareNames(a.label, b.label));
        const title = this.session.name(iri) + ' is a kind of';
        return (await vscode.window.showQuickPick(classes, { title, placeHolder: 'Pick the parent class', matchOnDetail: true }))?.detail;
    }
}

function addLabelsTo(content: string, labels: Array<{ iri: string; text: string }>, language: string): ChangePlan {
    let text = content;
    for (const label of labels) {
        const plan = addStatement(text, label.iri, LABEL, { text: label.text, language });
        if (!plan.changes) { return plan; }
        text = applyChanges(text, plan.changes);
    }
    let start = 0;
    while (start < content.length && content[start] === text[start]) { start++; }
    let end = 0;
    while (end < content.length - start && content[content.length - 1 - end] === text[text.length - 1 - end]) { end++; }
    return { changes: [{ start, end: content.length - end, text: text.slice(start, text.length - end) }] };
}

function markFixed(file: CheckedFile, iri: string, code: string, description: string): void {
    for (const issue of file.issues.filter(i => i.iri === iri && i.code === code)) { issue.fixed = description; }
}

async function textOf(file: CheckedFile): Promise<string> {
    return (await vscode.workspace.openTextDocument(file.file)).getText();
}

async function pickLabel(labels: WrittenLabel[]): Promise<WrittenLabel | undefined> {
    const items = labels.map(label => ({ label: label.text, description: label.language, written: label }));
    return (await vscode.window.showQuickPick(items, { title: 'Which label?' }))?.written;
}
