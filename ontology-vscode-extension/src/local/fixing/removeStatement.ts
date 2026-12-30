import * as vscode from 'vscode';
import { openIssues } from '../check/checkedFile';
import { checkOnce } from '../check/checkRun';
import { issuesOfTrial } from '../check/issuesOfRun';
import type { Issue, IssueReason } from '../issues/issue';
import type { Statement } from '../report';
import { thoroughSeconds } from '../settings';
import { removeStatement } from '../text/edits';
import { OWL } from '../text/format';
import type { EditServices, FileEditor, Proposal } from './fileEditor';

const LONGEST_TRIAL = 10;
const MOST_LISTED = 5;

export class StatementRemoval {
    constructor(private readonly services: EditServices, private readonly editor: FileEditor) { }

    async remove(issue: Issue, reason: IssueReason, claim?: string): Promise<boolean> {
        const file = this.services.session.file;
        if (!file || !reason.statement) { return false; }
        if (!file.issues.includes(issue)) {
            void vscode.window.showInformationMessage('The list has changed. Please check the file again.');
            return false;
        }
        const document = await vscode.workspace.openTextDocument(file.file);
        const [subject, predicate, object] = asWritten(document.getText(), reason.statement);
        const full = this.fullText(issue, reason);
        return this.editor.apply({
            on: file.file, action: 'remove', subject, predicate, object: { iri: object },
            plan: text => removeStatement(text, subject, predicate, { iri: object }),
            confirm: proposal => this.confirm(proposal, claim, full),
            done: () => {
                issue.fixed = 'Removed: ' + full;
                return issue.fixed;
            }
        });
    }

    private fullText(issue: Issue, reason: IssueReason): string {
        const saysIt = issue.iri && /^it /.test(reason.text);
        return saysIt ? this.services.session.name(issue.iri as string) + reason.text.slice(2) : reason.text;
    }

    private async confirm(proposal: Proposal, claim: string | undefined, full: string): Promise<boolean> {
        this.services.display.busy('Trying it out first');
        const effect = await this.effectOf(proposal).catch(() => null) ?? 'I could not find out what else changes.';
        const yes = claim ? 'Change it' : 'Remove';
        const question = claim ? claim + '?' : 'Remove “' + full + '”?';
        const detail = deletedLines(proposal) + ' You can undo it.\n\n' + effect;
        return await vscode.window.showWarningMessage(question, { modal: true, detail }, yes) === yes;
    }

    private async effectOf({ file, text }: Proposal): Promise<string | null> {
        const seconds = Math.min(thoroughSeconds(), LONGEST_TRIAL);
        const trial = await checkOnce(this.services.helper, text, file.file, seconds);
        if (!trial || trial.quick.error) { return null; }
        const complete = !trial.quick.deepComing || trial.thorough?.deep === 'done';
        const now = openIssues(file).filter(issue => !issue.fromRules);
        const then = issuesOfTrial(file, text, trial.quick, trial.thorough);
        const solved = missingFrom(then, now);
        const brought = missingFrom(now, then);
        const onSolved = solved.length ? listed('This solves:', solved) : 'This solves none of the problems in the list.';
        return [
            complete ? onSolved : 'The full check did not finish, so I cannot say what this solves.',
            brought.length ? listed('This brings new problems:', brought)
                : complete ? 'It brings no new problems.' : 'The quick check found no new problems.'
        ].join('\n\n');
    }
}

function asWritten(text: string, [subject, predicate, object]: Statement): Statement {
    const turned = predicate === OWL + 'disjointWith' && removeStatement(text, subject, predicate, { iri: object }).refusal;
    return turned ? [object, predicate, subject] : [subject, predicate, object];
}

function deletedLines({ document, changes }: Proposal): string {
    const [{ start, end }] = changes;
    const deleted = document.getText(new vscode.Range(document.positionAt(start), document.positionAt(end)));
    const lines = deleted.trimEnd().split('\n').length;
    const first = document.positionAt(start + Math.max(0, deleted.search(/\S/))).line + 1;
    if (lines > 1) { return lines + ' lines are deleted, from line ' + first + '.'; }
    return (/\n\s*$/.test(deleted) ? 'Line ' : 'A part of line ') + first + ' is deleted.';
}

function missingFrom(others: Issue[], issues: Issue[]): Issue[] {
    const ids = new Set(others.map(i => i.id));
    return issues.filter(i => !ids.has(i.id));
}

function listed(title: string, issues: Issue[]): string {
    const more = issues.length > MOST_LISTED ? ['•  and ' + (issues.length - MOST_LISTED) + ' more'] : [];
    return [title, ...issues.slice(0, MOST_LISTED).map(i => '•  ' + i.text), ...more].join('\n');
}
