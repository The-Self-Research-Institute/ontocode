import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { OntologyText, currentOntology, isLarge, openText } from '../documents';
import { olderVersion } from '../git';
import { findRuleSources } from '../rules/ruleSources';
import { Helper, HelperEnd, Memory, explainEnd, memoryFor } from '../helper';
import { Severity } from '../issues/issue';
import { pause } from '../numbers';
import type { CheckReport, ThoroughReport } from '../report';
import { thoroughSeconds } from '../settings';
import { CheckRun, startCheck } from './checkRun';
import { CheckedFile, ThoroughState, checkedFile, fingerprint, openIssues } from './checkedFile';
import type { Display } from './display';
import { addThoroughIssues, markNew, setIssues } from './issuesOfRun';
import { RuleCheck } from './ruleCheck';
import type { Session } from './session';

const SHOW_PROGRESS_ABOVE = 20e6;
const WAIT_FOR_COMPARISON = 1500;
const MOST_NEARBY = 60;

export interface CheckOptions {
    file?: string;
    seconds?: number;
    memory?: Memory;
}

export interface CheckSummary {
    issues: number;
    serious: number;
    newIssues: number;
    thorough: ThoroughState;
    milliseconds: number;
}

export class Checker {
    readonly rules: RuleCheck;
    readonly checkedFiles = new Set<string>();
    beingChecked: string | undefined;
    afterCheck: () => void = () => undefined;
    private turn = 0;
    private running: CheckRun | null = null;
    private current: { request: string; summary: Promise<CheckSummary | null> } | null = null;

    constructor(private readonly helper: Helper, private readonly session: Session, private readonly display: Display,
        private readonly log: (text: string) => void) {
        this.rules = new RuleCheck(helper);
    }

    get available(): boolean {
        return this.helper.installed;
    }

    async check(options: CheckOptions = {}): Promise<CheckSummary | null> {
        const document = options.file ? await openText(options.file) : await currentOntology();
        if (!document) {
            void vscode.window.showInformationMessage('Open an ontology file first, for example .owl, .ttl, .rdf or .jsonld.', 'Choose a file')
                ?.then(choice => { if (choice) { void vscode.commands.executeCommand('ontocode.check.choose'); } });
            return null;
        }
        if (!this.available) {
            void vscode.window.showInformationMessage('The checking part is not installed on this computer, so files cannot be checked here yet.');
            return null;
        }
        return this.joinOrStart(document, options);
    }

    stop(): void {
        this.running?.stop();
        this.rules.stop();
    }

    private joinOrStart(document: OntologyText, { seconds, memory }: CheckOptions): Promise<CheckSummary | null> {
        const version = fingerprint(document, isLarge(document.fileName)) ?? fs.statSync(document.fileName).mtimeMs;
        const request = [document.fileName, seconds, memory, this.session.baseline?.reference, version].join('|');
        if (this.current?.request === request) { return this.current.summary; }
        const summary = this.checkDocument(document, { seconds, memory }).finally(() => {
            if (this.current?.summary === summary) { this.current = null; }
        });
        this.current = { request, summary };
        return summary;
    }

