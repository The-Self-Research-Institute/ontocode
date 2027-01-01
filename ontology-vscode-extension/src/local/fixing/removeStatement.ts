import * as vscode from 'vscode';
import { openIssues } from '../check/checkedFile';
import { checkOnce } from '../check/checkRun';
import { issuesOfTrial } from '../check/issuesOfRun';
import { Issue, IssueReason, Severity } from '../issues/issue';
import type { KindChanges, KindList, Statement } from '../report';
import { thoroughSeconds } from '../settings';
import { applyChanges } from '../text/change';
import { removeStatement } from '../text/edits';
import { EQUIVALENT, OWL } from '../text/format';
import { Dialogs, nativeDialogs, oneAtATime } from './dialogs';
import type { EditServices, FileEditor, Proposal } from './fileEditor';
import { MOST_LISTED, deletedLines, deletedPlace, removedText } from './removalText';

const LONGEST_TRIAL = 10;
const NOT_TRIED = 'I could not try this one.';

interface Effect {
    effect: string;
    warning?: string;
    summary: string;
}

interface Trial {
    text: string;
    issues: Issue[];
    effect: Promise<Effect | null>;
}

export class StatementRemoval {
    private readonly trials = new WeakMap<IssueReason, Trial>();

    constructor(private readonly services: EditServices, private readonly editor: FileEditor,
        private readonly dialogs: Dialogs = nativeDialogs) { }

    remove(issue: Issue, reason: IssueReason): Promise<boolean> {
        return oneAtATime(this.dialogs, () => this.removeAnswered(issue, reason));
    }

    async preview(reason: IssueReason): Promise<{ action?: string; code?: string }> {
        const { file } = this.services.session;
        if (!file || !reason.statement) { return {}; }
        const document = await vscode.workspace.openTextDocument(file.file);
        const [subject, predicate, object] = asWritten(document.getText(), reason.statement);
        const { changes } = removeStatement(document.getText(), subject, predicate, { iri: object });
        if (!changes) { return {}; }
        const proposal = { file, document, text: '', changes };
        const { first, lines, whole } = deletedPlace(proposal);
        const what = lines > 1 ? 'lines ' + first + ' to ' + (first + lines - 1) : 'line ' + first;
        const action = 'Remove ' + (whole ? what : (lines > 1 ? 'parts of ' : 'part of ') + what);
        return { action, code: removedText(proposal).join('\n') };
    }

    async compare(issue: Issue, reason: IssueReason): Promise<string> {
        const { file } = this.services.session;
        if (!file || file.stale || !file.issues.includes(issue) || !reason.statement) { return NOT_TRIED; }
        const document = await vscode.workspace.openTextDocument(file.file);
        const before = document.getText();
        const [subject, predicate, object] = asWritten(before, reason.statement);
        const { changes } = removeStatement(before, subject, predicate, { iri: object });
        if (!changes) { return 'This one cannot be removed from here.'; }
        const found = await this.trial(reason, { file, document, text: applyChanges(before, changes), changes });
        return found?.summary ?? NOT_TRIED;
    }

