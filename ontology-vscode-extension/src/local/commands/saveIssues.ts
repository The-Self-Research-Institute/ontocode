import * as path from 'path';
import * as vscode from 'vscode';
import type { CheckedFile } from '../check/checkedFile';
import { Issue, kindName } from '../issues/issue';
import { plural } from '../numbers';

const SEVERITY_NAMES = ['Serious', 'Problem', 'Worth a look'];
const HEADINGS = ['File', 'New', 'How serious', 'Kind', 'Problem', 'Reason', 'Line', 'Web address'];
const BYTE_ORDER_MARK = '\ufeff';

export async function saveIssues(file: CheckedFile, target?: string): Promise<number | null> {
    const uri = target ? vscode.Uri.file(target) : await vscode.window.showSaveDialog({
        defaultUri: vscode.Uri.file(file.file.replace(/\.\w+$/, '-problems.csv')), filters: { 'Table for Excel (CSV)': ['csv'] }
    });
    if (!uri) { return null; }
    await vscode.workspace.fs.writeFile(uri, Buffer.from(issuesAsCsv(file)));
    void vscode.window.showInformationMessage('Saved ' + plural(file.issues.length, 'row') + ' to ' + path.basename(uri.fsPath) + '.');
    return file.issues.length;
}

export function issuesAsCsv(file: CheckedFile): string {
    const rows = [HEADINGS, ...file.issues.map(issue => rowOf(file, issue))];
    return BYTE_ORDER_MARK + rows.map(row => row.map(cell).join(',')).join('\r\n') + '\r\n';
}

function rowOf(file: CheckedFile, issue: Issue): string[] {
    return [
        path.basename(file.file),
        file.since && !(issue.fromRules && issue.isNew === undefined) ? (issue.isNew ? 'yes' : 'no') : '',
        SEVERITY_NAMES[issue.severity],
        kindName(issue.code),
        issue.text,
        issue.reasonsAreExamples ? '' : issue.reasons.map(r => r.text).join('; '),
        issue.range ? String(issue.range.start.line + 1) : '',
        issue.iri ?? ''
    ];
}

function cell(value: string): string {
    const safe = /^[=+\-@\t\r]/.test(value) ? '\'' + value : value;
    return '"' + safe.replace(/"/g, '""') + '"';
}
