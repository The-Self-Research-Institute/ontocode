import { OWL } from '../text/format';
import { DISJOINT } from './clash';
import type { IssueDraft, IssueReason } from './issue';

const SAME_MEMBERS = OWL + 'equivalentClass';

export function explainTogether(drafts: IssueDraft[], name: (iri: string) => string, under = new Map<string, string>()): IssueDraft[] {
    const said = drafts.map(draft => new Set((draft.reasons ?? []).map(identity)));
    const inherits = (index: number): boolean => under.has(drafts[index].iri!);
    const bySize = said.map((_, index) => index).filter(index => said[index].size && !inherits(index)).sort((a, b) => said[a].size - said[b].size || a - b);
    const subsetRoot = said.map((own, index) => (inherits(index) ? index : bySize.find(other => [...said[other]].every(text => own.has(text))) ?? index));
    const indexOf = new Map(drafts.map((draft, index) => [draft.iri!, index]));
    const rootOf = subsetRoot.map((own, index) => {
        const seed = indexOf.get(under.get(drafts[index].iri!) ?? '');
        return seed === undefined ? own : subsetRoot[seed];
    });
    const groups = new Map<number, number[]>();
    const listed = new Set(bySize);
    for (const index of [...bySize, ...said.map((_, i) => i).filter(i => !listed.has(i))]) {
        const known = groups.get(rootOf[index]);
        if (known) { known.push(index); } else { groups.set(rootOf[index], [index]); }
    }
    const atLeast = under.size || said.some(own => !own.size) ? 'at least ' : '';
    return [...groups].sort(([, a], [, b]) => b.length - a.length).flatMap(([root, members]) => {
        const pair = disjointPair(drafts[root].reasons ?? []);
        const title = pair ? name(pair[0]) + ' and ' + name(pair[1]) + ' conflict'
            : 'Same cause as ' + name(drafts[root].iri!);
        const source = pair ? 'conflict between ' + name(pair[0]) + ' and ' + name(pair[1]) : 'same cause as ' + name(drafts[root].iri!);
        const shared = members.length > 1 ? '. This affects ' + atLeast + members.length + ' classes' : '';
        return members.map(index => {
            const draft = drafts[index];
            const text = sentence(draft, name, index === root ? undefined : source) + shared;
            return {
                ...draft,
                heading: emptyPair(draft, name),
                cause: members.length > 1 ? { key: 'conflict ' + drafts[root].iri, text: title, atLeast: atLeast ? true : undefined } : undefined,
                explained: { ...draft.explained, text }
            };
        });
    });
}

function identity({ statement, axiom, text }: IssueReason): string {
    return statement ? statement.join(' ') : axiom ?? text;
}

function sentence(draft: IssueDraft, name: (iri: string) => string, comesFrom: string | undefined): string {
    const start = 'Nothing can be a ' + name(draft.iri!);
    if (comesFrom) { return start + ', because of the ' + comesFrom; }
    const reasons = draft.reasons ?? [];
    if (!reasons.length) { return start + '. The reason was not worked out for this one'; }
    const pair = sameAndApart(reasons);
    if (pair) {
        return start + ': ' + name(pair[0]) + ' and ' + name(pair[1]) + ' have the same members, yet cannot overlap';
    }
    return draft.explained?.text ? start + '. ' + draft.explained.text : start + ', given the statements below';
}

function sameAndApart(reasons: IssueReason[]): [string, string] | undefined {
    const pair = disjointPair(reasons);
    const same = pair && reasons.some(({ drawn }) => drawn?.[1] === SAME_MEMBERS && pair.includes(drawn[0]) && pair.includes(drawn[2]));
    return same ? pair : undefined;
}

function emptyPair({ iri, reasons = [] }: IssueDraft, name: (iri: string) => string): string | undefined {
    const pair = sameAndApart(reasons);
    return pair && pair.includes(iri!) ? name(pair[0]) + ' and ' + name(pair[1]) + ' must both be empty' : undefined;
}

function disjointPair(reasons: IssueReason[]): [string, string] | undefined {
    const found = reasons.find(reason => reason.drawn?.[1] === DISJOINT)?.drawn;
    return found ? [found[0], found[2]] : undefined;
}
