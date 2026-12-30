import * as vscode from 'vscode';
import { localName } from '../../../webview-src/utils/healthLabelSuggestion';
import type { Session } from '../check/session';
import type { Issue } from '../issues/issue';
import { canFix } from './fixable';

export class QuickFixes implements vscode.CodeActionProvider {
    static readonly metadata = { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] };

    constructor(private readonly session: Session) { }

    provideCodeActions(document: vscode.TextDocument, range: vscode.Range): vscode.CodeAction[] {
        const { file } = this.session;
        if (file?.file !== document.fileName) { return []; }
        return this.session.visibleIssues().filter(issue => canFix(file, issue) && issue.range?.intersection(range)).map(issue => {
            const action = new vscode.CodeAction(titleOf(issue), vscode.CodeActionKind.QuickFix);
            action.command = { command: 'ontocode.fix', title: action.title, arguments: [issue] };
            action.isPreferred = Boolean(issue.suggestion);
            return action;
        });
    }
}

function titleOf(issue: Issue): string {
    if (issue.splitInto) { return 'Change to ' + issue.splitInto.map(localName).join(' and '); }
    if (issue.suggestion) { return 'Change to ' + localName(issue.suggestion); }
    return issue.code === 'MISSING_LABEL' ? 'Add a label to ' + localName(issue.iri ?? '') + '…' : 'Fix: ' + issue.text + '…';
}
