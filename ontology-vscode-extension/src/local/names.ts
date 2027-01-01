import { localName } from '../../webview-src/utils/healthLabelSuggestion';

const ENOUGH_NEIGHBOURS = 3;
const LONG_FAMILY_NAME = 7;
const MOST_TYPING_SLIPS = 2;

export interface UnknownName {
    iri: string;
    suggestion?: string;
}

export function unknownNames(used: string[], described: Set<string>): UnknownName[] {
    const families = new Map<string, string[]>();
    for (const iri of described) {
        const family = families.get(familyOf(iri));
        if (family) { family.push(iri); } else { families.set(familyOf(iri), [iri]); }
    }
    return used
        .filter(iri => !described.has(iri) && localName(iri) !== iri)
        .map(iri => ({ iri, neighbours: families.get(familyOf(iri)) ?? [], sameNumber: sameNumberInCloseFamily(iri, families, described) }))
        .filter(({ neighbours, sameNumber }) => neighbours.length >= ENOUGH_NEIGHBOURS || sameNumber)
        .map(({ iri, neighbours, sameNumber }) => ({ iri, suggestion: sameNumber ?? closest(iri, neighbours) }));
}

function sameNumberInCloseFamily(iri: string, families: Map<string, string[]>, described: Set<string>): string | undefined {
    const [place, family] = familyOf(iri).split('|');
    if (family.length < LONG_FAMILY_NAME) { return undefined; }
    const number = iri.slice(place.length + family.length);
    return [...families.keys()]
        .map(key => key.split('|'))
        .filter(([otherPlace, other]) => otherPlace === place && other !== family && other.length >= LONG_FAMILY_NAME
            && typingDistance(family.toLowerCase(), other.toLowerCase(), MOST_TYPING_SLIPS) <= MOST_TYPING_SLIPS)
        .map(([, other]) => place + other + number)
        .find(candidate => described.has(candidate));
}

function familyOf(iri: string): string {
    const name = localName(iri);
    const numbered = /^(.*[_:-])\d+$/.exec(name);
    return iri.slice(0, iri.length - name.length) + '|' + (numbered ? numbered[1] : '');
}

export function closest(iri: string, candidates: string[]): string | undefined {
    const name = localName(iri).toLowerCase();
    if (/\d/.test(name) || name.length <= 3) { return undefined; }
    const allowed = name.length < 6 ? 1 : 2;
    let best: { iri: string; distance: number } | undefined;
    for (const candidate of candidates) {
        const distance = typingDistance(name, localName(candidate).toLowerCase(), allowed);
        if (distance <= allowed && (!best || distance < best.distance)) { best = { iri: candidate, distance }; }
    }
    return best?.iri;
}

function typingDistance(a: string, b: string, allowed: number): number {
    if (Math.abs(a.length - b.length) > allowed) { return allowed + 1; }
    let beforePrevious: number[] = [];
    let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        const current = [i];
        for (let j = 1; j <= b.length; j++) {
            const replaced = previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1);
            current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, replaced);
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
                current[j] = Math.min(current[j], beforePrevious[j - 2] + 1);
            }
        }
        beforePrevious = previous;
        previous = current;
    }
    return previous[b.length];
}
