import { randomBytes } from 'crypto';
import * as vscode from 'vscode';
import { detailsView } from './detailsView';
import type { CheckedFile } from '../check/checkedFile';
import type { Session } from '../check/session';
import { Choice, Confirmation, Dialogs, nativeDialogs } from '../fixing/dialogs';
import { canRemove } from '../fixing/fixable';
import { claimOf, rulesLast, staysTrue } from '../fixing/questions';
import type { StatementRemoval } from '../fixing/removeStatement';
import { conflictKey, rootOf } from '../issues/causes';
import { DISJOINT, saysKind } from '../issues/clash';
import { EQUIVALENT } from '../text/format';
import { Issue, IssueReason, Severity } from '../issues/issue';
import { Affected, LabelRow, Offer, busyPage, choicePage, confirmPage, fixedPage, labelsPage, problemPage, reasonKey } from './problemPage';

export { problemPage } from './problemPage';

const COMMANDS = ['ontocode.fix', 'ontocode.goToReason', 'ontocode.answer', 'ontocode.problem.step', 'ontocode.undoFix', 'ontocode.labels.review', 'ontocode.select', 'ontocode.goTo'];
const LONGEST_LABEL = 200;
const MOST_COMPARED = 4;
const QUICK_CHECK = 5000;
const SMALL_TEXT = 200_000;

interface Offered extends Offer {
    issue: Issue;
    reasons: IssueReason[];
    file: CheckedFile;
    results: string[];
    started: boolean;
}

export interface ChosenLabel {
    index: number;
    text: string;
}

interface Asking {
    token: number;
    file: CheckedFile | null;
    html: string;
    rows?: number;
    results: string[];
    resolve: (answer: number | ChosenLabel[] | undefined) => void;
}

export class ProblemView implements vscode.WebviewViewProvider, vscode.Disposable, Dialogs {
    private view: vscode.WebviewView | null = null;
    private shown = '';
    private asking: Asking | null = null;
    private busy = false;
    private pointed: { id: string; index: number } | null = null;
    private token = 0;
    private offered: Offered | null = null;
    private offers = 0;
    private trying: Promise<unknown> = Promise.resolve();
    removal?: Pick<StatementRemoval, 'preview' | 'compare'>;
    private readonly visibility = new vscode.EventEmitter<void>();
    private readonly subscriptions: vscode.Disposable[];
    readonly onDidChangeVisibility = this.visibility.event;

    constructor(private readonly session: Session) {
        this.subscriptions = [this.visibility, session.onDidChange(() => this.show()), session.onDidSelect(() => this.show())];
    }

    resolveWebviewView(view: vscode.WebviewView): void {
        this.view = view;
        this.shown = '';
        view.onDidDispose(() => {
            this.view = null;
            this.drop();
            this.visibility.fire();
        });
        view.onDidChangeVisibility(() => {
            this.visibility.fire();
            if (view.visible) { this.show(); }
        });
        view.webview.options = { enableScripts: true, enableCommandUris: COMMANDS, localResourceRoots: [] };
        view.webview.onDidReceiveMessage(message => this.receive(message));
        this.show();
        this.visibility.fire();
    }

    point(id: string, index: number): void {
        this.pointed = { id, index };
        this.show();
    }

    get visible(): boolean {
        return this.view?.visible ?? false;
    }

    choose(title: string, note: string, choices: Choice[], outcomes: Array<() => Promise<string>> = []): Promise<number | undefined> {
        if (!this.visible) { return nativeDialogs.choose(title, note, choices); }
        const compared = outcomes.slice(0, MOST_COMPARED);
        const nonce = randomBytes(16).toString('hex');
        const answer = this.ask(token => choicePage(token, title, note, choices, compared.length, nonce));
        void this.compare(this.token, compared);
        return answer as Promise<number | undefined>;
    }

    private async compare(token: number, outcomes: Array<() => Promise<string>>): Promise<void> {
        for (const [index, outcome] of outcomes.entries()) {
            if (this.asking?.token !== token) { return; }
            const text = await outcome().catch(() => 'I could not try this one.');
            if (this.asking?.token !== token) { return; }
            this.asking.results[index] = text;
            void this.view?.webview.postMessage({ result: index, text });
        }
    }

    async confirm(confirmation: Confirmation): Promise<boolean> {
        if (!this.visible) { return nativeDialogs.confirm(confirmation); }
        return await this.ask(token => confirmPage(token, confirmation)) === 0;
    }

    async reviewLabels(rows: LabelRow[], more: number): Promise<ChosenLabel[] | undefined> {
        const nonce = randomBytes(16).toString('hex');
        const answer = await this.ask(token => labelsPage(token, rows, more, nonce), rows.length);
        return Array.isArray(answer) ? answer : undefined;
    }

