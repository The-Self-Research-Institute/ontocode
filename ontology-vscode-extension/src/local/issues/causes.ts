import type { Issue } from './issue';

export function byCause(issues: Issue[]): Issue[][] {
    const groups = new Map<string, Issue[]>();
    for (const issue of issues) {
        const key = issue.cause?.key ?? issue.code;
        groups.set(key, [...(groups.get(key) ?? []), issue]);
    }
    const biggestFirst = (a: Issue[], b: Issue[]): number => (a[0].cause && b[0].cause ? b.length - a.length : 0);
    return [...groups.values()].sort(biggestFirst);
}
