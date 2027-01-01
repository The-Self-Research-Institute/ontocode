import { count, plural } from '../numbers';
import { Issue, Severity } from './issue';

export function conflictKey({ cause }: Issue): string | undefined {
    return cause?.key.startsWith('conflict ') ? cause.key : undefined;
}

export function grouped(issues: Issue[]): Issue[][] {
    const groups = new Map<string | Issue, Issue[]>();
    for (const issue of issues) {
        const key = conflictKey(issue) ?? issue;
        const known = groups.get(key);
        if (known) { known.push(issue); } else { groups.set(key, [issue]); }
    }
    return [...groups.values()];
}

export function rootOf(group: Issue[]): Issue {
    return group.find(issue => conflictKey(issue) === 'conflict ' + issue.iri) ?? group[0];
}

export function totalWords(real: Issue[]): string | undefined {
    const groups = grouped(real);
    const conflicts = groups.filter(([first]) => conflictKey(first)).length;
    if (!conflicts) { return undefined; }
    const alone = (severity: Severity): number => groups.filter(([first]) => !conflictKey(first) && first.severity === severity).length;
    const serious = alone(Severity.Serious);
    const warnings = alone(Severity.Problem);
    return [plural(conflicts, 'conflict'), ...(serious ? [plural(serious, 'serious problem')] : []),
        ...(warnings ? [plural(warnings, 'warning')] : [])].join(', ');
}

export function byCause(issues: Issue[]): Issue[][] {
    const groups = new Map<string, Issue[]>();
    for (const issue of issues) {
        const key = issue.cause?.key ?? issue.code;
        const known = groups.get(key);
        if (known) { known.push(issue); } else { groups.set(key, [issue]); }
    }
    const biggestFirst = (a: Issue[], b: Issue[]): number => (a[0].cause && b[0].cause ? b.length - a.length : 0);
    return [...groups.values()].sort(biggestFirst);
}

export function conflictWords(serious: Issue[]): string | undefined {
    const inConflict = serious.flatMap(({ cause }) => (cause?.key.startsWith('conflict ') ? [cause.key] : []));
    if (!inConflict.length) { return undefined; }
    const others = serious.length - inConflict.length;
    return plural(new Set(inConflict).size, 'conflict') + (others ? ' + ' + count(others) + ' other' : '');
}