    answer(token: number, index: number): void {
        const asking = this.asking;
        if (asking?.token !== token) { return; }
        this.asking = null;
        this.busy = index >= 0;
        if (this.busy) { this.draw(busyPage('Trying it out')); }
        asking.resolve(index >= 0 ? index : undefined);
        if (!this.busy) { this.show(); }
    }

    close(): void {
        this.drop();
        this.busy = false;
        this.show();
    }

    dispose(): void {
        this.drop();
        this.subscriptions.forEach(subscription => subscription.dispose());
    }

    private receive(message: unknown): void {
        const { token, labels, ready } = (message ?? {}) as { token?: unknown; labels?: unknown; ready?: unknown };
        const asking = this.asking;
        const offered = this.offered;
        if (ready === true && !asking && offered?.token === token) {
            offered?.results.forEach((text, result) => void this.view?.webview.postMessage({ token, result, text }));
            return;
        }
        if (ready === true && asking?.token === token) {
            asking?.results.forEach((text, result) => void this.view?.webview.postMessage({ result, text }));
            return;
        }
        if (asking?.rows === undefined || asking.token !== token || !Array.isArray(labels)) { return; }
        const chosen = new Map<number, ChosenLabel>();
        for (const { index, text } of labels as Array<Partial<ChosenLabel>>) {
            const words = typeof text === 'string' ? text.trim().slice(0, LONGEST_LABEL) : '';
            if (Number.isInteger(index) && index! >= 0 && index! < asking.rows && words) { chosen.set(index!, { index: index!, text: words }); }
        }
        if (!chosen.size) { return; }
        this.asking = null;
        this.busy = true;
        asking.resolve([...chosen.values()]);
    }

    private ask(html: (token: number) => string, rows?: number): Promise<number | ChosenLabel[] | undefined> {
        this.drop();
        const token = ++this.token;
        return new Promise(resolve => {
            this.asking = { token, file: this.session.file, html: html(token), rows, results: [], resolve };
            this.draw(this.asking.html);
        });
    }

    private drop(): void {
        const asking = this.asking;
        this.asking = null;
        asking?.resolve(undefined);
    }

    private show(): void {
        const { file } = this.session;
        if (this.asking && (this.asking.file !== file || file?.stale)) { this.drop(); }
        const issues = issuesToExplain(this.session);
        const unsaved = this.session.fixes.unsaved;
        const wanted = this.asking !== null || issues.length > 0 || unsaved.length > 0;
        void vscode.commands.executeCommand('setContext', 'ontocode.hasProblem', wanted);
        void vscode.commands.executeCommand('setContext', 'ontocode.hasClash', issues.some(issue => issue.clash));
        if (this.asking || this.busy) { return; }
        if (!file || !issues.length) {
            this.draw(file && unsaved.length ? fixedPage(unsaved, steppable(this.session).length) : '');
            return;
        }
        const about = this.session.selected ?? issues[0].iri;
        const details = about && !file.stale ? { name: this.session.name(about), rows: detailsView(this.session, about) } : undefined;
        this.draw(problemPage(file, issues, { position: positionOf(this.session, issues[0]), unsaved, details, current: this.pointed ?? undefined, affected: affectedBy(this.session, issues[0]), offer: this.offerFor(file, issues[0]) }));
    }

    private offerFor(file: CheckedFile, issue: Issue): Offer | undefined {
        if (!this.removal || file.stale || issue.suggestion || issue.splitInto || issue.code === 'MISSING_LABEL') { return undefined; }
        if (this.offered?.issue !== issue || this.offered.file !== file || this.offered.reasons !== issue.reasons) {
            if (!this.visible || issue.reasons.filter(reason => canRemove(file, reason)).length < 2) { return undefined; }
            const nonce = randomBytes(16).toString('hex');
            this.offered = { id: issue.id, token: --this.offers, nonce, cards: [], compares: false, issue, file, reasons: issue.reasons, results: [], started: false };
            void this.prepare(this.offered);
        }
        const offered = this.offered;
        if (!offered.cards.length) { return undefined; }
        offered.compares ||= quickEnough(file);
        if (offered.compares && !offered.started && this.visible) {
            offered.started = true;
            this.trying = this.trying.then(() => this.tryOut(offered));
        }
        return offered;
    }

    private async prepare(offered: Offered): Promise<void> {
        const { issue, file } = offered;
        const name = (iri: string): string => this.session.name(iri);
        const key = conflictKey(issue);
        const root = key ? rootOf(this.session.visibleIssues().filter(other => conflictKey(other) === key)) : issue;
        const shared = root === issue ? undefined : new Set(root.reasons.flatMap(reason => (reason.statement ? [reason.statement.join(' ')] : [])));
        const partial = (reason: IssueReason): boolean => shared !== undefined && !shared.has(reason.statement!.join(' '));
        const reasons = mostUseful(rulesLast(issue.reasons.filter(reason => canRemove(file, reason))), partial);
        offered.about = issue.iri ? name(issue.iri) : undefined;
        const removable = issue.reasons.filter(reason => canRemove(file, reason)).length;
        offered.more = removable > reasons.length ? removable : undefined;
        const cards = await Promise.all(reasons.map(async reason => ({
            index: issue.reasons.indexOf(reason), key: reasonKey(reason), claim: claimOf(reason, name, issue.reasons), stays: staysTrue(reason, issue.reasons),
            partial: partial(reason), ...await this.removal!.preview(reason)
        })));
        if (this.offered !== offered) { return; }
        offered.cards = cards.flatMap(({ action, code, ...card }) => (action ? [{ ...card, action, code: code ?? '' }] : []));
        if (offered.cards.length) { this.show(); }
    }

