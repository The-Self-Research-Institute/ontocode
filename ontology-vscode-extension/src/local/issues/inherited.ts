import type { Follow, Reason } from '../report';

const LONGEST_CHAIN = 30;

export function inheritedReasons(why: Map<string, Reason[]>, follows: Follow[],
    name: (iri: string) => string): { why: Map<string, Reason[]>; under: Map<string, string> } {
    const under = new Map<string, string>();
    if (!follows.length) { return { why, under }; }
    const found = new Map(why);
    for (const { iri, under: parent, because } of follows) {
        const own = found.get(parent);
        const seed = under.get(parent) ?? parent;
        if (found.get(iri)?.length) { under.set(iri, seed); }
        if (!own?.length || found.get(iri)?.length) { continue; }
        const short = own.length < LONGEST_CHAIN;
        const owner = name(short ? parent : seed) + ' ';
        const above = (short ? own : found.get(seed) as Reason[])
            .map(reason => reason.self
                ? { ...reason, self: false, text: reason.text.replace(/^it /, () => owner) } : reason);
        found.set(iri, [because, ...above]);
        under.set(iri, seed);
    }
    return { why: found, under };
}
