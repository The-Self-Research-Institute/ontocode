import { oneAtATime } from '../fixing/dialogs';
import * as vscode from 'vscode';
import { localName, suggestLabel } from '../../../webview-src/utils/healthLabelSuggestion';
import type { Checker, CheckOptions } from '../check/checker';
import type { FileComparison } from '../check/comparison';
import type { Display } from '../check/display';
import type { Session } from '../check/session';
import type { EditorPlaces } from '../editor';
import type { EntityEdits } from '../fixing/entityEdits';
import type { IssueFixer } from '../fixing/fixIssue';
import type { StatementRemoval } from '../fixing/removeStatement';
import type { Helper } from '../helper';
import type { Issue } from '../issues/issue';
import type { FolderSearch } from '../navigation/folderSearch';
import type { GraphView } from '../views/graphView';
import { ProblemView, issuesToExplain, stepOf, steppable } from '../views/problemView';
import { Row } from '../views/row';
import { checkFolder } from './checkFolder';
import { pickBaseline } from './compareWith';
import { findByName } from './findByName';
import { findUses } from './findUses';
import { pickFileToCheck, pickOtherFile } from './pickFile';
import { saveIssues } from './saveIssues';

export interface CommandParts {
    helper: Helper;
    session: Session;
    checker: Checker;
    comparison: FileComparison;
    display: Display;
    places: EditorPlaces;
    search: FolderSearch;
    edits: EntityEdits;
    removal: StatementRemoval;
    fixer: IssueFixer;
    graph: GraphView;
    problem: ProblemView;
    showLog: () => void;
    openHelp: () => PromiseLike<unknown>;
    openReportPage: () => PromiseLike<boolean>;
}

type EntityArgument = Row | string | undefined;
type Action = (...args: never[]) => unknown;

const MOST_LABELS = 100;
const LONGER_CHECK: CheckOptions = { seconds: 180, memory: '2g' };

export function registerCommands(parts: CommandParts): vscode.Disposable[] {
    const all: Record<string, Action> = { ...checkCommands(parts), ...listCommands(parts), ...entityCommands(parts), ...fixCommands(parts) };
    return Object.entries(all).map(([id, action]) => vscode.commands.registerCommand('ontocode.' + id, action));
}

function checkCommands({ helper, session, checker, comparison, display, showLog, openHelp, openReportPage }: CommandParts): Record<string, Action> {
    const compareFile = async (given?: unknown): Promise<void> => {
        if (!await checkedFirst(session) || !session.file) { return; }
        const other = typeof given === 'string' ? given : await pickOtherFile(session.file.file);
        if (other) { await comparison.start(other); }
    };
    return {
        'check': (options?: CheckOptions | vscode.Uri) => checker.check(options instanceof vscode.Uri ? {} : options),
        'check.choose': async () => {
            const file = await pickFileToCheck();
            if (!file) { return; }
            await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(file));
            await checker.check({ file });
        },
        'check.longer': () => (session.file ? checker.check({ ...LONGER_CHECK, file: session.file.file }) : null),
        'check.folder': () => (checker.available ? checkFolder(helper, session, display) : checker.check()),
        'check.closeFolder': () => {
            session.folder = null;
            session.refresh();
        },
        'check.compareWith': async () => {
            const picked = await checkedFirst(session) && await pickBaseline(session);
            if (picked === 'file') { await compareFile(); } else if (picked) { await checker.check({ file: session.file?.file }); }
        },
        'check.compareFile': compareFile,
        'check.closeComparison': () => comparison.close(),
        'check.showLog': showLog,
        'openHelp': openHelp,
        'reportProblem': openReportPage
    };
}

function listCommands({ session, display }: CommandParts): Record<string, Action> {
    const update = (): void => {
        session.refresh();
        display.update();
    };
    return {
        'issues.hideKind': (row?: Row) => {
            if (row?.code) { session.hidden.add(row.code); }
            update();
        },
        'issues.showAll': () => {
            session.hidden.clear();
            update();
        },
        'issues.save': async (_row?: Row, target?: string) => (await checkedFirst(session) && session.file ? saveIssues(session.file, target) : null)
    };
}