    private async tryOut(offered: Offered): Promise<void> {
        for (const [result, { index }] of offered.cards.entries()) {
            if (this.offered !== offered || this.session.file !== offered.file || offered.file.stale) {
                offered.started = false;
                return;
            }
            const text = await this.removal!.compare(offered.issue, offered.issue.reasons[index]).catch(() => 'I could not try this one.');
            offered.results[result] = text;
            if (this.offered === offered && !this.asking) { void this.view?.webview.postMessage({ token: offered.token, result, text }); }
        }
    }

    private draw(html: string): void {
        if (!this.view || html === this.shown) { return; }
        this.shown = html;
        this.view.webview.html = html;
    }
}

function mostUseful(reasons: IssueReason[], partial: (reason: IssueReason) => boolean): IssueReason[] {
    const main = reasons.filter(reason => !partial(reason));
    const first = main.length > MOST_COMPARED ? [...main.slice(0, MOST_COMPARED - 1), main[main.length - 1]] : main;
    return [...first, ...reasons.filter(partial)].slice(0, MOST_COMPARED);
}

function quickEnough({ milliseconds, large, seen, thorough }: CheckedFile): boolean {
    return !large && (thorough === '' || thorough === 'done') && (milliseconds ?? Infinity) <= QUICK_CHECK
        && (seen?.length ?? Infinity) <= SMALL_TEXT;
}

export function issuesToExplain(session: Session): Issue[] {
    const visible = session.visibleIssues();
    if (!session.selected) {
        const first = visible.find(issue => issue.severity === Severity.Serious)
            ?? visible.find(issue => issue.severity !== Severity.Hint && issue.iri);
        return first ? [first] : [];
    }
    return visible.filter(issue => issue.iri === session.selected).sort((a, b) => a.severity - b.severity);
}

export function stepOf(session: Session, all: Issue[]): number {
    const selected = issuesToExplain(session)[0];
    return selected ? all.findIndex(issue => stepKey(issue) === stepKey(selected)) : -1;
}

function stepKey({ cause, iri }: Issue): string {
    return cause?.key.startsWith('conflict ') ? cause.key : iri ?? '';
}

export function affectedBy(session: Session, shown: Issue): Affected[] {
    const key = shown.cause?.key;
    if (!key) { return []; }
    return session.visibleIssues().flatMap(({ cause, iri, id, reasons }) => {
        if (cause?.key !== key || !iri) { return []; }
        const own = reasons.findIndex(reason => (reason.statement ? linksFrom(reason.statement, iri) : reason.about === iri) && reason.range && !reason.uri);
        const found = reasons[own];
        return [{
            iri, id, name: session.name(iri),
            why: found ? withoutName(found.text, session.name(iri)) : inClash(reasons, iri) ? 'in the conflict itself' : 'through its other statements',
            reason: found ? own : undefined,
            line: found?.range ? found.range.start.line + 1 : undefined
        }];
    });
}

function linksFrom(statement: IssueReason['statement'], iri: string): boolean {
    if (!statement) { return false; }
    const [subject, predicate, object] = statement;
    return predicate === EQUIVALENT ? subject === iri || object === iri : subject === iri && saysKind(statement);
}

function inClash(reasons: IssueReason[], iri: string): boolean {
    return reasons.some(({ drawn }) => drawn?.[1] === DISJOINT && (drawn[0] === iri || drawn[2] === iri))
        || reasons.some(({ drawn }) => drawn?.[1] === EQUIVALENT && (drawn[0] === iri || drawn[2] === iri));
}

function withoutName(text: string, name: string): string {
    return text.startsWith(name + ' is ') ? text.slice(name.length + 4) : text;
}

export function steppable(session: Session): Issue[] {
    const found = new Map<string, Issue>();
    const real = session.visibleIssues().filter(issue => issue.severity !== Severity.Hint).sort((a, b) => a.severity - b.severity);
    for (const issue of real) {
        if (issue.iri && !found.has(stepKey(issue))) { found.set(stepKey(issue), issue); }
    }
    return [...found.values()];
}

function positionOf(session: Session, shown: Issue): { index: number; total: number } | undefined {
    const all = steppable(session);
    const index = all.findIndex(issue => stepKey(issue) === stepKey(shown));
    return index >= 0 && all.length > 1 ? { index, total: all.length } : undefined;
}
