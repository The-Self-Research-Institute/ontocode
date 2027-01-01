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
    constructor(private readonly file: CheckedFile, private readonly explainedBeside: boolean) { }

    flat(issues: Issue[]): Row[] {
        return limited(issues, issue => this.issue(issue, true), SAVE_LIST);
    }

    grouped(issues: Issue[]): Row[] {
        const rows = byCause(issues).flatMap(same => {
            const needed = same[0].cause ? CAUSE_GROUPED_FROM : GROUPED_FROM;
            if (same.length < needed || (same[0].severity !== Severity.Problem && !same[0].cause)) { return same.map(issue => this.issue(issue, true)); }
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
        const [{ severity, reasons }] = issues;
        const [example, rule] = reasons;
        const conflict = severity === Severity.Serious;
        return new Row(text, {
            icon: ICONS[severity], color: COLORS[severity], description: conflict ? count(issues.length) : plural(issues.length, 'place'),
            tooltip: [example && 'For example: ' + example.text, rule?.text].filter(Boolean).join('\n'), command: conflict && !this.file.stale && issues[0].range ? command('goTo', 'Go to line', issues[0].range, undefined, issues[0].iri) : undefined,
            children: () => limited(issues, issue => this.issue(issue, conflict), SAVE_LIST)
        });
    }

    private issue(issue: Issue, withFix: boolean): Row {
        const { iri, reasons } = issue;
        const range = this.file.stale ? undefined : issue.range;
        const fixable = canFix(this.file, issue);
        const children = (): Row[] => [
            ...(withFix && fixable ? [fixRow(issue, fixHint(issue), 'Asks you first. You can undo it.')] : []),
            ...this.extra(issue, issue.explained),
            ...reasons.map(reason => this.reason(issue, reason)),
            ...this.extra(issue, issue.note)
        ];
        const line = range && issue.code !== 'UNREADABLE' ? range.start.line + 1 + ': ' : '';
        const place = range && (issue.clash || issue.code === 'IMPOSSIBLE') ? command('goTo', 'Go to line', range, undefined, iri)
            : iri && range && issue.code !== 'NAME' && this.file.byIri.has(iri) ? command('select', 'Select', iri)
                : range && command('goTo', 'Go to line', range);
        return new Row(line + (issue.short ?? issue.text), {
            icon: ICONS[issue.severity], color: COLORS[issue.severity],
            tooltip: [issue.text, range ? 'Line ' + (range.start.line + 1) : ''].filter(Boolean).join('\n'),
            context: this.context(issue, fixable), code: issue.code, iri, issue, command: place, open: true,
            children: !this.isBeside(issue) && (reasons.length || (withFix && fixable)) ? children : undefined
        });
    }

    private isBeside({ iri, code, clash }: Issue): boolean {
        return this.explainedBeside && iri !== undefined && (clash !== undefined || (code !== 'NAME' && this.file.byIri.has(iri)));
    }

    private extra({ iri }: Issue, said: IssueReason | undefined): Row[] {
        if (!said?.short) { return []; }
        return [new Row(said.short, { icon: 'info', tooltip: said.text, command: command('showDetails', 'Explain', iri) })];
    }

    private context(issue: Issue, fixable: boolean): string {
        const named = issue.iri && this.file.byIri.has(issue.iri);
        return 'issue' + (fixable ? ' fixable' : '') + (named ? ' named' : '');
    }

    private reason(issue: Issue, reason: IssueReason): Row {
        const { text, short, formal, uri } = reason;
        const range = this.file.stale ? undefined : reason.range;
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
