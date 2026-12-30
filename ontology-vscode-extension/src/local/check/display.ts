import * as vscode from 'vscode';
import { Issue, Severity } from '../issues/issue';
import { count, plural } from '../numbers';
import type { CheckedFile } from './checkedFile';
import type { Session } from './session';

const MOST_MARKS = 1000;
const LEVELS = [vscode.DiagnosticSeverity.Error, vscode.DiagnosticSeverity.Warning, vscode.DiagnosticSeverity.Information];

export class Display implements vscode.Disposable {
    private readonly marks = vscode.languages.createDiagnosticCollection('ontocode');
    private readonly status = vscode.window.createStatusBarItem('ontocode.check', vscode.StatusBarAlignment.Left, 10);

    constructor(private readonly session: Session) {
        this.status.name = 'OntoCode check';
        this.status.command = 'ontocode.issues.focus';
    }

    busy(text: string): void {
        this.status.text = '$(sync~spin) ' + text;
        this.status.tooltip = undefined;
        this.status.show();
    }

    message(text: string): void {
        this.status.text = text;
        this.status.show();
    }

    update(): void {
        const file = this.session.file;
        if (!file) { return; }
        const issues = this.session.visibleIssues();
        this.mark(vscode.Uri.file(file.file), issues);
        this.status.text = summary(file, issues);
        this.status.tooltip = tooltip(file);
        this.status.show();
    }

    mark(uri: vscode.Uri, issues: Issue[]): void {
        this.marks.set(uri, issues.filter(i => i.range).slice(0, MOST_MARKS).map(issue => diagnostic(uri, issue)));
    }

    dispose(): void {
        this.marks.dispose();
        this.status.dispose();
    }
}

function diagnostic(uri: vscode.Uri, issue: Issue): vscode.Diagnostic {
    const reasons = issue.reasonsAreExamples ? '' : issue.reasons.map(r => r.text).join('; ');
    const text = issue.text + (reasons ? '. Reason: ' + reasons + '.' : '');
    const mark = new vscode.Diagnostic(issue.range as vscode.Range, text, LEVELS[issue.severity]);
    mark.source = 'OntoCode';
    mark.relatedInformation = issue.reasons.flatMap(r => (r.range
        ? [new vscode.DiagnosticRelatedInformation(new vscode.Location(r.uri ?? uri, r.range), r.text)] : []));
    return mark;
}

function summary(file: CheckedFile, issues: Issue[]): string {
    if (file.failure || file.report.error) { return '$(error) Ontology: not checked'; }
    const real = issues.filter(i => i.severity !== Severity.Hint);
    return (real.length ? foundText(file, real) : cleanText(file)) + (file.stale ? ' (before your last change)' : '') + tail(file);
}

function foundText(file: CheckedFile, real: Issue[]): string {
    const icon = real.some(i => i.severity === Severity.Serious) ? '$(error) ' : '$(warning) ';
    const amount = file.since
        ? count(real.filter(i => i.isNew).length) + ' new, ' + count(real.length) + ' in all'
        : plural(real.length, 'problem');
    return icon + 'Ontology: ' + amount;
}

function cleanText(file: CheckedFile): string {
    if (file.rules === 'running') { return 'Ontology: checking SHACL rules'; }
    if (file.ruleRows.some(rule => rule.unusable)) { return '$(warning) Ontology: not checked against the rules'; }
    if (file.ruleRows.some(rule => rule.faulty)) { return '$(warning) Ontology: no problems, but the rules have mistakes'; }
    if (file.unchecked) { return '$(info) Ontology: no contradictions, labels not checked'; }
    return file.report.rules ? '$(info) Ontology: no problems, SWRL rules not run' : '$(pass) Ontology: no problems';
}

function tail(file: CheckedFile): string {
    if (file.thorough === 'running' || file.comparing || file.rules === 'running') { return ' $(sync~spin)'; }
    const rulesLeftOut = file.ruleRows.some(rule => rule.unusable) && file.issues.some(i => !i.fixed && i.severity !== Severity.Hint);
    return (rulesLeftOut ? ', not checked against the rules' : '') + (isPartial(file) ? ' (quick check only)' : '');
}

function tooltip(file: CheckedFile): string | undefined {
    if (file.thorough === 'running') { return 'The thorough check is still running'; }
    if (!isPartial(file)) { return undefined; }
    return 'The quick check is complete. The thorough check did not finish, so a rare contradiction may be missing here. '
        + 'The Issues list offers to let it run longer.';
}

function isPartial(file: CheckedFile): boolean {
    return file.thorough === 'stopped' || file.thorough === 'failed';
}
