import * as vscode from 'vscode';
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
import { Row } from '../views/row';
import { checkFolder } from './checkFolder';
import { pickBaseline } from './compareWith';
import { findByName } from './findByName';
import { findUses } from './findUses';
import { pickOtherFile } from './pickFile';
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
    showLog: () => void;
    openHelp: () => PromiseLike<unknown>;
    openReportPage: () => PromiseLike<boolean>;
}

type EntityArgument = Row | string | undefined;
type Action = (...args: never[]) => unknown;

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

function entityCommands({ session, places, search, edits, graph }: CommandParts): Record<string, Action> {
    const forEntity = (action: (iri: string, given?: string) => unknown) => (target: EntityArgument, given?: string) => {
        const iri = iriOf(target) ?? session.selected;
        return iri ? action(iri, typeof given === 'string' ? given : undefined) : null;
    };
    return {
        'select': forEntity(iri => places.select(iri)),
        'goTo': (range: vscode.Range, uri?: vscode.Uri, iri?: string) => {
            if (iri && iri !== session.selected) { session.select(iri); }
            return places.reveal(range, uri);
        },
        'find': async (typed?: unknown) => {
            if (await checkedFirst(session)) { findByName(session, places, typeof typed === 'string' ? typed : ''); }
        },
        'findUses': forEntity(iri => findUses(session, places, search, iri)),
        'showDetails': async (target: EntityArgument) => {
            const iri = iriOf(target);
            if (iri && session.file?.byIri.has(iri)) { session.select(iri); }
            await vscode.commands.executeCommand('ontocode.details.focus', { preserveFocus: true });
        },
        'openLargeGraph': () => graph.openLarge(),
        'addLabel': forEntity((iri, given) => edits.addLabel(iri, given)),
        'changeLabel': forEntity((iri, given) => edits.changeLabel(iri, given)),
        'rename': forEntity((iri, given) => edits.rename(iri, given)),
        'addParent': forEntity((iri, given) => edits.addParent(iri, given))
    };
}

function fixCommands({ fixer, removal }: CommandParts): Record<string, Action> {
    return {
        'fix': (target?: Row | Issue) => {
            const issue = target instanceof Row ? target.issue ?? fixer.firstOfKind(target.code ?? '') : target;
            return fixer.fix(issue);
        },
        'removeReason': (row?: Row) => (row?.issue && row.reason ? removal.remove(row.issue, row.reason) : null)
    };
}

function iriOf(target: EntityArgument): string | undefined {
    return typeof target === 'string' ? target : target?.iri ?? target?.issue?.iri;
}

async function checkedFirst(session: Session): Promise<boolean> {
    if (!session.file) { await vscode.commands.executeCommand('ontocode.check'); }
    return session.file !== null;
}