    async removeAnswered(issue: Issue, reason: IssueReason, claim?: string): Promise<boolean> {
        const file = this.services.session.file;
        if (!file || !reason.statement) { return false; }
        if (file.stale || !file.issues.includes(issue) || !issue.reasons.includes(reason)) {
            void vscode.window.showInformationMessage('The list has changed. Please check the file again.');
            return false;
        }
        const document = await vscode.workspace.openTextDocument(file.file);
        const [subject, predicate, object] = asWritten(document.getText(), reason.statement);
        const full = this.fullText(issue, reason);
        return this.editor.apply({
            on: file.file, action: 'remove', subject, predicate, object: { iri: object },
            plan: text => removeStatement(text, subject, predicate, { iri: object }),
            confirm: proposal => this.confirm(proposal, reason, claim, full),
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

    private trial(reason: IssueReason, proposal: Proposal): Promise<Effect | null> {
        const { text, file: { issues } } = proposal;
        const known = this.trials.get(reason);
        if (known?.text === text && known.issues === issues) { return known.effect; }
        const effect = this.effectOf(proposal).catch(() => null);
        this.trials.set(reason, { text, issues, effect });
        void effect.then(found => { if (!found) { this.trials.delete(reason); } });
        return effect;
    }

    private async confirm(proposal: Proposal, reason: IssueReason, claim: string | undefined, full: string): Promise<boolean> {
        this.services.display.busy('Trying it out first');
        const { effect, warning } = await this.trial(reason, proposal)
            ?? { effect: 'I could not find out what else changes.', warning: undefined };
        this.services.display.update();
        if (proposal.abandoned?.()) { return false; }
        const yes = claim ? 'Change it' : 'Remove';
        const question = claim ? claim + '?' : 'Remove “' + full + '”?';
        return this.dialogs.confirm({ question, change: deletedLines(proposal), removed: removedText(proposal), effect, warning, yes });
    }

    private async effectOf({ file, document, text }: Proposal): Promise<Effect | null> {
        const asThorough = file.thorough === 'done' || file.issues.some(issue => issue.fromThorough);
        const seconds = Math.min(Math.max(thoroughSeconds(), asThorough ? file.thoroughSeconds : 0), LONGEST_TRIAL);
        const trial = await checkOnce(this.services.helper, text, file.file, seconds, document.getText());
        if (!trial || trial.quick.error) { return null; }
        const complete = trial.thorough?.deep === 'done' || (!trial.quick.deepComing && !asThorough);
        const now = openIssues(file).filter(issue => !issue.fromRules);
        const then = issuesOfTrial(file, text, trial.quick, trial.thorough);
        const contradicts = (issues: Issue[]): boolean => issues.some(issue => issue.code === 'CONTRADICTION');
        const stillContradicts = contradicts(now) && contradicts(then);
        const solved = missingFrom(then, now).filter(issue => !(stillContradicts && issue.code === 'CONTRADICTION'));
        const appearing = missingFrom(now, then);
        const hidden = appearing.filter(issue => issue.severity === Severity.Serious);
        const brought = appearing.filter(issue => issue.severity !== Severity.Serious);
        const onSolved = solved.length ? listed('After this change the check no longer reports:', solved)
            : 'This change removes none of the problems in the list.';
        const name = (iri: string): string => this.services.session.name(iri);
        const { gained, lost } = kindLines(trial.quick.kinds, name);
        const serious = (issues: Issue[]): number => issues.filter(issue => issue.severity === Severity.Serious).length;
        const total = serious(now);
        const { kinds } = trial.quick;
        const nothingNew = kinds && !kinds.gained.classes.length && !kinds.gained.more;
        return {
            warning: gained,
            summary: [
                complete ? cleared(solved.filter(issue => issue.severity === Severity.Serious), total, stillContradicts ? 0 : now.filter(issue => issue.code === 'IMPOSSIBLE').length)
                    : 'The full check did not finish, so I cannot say what this clears.',
                ...(appearing.length ? ['Brings up ' + appearing.length + ' other problem' + (appearing.length > 1 ? 's.' : '.')] : []),
                ...(gained ? [gained.replace(/^Check these new conclusions\. After this change:/, 'Then these also follow:')] : []),
                ...(nothingNew ? ['No new “is a kind of” facts follow.'] : []),
                ...(lost ? [lost] : [])
            ].join('\n'),
            effect: [
                complete ? onSolved : 'The full check did not finish, so I cannot say which problems go away.',
                ...(stillContradicts ? ['The file still contradicts itself after this change.'] : []),
                ...(hidden.length ? [listed('These were already there, hidden until now:', hidden)] : []),
                brought.length ? listed('This brings new problems:', brought)
                    : complete ? 'This check finds no new problems.' : 'The quick check found no new problems.',
                ...(lost ? [lost] : [])
            ].join('\n\n')
        };
    }
}

function cleared(solved: Issue[], total: number, classes: number): string {
    if (total > 1 && solved.length && classes > 0 && solved.every(issue => issue.code === 'IMPOSSIBLE')) {
        return (solved.length === classes ? 'All ' + classes : solved.length + ' of ' + classes) + ' classes can have members again.';
    }
    return 'Clears ' + solved.length + ' of ' + total + ' serious problems.';
}

function asWritten(text: string, [subject, predicate, object]: Statement): Statement {
    const eitherWay = predicate === OWL + 'disjointWith' || predicate === EQUIVALENT;
    const turned = eitherWay && removeStatement(text, subject, predicate, { iri: object }).refusal;
    return turned ? [object, predicate, subject] : [subject, predicate, object];
}

function kindLines(changes: KindChanges | undefined, name: (iri: string) => string): { gained?: string; lost?: string } {
    if (!changes) { return { lost: 'I could not work out which “is a kind of” facts change.' }; }
    const lines = (title: string, say: string, list: KindList): string | undefined => (list.classes.length
        ? [title, ...byKind(say, list, name)].join('\n') : undefined);
    const before = changes.compared === false ? ' Some may have been true before.' : '';
    return {
        gained: lines('Check these new conclusions. After this change:' + before, 'Now a kind of ', changes.gained),
        lost: lines('The quick check no longer finds these:', 'No longer a kind of ', changes.lost)
    };
}

function byKind(say: string, { classes, more }: KindList, name: (iri: string) => string): string[] {
    const members = new Map<string, string[]>();
    for (const { iri, kinds } of classes) {
        for (const kind of kinds) { members.set(name(kind), [...(members.get(name(kind)) ?? []), name(iri)]); }
    }
    const lines = [...members].sort(([a, first], [b, second]) => second.length - first.length || a.localeCompare(b))
        .map(([kind, names]) => '•  ' + say + kind + ': ' + names.join(', '));
    const cut = classes.some(item => item.more);
    return [...lines, ...(more ? ['•  and ' + more + ' more classes'] : []), ...(cut ? ['•  Some kinds are not listed.'] : [])];
}

function missingFrom(others: Issue[], issues: Issue[]): Issue[] {
    const same = (issue: Issue): string => issue.id + (issue.code === 'CONTRADICTION' ? issue.text : '');
    const known = new Set(others.map(same));
    return issues.filter(issue => !known.has(same(issue)));
}

function listed(title: string, issues: Issue[]): string {
    const more = issues.length > MOST_LISTED ? ['•  and ' + (issues.length - MOST_LISTED) + ' more'] : [];
    return [title, ...issues.slice(0, MOST_LISTED).map(i => '•  ' + i.text), ...more].join('\n');
}
