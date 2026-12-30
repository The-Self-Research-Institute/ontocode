import * as path from 'path';
import type { CheckedFile } from '../check/checkedFile';
import { canFix, canRemove, fixHint } from '../fixing/fixable';
import { byCause } from '../issues/causes';
import { Issue, IssueReason, Severity, kindName } from '../issues/issue';
import { count, plural } from '../numbers';
import { Row, RowOptions, command, limited } from './row';

const ICONS = ['error', 'warning', 'info'];
const COLORS: Array<string | undefined> = ['list.errorForeground', 'list.warningForeground', undefined];
const GROUPED_FROM = 4;
const CAUSE_GROUPED_FROM = 2;
const OPEN_GROUP_BELOW = 50;
const SAVE_LIST: RowOptions = {
    description: 'save the list for Excel to see all', command: command('issues.save', 'Save this list')
};

export class IssueRows {
    constructor(private readonly file: CheckedFile) { }

    flat(issues: Issue[]): Row[] {
        return limited(issues, issue => this.issue(issue, true), SAVE_LIST);
    }

    grouped(issues: Issue[]): Row[] {
        const rows = byCause(issues).flatMap(same => {
            const needed = same[0].cause ? CAUSE_GROUPED_FROM : GROUPED_FROM;
            if (same.length < needed || same[0].severity !== Severity.Problem) { return same.map(issue => this.issue(issue, true)); }
            return [same[0].cause ? this.causeGroup(same[0].cause.text, same) : this.group(same[0].code, same)];
        });
        return limited(rows, row => row, SAVE_LIST);
    }

    private group(code: string, issues: Issue[]): Row {
        const firstFixable = issues.find(issue => canFix(this.file, issue));
        const fix = firstFixable
            ? [fixRow(firstFixable, 'one at a time', 'Starts with the first one. Asks you first.')] : [];
        return new Row(kindName(code), {
            icon: 'warning', color: COLORS[Severity.Problem], context: 'issue kind', code,
            description: count(issues.length), open: issues.length < OPEN_GROUP_BELOW,
            children: () => [...fix, ...limited(issues, issue => this.issue(issue, false), SAVE_LIST)]
        });
    }

    private causeGroup(text: string, issues: Issue[]): Row {
        const [example, rule] = issues[0].reasons;
        return new Row(text, {
            icon: 'warning', color: COLORS[Severity.Problem], description: plural(issues.length, 'place'),
            tooltip: [example && 'For example: ' + example.text, rule?.text].filter(Boolean).join('\n'),
            children: () => limited(issues, issue => this.issue(issue, false), SAVE_LIST)
        });
    }

    private issue(issue: Issue, withFix: boolean): Row {
        const { iri, range, reasons } = issue;
        const fixable = canFix(this.file, issue);
        const children = (): Row[] => [
            ...(withFix && fixable ? [fixRow(issue, fixHint(issue), 'Asks you first. You can undo it.')] : []),
            ...reasons.map(reason => this.reason(issue, reason))
        ];
        const line = range && issue.code !== 'UNREADABLE' ? range.start.line + 1 + ': ' : '';
        const place = iri && range && issue.code !== 'NAME' && this.file.byIri.has(iri) ? command('select', 'Select', iri) : range && command('goTo', 'Go to line', range);
        return new Row(line + (issue.short ?? issue.text), {
            icon: ICONS[issue.severity], color: COLORS[issue.severity],
            tooltip: [issue.short ? issue.text : '', range ? 'Line ' + (range.start.line + 1) : ''].filter(Boolean).join('\n'),
            context: this.context(issue, fixable), code: issue.code, iri, issue, command: place, open: true,
            children: reasons.length || (withFix && fixable) ? children : undefined
        });
    }

    private context(issue: Issue, fixable: boolean): string {
        const named = issue.iri && this.file.byIri.has(issue.iri);
        return 'issue' + (fixable ? ' fixable' : '') + (named ? ' named' : '');
    }

    private reason(issue: Issue, reason: IssueReason): Row {
        const { text, short, formal, range, uri } = reason;
        const other = uri ? path.basename(uri.fsPath) : '';
        const line = range ? 'line ' + (range.start.line + 1) : '';
        const details = [short && short !== text ? text : '', formal ? 'In OWL: ' + formal : '',
            range ? 'Line ' + (range.start.line + 1) + (other ? ' of ' + other : '') : ''];
        return new Row(short ?? text, {
            icon: 'circle-small', description: [other, line].filter(Boolean).join(', '),
            tooltip: details.filter(Boolean).join('\n'),
            context: canRemove(this.file, reason) ? 'reason removable' : 'reason', issue, reason,
            command: reason.command ?? (range && command('goTo', 'Go to line', range, uri, issue.iri))
        });
    }
}

function fixRow(issue: Issue, description: string, tooltip: string): Row {
    return new Row('Fix…', {
        icon: 'wrench', color: 'textLink.foreground', description, tooltip, command: command('fix', 'Fix', issue)
    });
}
