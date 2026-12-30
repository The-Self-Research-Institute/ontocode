import type { CheckedFile } from '../check/checkedFile';
import type { FolderFile, Session } from '../check/session';
import { Severity, kindName } from '../issues/issue';
import type { Issue } from '../issues/issue';
import { count, plural } from '../numbers';
import type { RuleRow } from '../rules/ruleIssues';
import { comparisonRows } from './comparisonRows';
import { IssueRows } from './issueRows';
import { compareNames } from './outline';
import { Row, RowOptions, command } from './row';
import { verdictRows } from './verdict';

const LINK = 'textLink.foreground';

export function issuesView(session: Session): Row[] {
    const file = session.file;
    if (!file) { return []; }
    const visible = session.visibleIssues();
    return [
        checkRow(file),
        ...comparisonRows(session.comparison),
        ...(session.folder ? [folderRow(session.folder)] : []),
        ...[...session.fixes.unsaved].reverse().map(text =>
            new Row(text, { icon: 'pass', description: 'not saved yet', tooltip: 'Save to keep it, or undo it.' })),
        ...(file.failure || file.report.error ? new IssueRows(file).flat(visible) : [
            ...verdictRows(visible),
            ...stateRows(file, session.baseline?.name ?? 'your last commit'),
            ...issueSections(file, visible),
            ...hiddenRows(session, visible.length),
            ...ruleRows(file)
        ]),
        new Row('Report a problem', {
            icon: 'feedback', description: 'or tell us what is missing',
            tooltip: 'Opens a page in your browser, no account needed. Nothing from your file is sent.',
            command: command('reportProblem', 'Report a problem')
        })
    ];
}

function checkRow(file: CheckedFile): Row {
    return new Row('Check this file', {
        icon: 'play', color: LINK, description: file.stale ? 'the text has changed' : 'again',
        tooltip: file.stale
            ? 'This list shows the last check. The text has changed since then.\nClick to check again, or save the file.'
            : 'Checks the file that is open in the editor.',
        command: command('check', 'Check this file')
    });
}

function issueSections(file: CheckedFile, visible: Issue[]): Row[] {
    const rows = new IssueRows(file);
    const of = (severity: Severity): Issue[] => visible.filter(i => i.severity === severity);
    const [serious, problems, hints] = [of(Severity.Serious), of(Severity.Problem), of(Severity.Hint)];
    const section = (title: string, issues: Issue[], options: RowOptions): Row[] => (issues.length ? [new Row(title, {
        description: count(issues.length), children: () => rows.grouped(issues), ...options
    })] : []);
    const fresh = serious.filter(i => i.isNew).length;
    const news = !file.since || !fresh ? '' : fresh === serious.length ? ', new' : ', ' + fresh + ' new';
    return [
        ...section('Serious problems', serious, {
            icon: 'error', color: 'list.errorForeground', open: true, description: count(serious.length) + news,
            children: () => rows.flat(serious)
        }),
        ...(file.since ? sinceSections(file.since, problems, visible, section) : section('Problems', problems, { icon: 'warning', open: true })),
        ...(!file.since && !visible.length && file.rules !== 'running' ? [new Row(cleanText(file), { icon: 'pass' })] : []),
        ...section('Worth a look', hints, {
            icon: 'info', open: !serious.length && !problems.length, tooltip: 'These may be fine. They are not counted as problems.'
        })
    ];
}

function sinceSections(since: string, problems: Issue[], visible: Issue[],
    section: (title: string, issues: Issue[], options: RowOptions) => Row[]): Row[] {
    const fresh = problems.filter(i => i.isNew);
    const unknown = problems.filter(i => i.fromRules && i.isNew === undefined);
    const nothing = visible.some(i => i.isNew) || unknown.length ? [] : [new Row('Nothing new since ' + since, { icon: 'pass' })];
    return [
        ...(fresh.length ? section('New since ' + since, fresh, { icon: 'git-commit', open: true }) : nothing),
        ...section('Already in ' + since, problems.filter(i => !i.isNew && !unknown.includes(i)), { icon: 'history' }),
        ...section('Rule problems not compared with ' + since, unknown, { icon: 'question' })
    ];
}

function cleanText(file: CheckedFile): string {
    if (file.unchecked) { return 'No contradictions found'; }
    return file.report.rules || file.ruleRows.some(rule => rule.unusable) ? 'No problems found in what was checked' : 'No problems found';
}