function entityCommands({ session, places, search, edits, graph, problem }: CommandParts): Record<string, Action> {
    const forEntity = (action: (iri: string, given?: string) => unknown) => (target: EntityArgument, given?: string) => {
        const iri = iriOf(target) ?? session.selected;
        return iri ? action(iri, typeof given === 'string' ? given : undefined) : null;
    };
    return {
        'select': forEntity(iri => places.select(iri)),
        'goTo': (target: vscode.Range | [vscode.Position, vscode.Position], uri?: vscode.Uri, iri?: string) => {
            if (iri && iri !== session.selected) { session.select(iri); }
            return places.reveal(Array.isArray(target) ? new vscode.Range(target[0], target[1]) : target, uri);
        },
        'goToReason': (issue: string, index: number) => {
            if (session.file?.stale) { return null; }
            const { range, uri, drawn } = session.issue(issue)?.reasons[index] ?? {};
            problem.point(issue, index);
            graph.point(drawn);
            return range ? places.reveal(range, uri) : null;
        },
        'find': async (typed?: unknown) => {
            if (await checkedFirst(session)) { findByName(session, places, typeof typed === 'string' ? typed : ''); }
        },
        'findUses': forEntity(iri => findUses(session, places, search, iri)),
        'showDetails': async (target: EntityArgument) => {
            const iri = iriOf(target);
            if (iri && session.file?.byIri.has(iri)) { session.select(iri); }
            const view = issuesToExplain(session).length ? 'problem' : 'details';
            await vscode.commands.executeCommand('ontocode.' + view + '.focus', { preserveFocus: true });
        },
        'openLargeGraph': () => graph.openLarge(),
        'addLabel': forEntity((iri, given) => edits.addLabel(iri, given)),
        'changeLabel': forEntity((iri, given) => edits.changeLabel(iri, given)),
        'rename': forEntity((iri, given) => edits.rename(iri, given)),
        'addParent': forEntity((iri, given) => edits.addParent(iri, given))
    };
}

function fixCommands({ session, fixer, removal, problem, places, edits }: CommandParts): Record<string, Action> {
    return {
        'labels.review': () => reviewLabels(session, problem, edits),
        'answer': (token: number, index: number) => problem.answer(token, index),
        'problem.step': async (by: number) => {
            const all = steppable(session);
            const at = session.selected ? stepOf(session, all) : -1;
            const next = all[at < 0 ? (by > 0 ? Math.min(1, all.length - 1) : all.length - 1) : (at + by + all.length) % all.length];
            if (!next?.iri) { return; }
            session.select(next.iri);
            if (next.range) { await places.reveal(next.range); }
        },
        'undoFix': async () => {
            if (!session.file) { return; }
            await vscode.window.showTextDocument(vscode.Uri.file(session.file.file));
            await vscode.commands.executeCommand('undo');
        },
        'fix': (target?: Row | Issue | string, chosen?: unknown, expected?: unknown) => {
            if (target instanceof Row) { return fixer.fix(target.issue ?? fixer.firstOfKind(target.code ?? '')); }
            return fixer.fix(typeof target === 'string' ? session.issue(target) : target, typeof chosen === 'number' ? chosen : undefined, expected);
        },
        'removeReason': (row?: Row) => (row?.issue && row.reason ? removal.remove(row.issue, row.reason) : null)
    };
}

async function reviewLabels(session: Session, problem: ProblemView, edits: EntityEdits): Promise<void> {
    await vscode.commands.executeCommand('ontocode.problem.focus', { preserveFocus: true });
    const missing = session.visibleIssues().filter(issue => issue.code === 'MISSING_LABEL' && issue.iri);
    const shown = missing.slice(0, MOST_LABELS);
    if (!shown.length || !problem.visible) { return; }
    await oneAtATime(problem, async () => {
        const rows = shown.map(issue => ({ name: localName(issue.iri!), suggested: suggestLabel(issue.iri!) }));
        const chosen = await problem.reviewLabels(rows, missing.length - shown.length);
        if (!chosen) { return false; }
        const labels = chosen.map(({ index, text }) => ({ iri: shown[index].iri!, text }));
        await edits.addLabels(labels, language => problem.confirm({
            question: labels.length === 1 ? 'Add this label?' : 'Add these ' + labels.length + ' labels?',
            change: 'Adds one line for each' + (language ? ' (language: ' + language + ')' : '') + '.',
            removed: labels.map(({ iri, text }) => localName(iri) + ': ' + text), added: true, effect: '', yes: 'Add'
        }));
        return true;
    });
}

function iriOf(target: EntityArgument): string | undefined {
    return typeof target === 'string' ? target : target?.iri ?? target?.issue?.iri;
}

async function checkedFirst(session: Session): Promise<boolean> {
    if (!session.file) { await vscode.commands.executeCommand('ontocode.check'); }
    return session.file !== null;
}
