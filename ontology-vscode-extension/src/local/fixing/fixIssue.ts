import * as vscode from 'vscode';
import type { Session } from '../check/session';
import type { Issue, IssueReason } from '../issues/issue';
import type { EntityEdits } from './entityEdits';
import { canFix, canRemove } from './fixable';
import { claimOf, questionOf, rulesLast } from './questions';
import type { StatementRemoval } from './removeStatement';

export class IssueFixer {
    constructor(private readonly session: Session, private readonly edits: EntityEdits, private readonly removal: StatementRemoval) { }

    firstOfKind(code: string): Issue | undefined {
        const { file } = this.session;
        return file ? this.session.visibleIssues().find(issue => issue.code === code && canFix(file, issue)) : undefined;
    }

    async fix(issue: Issue | undefined): Promise<boolean> {
        const { file } = this.session;
        if (!file || !issue || !file.issues.includes(issue) || !canFix(file, issue)) {
            void vscode.window.showInformationMessage('The list has changed. Please check the file again.');
            return false;
        }
        if (issue.iri && file.byIri.has(issue.iri)) { this.session.select(issue.iri); }
        if (issue.iri && issue.suggestion) { return this.edits.useSuggestion(issue.iri, issue.suggestion, issue.code); }
        if (issue.iri && issue.splitInto) { return this.edits.splitWord(issue.iri, issue.splitInto, issue.code); }
        if (issue.iri && issue.code === 'MISSING_LABEL') { return this.edits.addLabel(issue.iri); }
        return this.askWhatIsWrong(issue, rulesLast(issue.reasons.filter(reason => canRemove(file, reason))));
    }

    private async askWhatIsWrong(issue: Issue, reasons: IssueReason[]): Promise<boolean> {
        const name = (iri: string): string => this.session.name(iri);
        const choices: Array<vscode.QuickPickItem & { reason?: IssueReason }> = [
            ...reasons.map(reason => ({
                label: claimOf(reason, name), description: 'line ' + ((reason.range?.start.line ?? 0) + 1), reason
            })),
            { label: 'I am not sure', description: issue.iri ? 'show me more about it' : 'change nothing' }
        ];
        const placeHolder = 'Nothing changes until you have seen what your choice does';
        const choice = await vscode.window.showQuickPick(choices, { title: questionOf(issue, name), placeHolder });
        if (choice?.reason) { return this.removal.remove(issue, choice.reason, choice.label); }
        if (choice && issue.iri) { await vscode.commands.executeCommand('ontocode.showDetails', issue.iri); }
        return false;
    }
}
