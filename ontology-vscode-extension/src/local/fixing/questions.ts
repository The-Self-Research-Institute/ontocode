import type { Issue, IssueReason } from '../issues/issue';
import type { Statement } from '../report';
import { OWL, RDF, RDFS } from '../text/format';

const DISJOINT = OWL + 'disjointWith';
const KIND_OF = [RDFS + 'subClassOf', RDF + 'type'];

type Name = (iri: string) => string;

export function claimOf(reason: IssueReason, name: Name): string {
    const [subject, predicate, object] = reason.statement as Statement;
    if (KIND_OF.includes(predicate)) { return '“' + name(subject) + '” is not a “' + name(object) + '”'; }
    return predicate === DISJOINT
        ? 'Something can be both “' + name(subject) + '” and “' + name(object) + '”' : 'This is wrong: ' + reason.text;
}

export function questionOf(issue: Issue, name: Name): string {
    const statements = issue.reasons.flatMap(r => (r.statement ? [r.statement] : []));
    const disjoint = statements.find(([, predicate]) => predicate === DISJOINT);
    const start = issue.iri ?? '';
    const above = everythingAbove(start, statements);
    return disjoint && above.has(disjoint[0]) && above.has(disjoint[2])
        ? '“' + name(start) + '” is listed as both “' + name(disjoint[0]) + '” and “' + name(disjoint[2]) + '”. What is wrong?'
        : 'These statements cannot all be true. What is wrong?';
}

export function rulesLast(reasons: IssueReason[]): IssueReason[] {
    const isRule = (reason: IssueReason): number => Number(reason.statement?.[1] === DISJOINT);
    return [...reasons].sort((a, b) => isRule(a) - isRule(b));
}

function everythingAbove(start: string, statements: Statement[]): Set<string> {
    const above = new Set([start]);
    let size = 0;
    while (size !== above.size) {
        size = above.size;
        for (const [subject, predicate, object] of statements) {
            if (above.has(subject) && KIND_OF.includes(predicate)) { above.add(object); }
        }
    }
    return above;
}
