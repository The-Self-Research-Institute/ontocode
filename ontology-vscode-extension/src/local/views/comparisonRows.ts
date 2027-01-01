import * as path from 'path';
import type { Comparison, ShownItem, ShownSide } from '../check/comparison';
import { count, plural } from '../numbers';
import { Row, command } from './row';

export function comparisonRows(comparison: Comparison | null): Row[] {
    if (!comparison) { return []; }
    const name = path.basename(comparison.other);
    const running = comparison.state === 'running';
    const close = new Row('Close the comparison', { icon: 'close', command: command('check.closeComparison', 'Close the comparison') });
    return [new Row((running ? 'Comparing with ' : 'Compared with ') + name, {
        icon: running ? 'sync~spin' : 'diff', open: true, description: summary(comparison), tooltip: comparison.other,
        children: () => [...results(comparison, name), close]
    })];
}

function summary({ state, onlyThere, onlyHere }: Comparison): string {
    if (state === 'failed') { return 'not possible'; }
    if (!onlyThere || !onlyHere) { return ''; }
    return onlyThere.total || onlyHere.total ? plural(onlyThere.total + onlyHere.total, 'difference') : 'same meaning';
}

function results(comparison: Comparison, name: string): Row[] {
    const { onlyThere, onlyHere, unnamed, moved, otherLanguage, problem, state } = comparison;
    if (state === 'failed') { return [new Row('One of the files could not be read', { icon: 'error', tooltip: problem, description: problem })]; }
    if (!onlyThere || !onlyHere) { return []; }
    const same = !onlyThere.total && !onlyHere.total;
    return [
        ...(same ? [new Row('Both files say the same', { icon: 'pass' })] : []),
        ...side('Only in ' + name, onlyThere, 'warning', true),
        ...side('Only in ' + path.basename(comparison.file), onlyHere, 'add', !onlyThere.total),
        ...(moved.amount ? [new Row(plural(moved.amount, 'name has', 'names have') + ' a new web address', {
            icon: 'link', description: 'matched by name', tooltip: 'For example\n' + moved.from + '\nis now\n' + moved.to
        })] : []),
        ...(otherLanguage ? [new Row(plural(otherLanguage, 'name') + ' with another language mark', {
            icon: 'tag', tooltip: 'The text is the same, but its language, such as @en, is gone or different.'
        })] : []),
        ...(unnamed ? [new Row('Some parts were not compared', {
            icon: 'info', description: count(unnamed), tooltip: 'They have no name of their own, so the two files cannot be matched there.'
        })] : [])
    ];
}

function side(title: string, shown: ShownSide, icon: string, open: boolean): Row[] {
    if (!shown.total) { return []; }
    const left = shown.total - shown.shown;
    return [new Row(title, {
        icon, color: icon === 'warning' ? 'list.warningForeground' : undefined, description: count(shown.total), open,
        children: () => [
            ...shown.statements.map(item => itemRow(item, item.text)),
            ...shown.entities.map(item => itemRow(item, item.text, 'everything about it')),
            ...shown.names.map(({ language, items }) => new Row(plural(items.length, languageName(language) + 'name'), {
                icon: 'tag', tooltip: 'Labels in this language', children: () => items.map(item => itemRow(item, item.text))
            })),
            ...(left ? [new Row('… ' + count(left) + ' more', {})] : [])
        ]
    })];
}

function itemRow({ range, uri }: ShownItem, text: string, note = ''): Row {
    const line = range ? path.basename(uri.fsPath) + ', line ' + (range.start.line + 1) : '';
    return new Row(text.charAt(0).toUpperCase() + text.slice(1), {
        icon: 'circle-small', description: [note, range ? 'line ' + (range.start.line + 1) : ''].filter(Boolean).join(', '),
        tooltip: line, command: range && command('goTo', 'Go to line', range, uri)
    });
}

function languageName(language: string): string {
    if (!language) { return ''; }
    try {
        return (new Intl.DisplayNames(['en'], { type: 'language' }).of(language) ?? language) + ' ';
    } catch {
        return language + ' ';
    }
}