function hiddenRows(session: Session, visible: number): Row[] {
    const file = session.file as CheckedFile;
    const hidden = file.issues.filter(i => !i.fixed).length - visible;
    return [
        ...(hidden ? [new Row(count(hidden) + ' hidden', {
            icon: 'eye-closed', description: 'show them again', command: command('issues.showAll', 'Show them again')
        })] : []),
        ...(file.leftOut ? [new Row('Deprecated entities left out', {
            icon: 'archive', description: count(file.leftOut), tooltip: 'They are not reported for a missing label or for standing alone.'
        })] : [])
    ];
}

function ruleRows(file: CheckedFile): Row[] {
    if (file.rules === 'running') { return [new Row('Checking SHACL rules', { icon: 'sync~spin' })]; }
    const shown = (rule: RuleRow): boolean => rule.unusable || !rule.sameFile;
    return file.ruleRows.filter(shown).map(rule => new Row((rule.unusable ? 'Not checked against ' : 'Also checked against ') + rule.name, {
        icon: rule.unusable || rule.faulty ? 'warning' : 'checklist', color: rule.unusable || rule.faulty ? 'list.warningForeground' : undefined,
        description: rule.note, tooltip: rule.note + '\nSHACL rules say what the data must look like. Click to open them.',
        command: { command: 'vscode.open', title: 'Open', arguments: [rule.uri] },
        children: rule.notes.length ? () => rule.notes.map(note => new Row(note, { icon: 'circle-small' })) : undefined
    }));
}

function stateRows(file: CheckedFile, since: string): Row[] {
    return [
        ...(file.slowChecks.length ? [new Row('Some checks took too long', {
            icon: 'info', description: count(file.slowChecks.length) + ' left out', tooltip: file.slowChecks.map(kindName).join(', ')
        })] : []),
        ...(file.unchecked ? [new Row('Labels were not checked', {
            icon: 'info', description: 'only contradictions were',
            tooltip: (file.style ? 'This file is written in ' + file.style + '. ' : '')
                + 'Labels, loops and unused parts are checked only in files written as RDF/XML, Turtle or N-Triples.'
        })] : []),
        ...(file.report.rules ? [new Row('SWRL rules were not run', {
            icon: 'warning', color: 'list.warningForeground', description: plural(file.report.rules, 'rule'),
            tooltip: 'This check leaves out the if-then rules (SWRL) in this file, so problems that only show up with them are missing here.'
        })] : []),
        ...thoroughRows(file),
        ...(file.comparing ? [new Row('Comparing with ' + since, { icon: 'sync~spin' })] : [])
    ];
}

function thoroughRows(file: CheckedFile): Row[] {
    const quickIsDone = 'The quick check is complete, and this list shows its result.\n';
    const row = (description: string, tooltip: string, again: boolean): Row[] => [new Row('Thorough check not finished', {
        icon: 'clock', description, tooltip: quickIsDone + tooltip,
        command: again ? command('check.longer', 'Let it run longer') : undefined
    })];
    if (file.thorough === 'stopped') {
        return row('run longer', 'The thorough check stopped after ' + file.thoroughSeconds
            + ' seconds. A few rare contradictions are found only by it.\nClick to give it 3 minutes and more memory.', true);
    }
    if (file.thorough !== 'failed') { return []; }
    if (file.thoroughProblem !== 'memory') {
        return row('not possible here', 'The thorough check cannot work with this file: ' + file.thoroughProblem, false);
    }
    return file.memory === '2g'
        ? row('needs more than 2 GB', 'The thorough check ran out of memory, although it had 2 GB.', false)
        : row('use 2 GB', 'The thorough check ran out of memory. Click to run it again with 2 GB.', true);
}

function folderRow(files: FolderFile[]): Row {
    const row = (file: FolderFile): Row => new Row(file.name, {
        icon: file.serious ? 'error' : file.problems ? 'warning' : 'pass',
        color: file.serious ? 'list.errorForeground' : file.problems ? 'list.warningForeground' : undefined,
        description: [file.serious && file.serious + ' serious', file.problems && plural(file.problems, 'warning')].filter(Boolean).join(', ')
            || 'no problems',
        command: { command: 'vscode.open', title: 'Open', arguments: [file.uri] }
    });
    const found = files.filter(f => f.serious || f.problems)
        .sort((a, b) => b.serious - a.serious || b.problems - a.problems || compareNames(a.name, b.name));
    const clean = files.filter(f => !f.serious && !f.problems);
    return new Row('This folder', {
        icon: 'folder', context: 'folderList', description: plural(files.length, 'file') + ' checked', open: true,
        children: () => [...found.map(row), ...(clean.length ? [new Row(plural(clean.length, 'file') + ' without problems', {
            icon: 'pass', children: () => clean.map(row)
        })] : [])]
    });
}
