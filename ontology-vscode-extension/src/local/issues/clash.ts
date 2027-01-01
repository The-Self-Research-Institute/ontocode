import { saysNoOverlap } from '../disjointGroups';
import type { Reason, Statement } from '../report';
import { OWL, RDF, RDFS } from '../text/format';

export const DISJOINT = OWL + 'disjointWith';
const TYPE = RDF + 'type';
const KIND_OF = [RDFS + 'subClassOf', TYPE];

export interface Clash {
    about: string;
    both: [string, string];
}

export function saysKind(statement: Statement | undefined): boolean {
    return statement !== undefined && KIND_OF.includes(statement[1]);
}

export function clashOf(because: Reason[], about?: string): Clash | undefined {
    const kinds = because.flatMap(({ rm }) => (rm && saysKind(rm) ? [rm] : []));
    const rules = because.filter(({ text }) => saysNoOverlap(text));
    const starts = about ? [about] : [...new Set(kinds.filter(([, predicate]) => predicate === TYPE).map(([subject]) => subject))];
    for (const start of starts) {
        const above = everythingAbove(start, kinds);
        for (const { iris } of rules) {
            const [first, second] = iris.filter(iri => above.has(iri));
            if (second) { return { about: start, both: [first, second] }; }
        }
    }
    return undefined;
}

function everythingAbove(start: string, kinds: Statement[]): Set<string> {
    const above = new Set([start]);
    let size = 0;
    while (size !== above.size) {
        size = above.size;
        for (const [subject, , object] of kinds) {
            if (above.has(subject)) { above.add(object); }
        }
    }
    return above;
}
