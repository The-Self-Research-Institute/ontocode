import * as vscode from 'vscode';
import type { Session } from '../check/session';
import type { Issue, IssueReason } from '../issues/issue';
import { Choice, Dialogs, nativeDialogs, oneAtATime } from './dialogs';
import type { EntityEdits } from './entityEdits';
import { canFix, canRemove } from './fixable';
import { reasonKey } from '../views/problemPage';
import { claimOf, questionOf, rulesLast } from './questions';
import type { StatementRemoval } from './removeStatement';

export class IssueFixer {
    constructor(private readonly session: Session, private readonly edits: EntityEdits, private readonly removal: StatementRemoval,
        private readonly dialogs: Dialogs = nativeDialogs) { }

    firstOfKind(code: string): Issue | undefined {
        const { file } = this.session;
        return file ? this.session.visibleIssues().find(issue => issue.code === code && canFix(file, issue)) : undefined;
    }

    async fix(issue: Issue | undefined, chosen?: number, expected?: unknown): Promise<boolean> {
        const { file } = this.session;
        const moved = chosen !== undefined && expected !== undefined
            && (!issue?.reasons[chosen] || reasonKey(issue.reasons[chosen]) !== expected);
        if (!file || !issue || moved || !file.issues.includes(issue) || !canFix(file, issue)) {
            void vscode.window.showInformationMessage('The list has changed. Please check the file again.');
            return false;
        }
        if (issue.iri && file.byIri.has(issue.iri)) { this.session.select(issue.iri); }
        if (issue.iri && issue.suggestion) { return this.edits.useSuggestion(issue.iri, issue.suggestion, issue.code); }
        if (issue.iri && issue.splitInto) { return this.edits.splitWord(issue.iri, issue.splitInto, issue.code); }
        if (issue.iri && issue.code === 'MISSING_LABEL') { return this.edits.addLabel(issue.iri); }
        const picked = chosen === undefined ? undefined : issue.reasons[chosen];
        if (picked && canRemove(file, picked)) {
            const claim = claimOf(picked, iri => this.session.name(iri), issue.reasons);
            return oneAtATime(this.dialogs, () => this.removal.removeAnswered(issue, picked, claim));
        }
        return oneAtATime(this.dialogs, () => this.askWhatIsWrong(issue, rulesLast(issue.reasons.filter(reason => canRemove(file, reason)))));
    }

    private async askWhatIsWrong(issue: Issue, reasons: IssueReason[]): Promise<boolean> {
        const name = (iri: string): string => this.session.name(iri);
        const choices: Choice[] = await Promise.all(reasons.map(async reason => ({
            label: claimOf(reason, name, issue.reasons), description: 'line ' + ((reason.range?.start.line ?? 0) + 1),
            ...await this.removal.preview(reason)
        })));
        choices.push({ label: 'I am not sure', description: issue.iri ? 'show me more about it' : 'change nothing' });
        const note = 'Nothing changes until you have seen what your choice does';
        const outcomes = reasons.length > 1 ? reasons.map(reason => () => this.removal.compare(issue, reason)) : undefined;
        const picked = await this.dialogs.choose(questionOf(issue, name), note, choices, outcomes);
        if (picked === undefined) { return false; }
        if (reasons[picked]) { return this.removal.removeAnswered(issue, reasons[picked], choices[picked].label); }
        if (issue.iri) { await vscode.commands.executeCommand('ontocode.showDetails', issue.iri); }
        return false;
    }
}