    private async checkDocument(document: OntologyText, options: CheckOptions): Promise<CheckSummary | null> {
        const started = Date.now();
        const turn = ++this.turn;
        this.stop();
        const large = isLarge(document.fileName);
        const seen = fingerprint(document, large);
        this.beingChecked = seen;
        this.display.busy('Checking');
        const size = large ? fs.statSync(document.fileName).size : document.getText().length;
        const memory = options.memory ?? memoryFor(size);
        const seconds = options.seconds ?? thoroughSeconds();
        const older = await olderVersion(document.fileName, this.session.baseline);
        if (turn !== this.turn) { return null; }
        const run = startCheck(this.helper, { document, older, thoroughSeconds: seconds, memory });
        this.running = run;
        const quick = await this.quickReport(run, document, size);
        if (turn !== this.turn) { return null; }
        if (quick === 'cancelled') {
            this.beingChecked = undefined;
            this.display.message('$(circle-slash) Check cancelled');
            return null;
        }
        const failure = quick ? null : await run.end;
        if (failure) { this.explain(document, failure, memory); }
        const nearby = await Promise.all((quick?.imports ?? []).slice(0, MOST_NEARBY).map(openText));
        if (turn !== this.turn) { return null; }
        const report = quick ?? { file: document.fileName, brief: false };
        const file = checkedFile(document, report, { nearby, older, memory, thoroughSeconds: seconds, failure, large, seen });
        setIssues(file, document);
        const compared = older ? await Promise.race([run.older, pause(WAIT_FOR_COMPARISON).then(() => 'late' as const)]) : null;
        if (turn !== this.turn) { return null; }
        const since = this.session.baseline?.name ?? 'your last commit';
        file.comparing = compared === 'late';
        if (compared !== 'late') { markNew(file, compared, since); }
        file.milliseconds = Date.now() - started;
        this.show(file, document);
        this.log('Quick check of ' + path.basename(file.file) + ': ' + (Date.now() - started) + ' ms, memory ' + memory);
        const current = (): boolean => this.session.file === file;
        const update = (): void => { if (current()) { this.update(); } };
        if (file.comparing) { void run.older.then(report => markNew(file, report, since)).then(update); }
        if (!failure && !report.error) { void this.rules.run(file, document, current, update); }
        void run.thorough.then(async result => this.finishThorough(file, document, result, await run.end)).then(update);
        return summaryOf(file, Date.now() - started);
    }

    private async quickReport(run: CheckRun, document: OntologyText, size: number): Promise<CheckReport | null | 'cancelled'> {
        if (size <= SHOW_PROGRESS_ABOVE) { return run.quick; }
        const title = 'Checking ' + path.basename(document.fileName) + ' (' + Math.round(size / 1048576) + ' MB). This can take a minute.';
        const options = { location: vscode.ProgressLocation.Notification, title, cancellable: true };
        return vscode.window.withProgress(options, async (_, token) => {
            token.onCancellationRequested(run.stop);
            const report = await run.quick;
            return token.isCancellationRequested ? 'cancelled' : report;
        });
    }

    private explain(document: OntologyText, failure: HelperEnd, memory: Memory): void {
        const text = 'OntoCode could not check ' + path.basename(document.fileName) + '. ' + explainEnd(failure, memory);
        void vscode.window.showErrorMessage(text, 'Show the log').then(choice => {
            if (choice) { void vscode.commands.executeCommand('ontocode.check.showLog'); }
        });
    }

    private show(file: CheckedFile, document: OntologyText): void {
        const { session } = this;
        if (session.file?.file !== file.file) { session.fixes.clear(); } else { keepRuleIssues(file, session.file, document); }
        if (session.selected && !file.byIri.has(session.selected)) { session.selected = null; }
        session.file = file;
        this.beingChecked = undefined;
        this.checkedFiles.add(file.file);
        this.update();
        this.afterCheck();
    }

    private update(): void {
        this.display.update();
        this.session.refresh();
    }

    private finishThorough(file: CheckedFile, document: OntologyText, report: ThoroughReport | null, end: HelperEnd): void {
        if (file.thorough !== 'running') { return; }
        file.thorough = report?.deep ?? 'failed';
        if (report?.consistent !== undefined) {
            addThoroughIssues(file, document, report);
        } else if (file.thorough === 'failed') {
            const message = report?.message ?? '';
            const memory = /OutOfMemory|StackOverflow/.test(message) || (!report && end.kind === 'memory');
            file.thoroughProblem = memory ? 'memory' : message || 'It stopped unexpectedly';
        }
        this.log('Thorough check: ' + file.thorough + (file.thoroughProblem ? ' (' + file.thoroughProblem + ')' : ''));
    }
}

function keepRuleIssues(file: CheckedFile, earlier: CheckedFile, document: OntologyText): void {
    if (file.failure || file.report.error || !findRuleSources(document).length) { return; }
    file.issues = [...file.issues, ...earlier.issues.filter(issue => issue.fromRules)];
    file.rules = 'running';
}

function summaryOf(file: CheckedFile, milliseconds: number): CheckSummary {
    const issues = openIssues(file).filter(i => !i.fromRules);
    return {
        issues: issues.length,
        serious: issues.filter(i => i.severity === Severity.Serious).length,
        newIssues: issues.filter(i => i.isNew).length,
        thorough: file.thorough,
        milliseconds
    };
}
