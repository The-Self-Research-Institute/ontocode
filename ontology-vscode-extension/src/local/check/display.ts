import * as vscode from 'vscode';
import { Issue, Severity, clashingLines, orderedReasons } from '../issues/issue';
import { saysKind } from '../issues/clash';
import { count, plural } from '../numbers';
import { conflictKey, grouped, rootOf, totalWords } from '../issues/causes';
import type { CheckedFile } from './checkedFile';
import type { Session } from './session';

const MOST_MARKS = 1000;
const MOST_NUMBERS = 9;
const MOST_RELATED = 20;
const LEVELS = [vscode.DiagnosticSeverity.Error, vscode.DiagnosticSeverity.Warning, vscode.DiagnosticSeverity.Hint];

export class Display implements vscode.Disposable {
    private readonly marks = vscode.languages.createDiagnosticCollection('ontocode');
    private readonly clashes = vscode.window.createTextEditorDecorationType({
        isWholeLine: true, borderStyle: 'solid', borderWidth: '0 0 0 3px', borderColor: new vscode.ThemeColor('editorError.foreground'),
        backgroundColor: 'rgba(244, 135, 113, 0.08)'
    });
    private readonly status = vscode.window.createStatusBarItem('ontocode.check', vscode.StatusBarAlignment.Left, 10);

    private readonly numbers: vscode.TextEditorDecorationType[] = [];
    private readonly selection: vscode.Disposable | undefined;

    constructor(private readonly session: Session) {
        this.selection = session.onDidSelect?.(() => this.colour(vscode.window.visibleTextEditors));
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
        this.mark(vscode.Uri.file(file.file), file.stale ? [] : issues);
        this.colour(vscode.window.visibleTextEditors);
        this.status.text = summary(file, issues);
        this.status.tooltip = tooltip(file);
        this.status.show();
    }

    mark(uri: vscode.Uri, issues: Issue[]): void {
        const shown = grouped(issues).filter(group => rootOf(group).range).slice(0, MOST_MARKS);
        this.marks.set(uri, shown.map(group => diagnostic(uri, rootOf(group), group)));
    }

    colour(editors: readonly vscode.TextEditor[]): void {
        const { file } = this.session;
        const ranges = file && !file.stale ? [...this.session.visibleIssues().flatMap(issue => clashingLines(issue)), ...this.causeLines()] : [];
        const lines = [...new Map(ranges.map(range => [range.start.line, range])).values()].slice(0, MOST_MARKS);
        const steps = file && !file.stale ? this.stepLines() : [];
        for (const editor of editors) {
            const here = editor.document.fileName === file?.file;
            editor.setDecorations(this.clashes, here ? lines : []);
            for (let step = 0; step < Math.max(steps.length, this.numbers.length); step++) {
                const range = here ? steps[step] : undefined;
                editor.setDecorations(this.numbers[step] ??= numbered(step + 1), range ? [range] : []);
            }
        }
    }

    private stepLines(): Array<vscode.Range | undefined> {
        const shown = this.shownCause();
        if (!shown || shown.reasonsAreExamples || (this.session.selected && shown.iri !== this.session.selected)) { return []; }
        const taken = new Set<number>();
        return orderedReasons(shown).slice(0, MOST_NUMBERS).map(({ reason: { range, uri } }) => {
            if (!range || uri || taken.has(range.start.line)) { return undefined; }
            taken.add(range.start.line);
            return range;
        });
    }

    private shownCause(): Issue | undefined {
        const serious = this.session.visibleIssues().filter(issue => issue.severity === Severity.Serious);
        return serious.find(issue => issue.iri === this.session.selected) ?? serious[0];
    }

    private causeLines(): vscode.Range[] {
        return (this.shownCause()?.reasons ?? []).flatMap(reason => (reason.range && !reason.uri ? [reason.range] : []));
    }

    dispose(): void {
        this.selection?.dispose();
        this.marks.dispose();
        this.clashes.dispose();
        this.numbers.forEach(number => number.dispose());
        this.status.dispose();
    }
}

function numbered(step: number): vscode.TextEditorDecorationType {
    const picture = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7.5" fill="#f48771"/>'
        + `<text x="8" y="11.5" font-family="sans-serif" font-size="10" font-weight="700" text-anchor="middle" fill="#1e1e1e">${step}</text></svg>`;
    return vscode.window.createTextEditorDecorationType({
        gutterIconPath: vscode.Uri.parse('data:image/svg+xml;utf8,' + encodeURIComponent(picture)), gutterIconSize: 'contain'
    });
}

function ownLine({ iri, reasons, range }: Issue): vscode.Range | undefined {
    return reasons.find(reason => !reason.uri && reason.statement?.[0] === iri && saysKind(reason.statement))?.range ?? range;
}

function diagnostic(uri: vscode.Uri, issue: Issue, group: Issue[]): vscode.Diagnostic {
    const reasons = issue.reasonsAreExamples ? '' : issue.reasons.map(r => r.text).join('; ');
    const said = conflictKey(issue) && group.length > 1
        ? [issue.heading ?? issue.cause?.text, 'This affects ' + (issue.cause?.atLeast ? 'at least ' : '') + count(group.length) + ' classes'] : [issue.text, issue.explained?.text];
    const text = said.filter(Boolean).join('. ') + (reasons ? '. Reason: ' + reasons + '.' : '');
    const others = group.filter(other => other !== issue)
        .map(other => ({ range: ownLine(other), uri: undefined, text: other.text }));
    const mark = new vscode.Diagnostic(issue.range as vscode.Range, text, LEVELS[issue.severity]);
    mark.source = 'OntoCode';
    mark.relatedInformation = [...issue.reasons, ...others].flatMap(r => (r.range
        ? [new vscode.DiagnosticRelatedInformation(new vscode.Location(r.uri ?? uri, r.range), r.text)] : [])).slice(0, MOST_RELATED);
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
        ? count(grouped(real.filter(i => i.isNew)).length) + ' new, ' + count(grouped(real).length) + ' in all'
        : totalWords(real) ?? plural(real.length, 'problem');
    return icon + 'Ontology: ' + amount + (file.report.rules ? ', SWRL rules not run' : '');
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
