import { DISJOINT, saysKind } from '../issues/clash';
import { EQUIVALENT } from '../text/format';
import type { Issue, IssueReason } from '../issues/issue';
import type { Statement } from '../report';

type Name = (iri: string) => string;

function alsoSaid({ statement }: IssueReason, said: IssueReason[], predicate: string): boolean {
    const [subject, , object] = statement as Statement;
    return said.some(other => other.statement?.[1] === predicate
        && [other.statement[0], other.statement[2]].sort().join(' ') === [subject, object].sort().join(' '));
}

export function staysTrue(reason: IssueReason, said: IssueReason[]): string | undefined {
    const predicate = reason.statement?.[1];
    if (predicate === DISJOINT && alsoSaid(reason, said, EQUIVALENT)) { return 'They keep exactly the same members.'; }
    return predicate === EQUIVALENT && alsoSaid(reason, said, DISJOINT) ? 'They still cannot overlap.' : undefined;
}

export function claimOf(reason: IssueReason, name: Name, said: IssueReason[] = []): string {
    const [subject, predicate, object] = reason.statement as Statement;
    if (predicate === DISJOINT && alsoSaid(reason, said, EQUIVALENT)) {
        return '“' + name(subject) + '” and “' + name(object) + '” are really the same thing';
    }
    if (saysKind(reason.statement)) { return '“' + name(subject) + '” is not a “' + name(object) + '”'; }
    if (predicate === EQUIVALENT) { return '“' + name(subject) + '” and “' + name(object) + '” do not have the same members'; }
    return predicate === DISJOINT
        ? 'Something can be both “' + name(subject) + '” and “' + name(object) + '”' : 'This is wrong: ' + reason.text;
}

export function questionOf({ clash, heading, code, iri }: Issue, name: Name): string {
    if (clash) { return '“' + name(clash.about) + '” is listed as both “' + clash.both.map(name).join('” and “') + '”. What is wrong?'; }
    if (heading) { return heading + '. What is wrong?'; }
    return code === 'IMPOSSIBLE' && iri
        ? '“' + name(iri) + '” can’t have members. What is wrong?' : 'These statements cannot all be true. What is wrong?';
}

export function rulesLast(reasons: IssueReason[]): IssueReason[] {
    const isRule = (reason: IssueReason): number => Number(reason.statement?.[1] === DISJOINT);
    return [...reasons].sort((a, b) => isRule(a) - isRule(b));
}
