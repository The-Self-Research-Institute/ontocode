import * as vscode from 'vscode';
import { localName } from '../../webview-src/utils/healthLabelSuggestion';
import type { OntologyText } from './documents';
import { findStatement } from './places';
import { OWL, escapeForPattern, formatOf } from './text/format';
import { scanTurtle } from './text/turtleScan';
import { scanXml } from './text/xmlScan';

interface Group {
    start: number;
    end: number;
    direct?: boolean;
    holds: (iri: string) => boolean;
}

const GROUP = OWL + 'AllDisjointClasses';
const MEMBERS = OWL + 'members';
const WRITTEN_GROUP = /<DisjointClasses>[\s\S]*?<\/DisjointClasses>|\bDisjointClasses\([^\n]*|\bDisjointClasses:[\s\S]*?(?=\n\s*\n|$(?![\s\S]))/g;
const AFTER_DISJOINT_WITH = /(?<!<\/[\w-]*:?)\bdisjointWith\b(?:(?!<\/|\bdisjointWith\b|\b(?:SubClassOf|EquivalentTo|Annotations):|\]\s*,|;)[\s\S])*$/i;
const LONGEST_LIST = 2000;
const known = new WeakMap<OntologyText, { version: number; groups: Group[] }>();

export function saysNoOverlap(text: string): boolean {
    return text.endsWith(' cannot overlap');
}

export function findDisjointGroup(document: OntologyText, { text, iris }: { text: string; iris: string[] }): vscode.Range | null {
    return saysNoOverlap(text) ? disjointRule(document, iris)?.range ?? null : null;
}

export function disjointRule(document: OntologyText, iris: string[]): { range: vscode.Range; direct: boolean } | undefined {
    if (iris.length < 2 || new Set(iris).size !== iris.length) { return; }
    const group = groupsOf(document).find(({ holds }) => iris.every(holds));
    if (!group) {
        const range = iris.length === 2 ? findStatement(document, iris) : null;
        const end = range ? document.offsetAt(range.start) : 0;
        const before = document.getText().slice(Math.max(0, end - LONGEST_LIST), end);
        return range && AFTER_DISJOINT_WITH.test(before) ? { range, direct: true } : undefined;
    }
    return { range: new vscode.Range(document.positionAt(group.start), document.positionAt(group.end)), direct: !!group.direct };
}

function groupsOf(document: OntologyText): Group[] {
    const before = known.get(document);
    if (before?.version === document.version) { return before.groups; }
    const groups = readGroups(document.getText());
    known.set(document, { version: document.version, groups });
    return groups;
}

function readGroups(text: string): Group[] {
    try {
        const format = formatOf(text);
        const pairs: Group[] = [];
        const add = (a: string | null, b: string | null, { start, end }: { start: number; end: number }): void => {
            if (a && b) { pairs.push({ start, end, direct: true, holds: iri => iri === a || iri === b }); }
        };
        if (format === 'turtle') {
            const scan = scanTurtle(text);
            for (const subject of scan.subjects) {
                for (const pair of subject.pairs) {
                    if (pair.predicate !== OWL + 'disjointWith') { continue; }
                    for (const object of pair.objects) { add(subject.iri, object.iri, object); }
                }
            }
            return pairs.concat(listedGroups(text, scan.references, () => ')'));
        }
        const written = writtenGroups(text);
        if (format !== 'xml' || written.length) { return written; }
        const scan = scanXml(text);
        for (const subject of scan.subjects) {
            for (const statement of subject.statements) {
                if (statement.predicate === OWL + 'disjointWith') { add(subject.iri, statement.resource, statement); }
            }
        }
        return pairs.concat(listedGroups(text, scan.references, tag => '</' + tag));
    } catch {
        return [];
    }
}

function writtenGroups(text: string): Group[] {
    return [...text.matchAll(WRITTEN_GROUP)].map(({ index, 0: group }) => ({
        start: index, end: index + group.split(/[\r\n]/)[0].length,
        holds: iri => new RegExp('(?<![\\w-])' + escapeForPattern(localName(iri)) + '(?![\\w-])').test(group)
    }));
}

function listedGroups(text: string, references: Array<{ iri: string; start: number; end: number }>, closing: (tag: string) => string): Group[] {
    const groups: Group[] = [];
    let name: { start: number; end: number } | null = null;
    let listEnd = 0;
    let members = new Set<string>();
    for (const { iri, start, end } of references) {
        if (start < listEnd) {
            members.add(iri);
        } else if (iri === GROUP) {
            name = /<\/[^<>]*$/.test(text.slice(Math.max(0, start - 100), end)) ? null : { start, end };
        } else if (name && iri === MEMBERS) {
            const tag = /[^\s<]*$/.exec(text.slice(Math.max(0, start - 100), end))?.[0] ?? '';
            if (tag.startsWith('/')) { continue; }
            const stop = text.indexOf(closing(tag), end);
            if (stop < 0) { continue; }
            const inside = new Set<string>();
            members = inside;
            listEnd = stop;
            groups.push({ ...name, holds: wanted => inside.has(wanted) });
            name = null;
        }
    }
    return groups;
}
