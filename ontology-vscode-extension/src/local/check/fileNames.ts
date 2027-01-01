import * as path from 'path';
import { localName } from '../../../webview-src/utils/healthLabelSuggestion';
import type { OntologyText } from '../documents';
import { blocksOf } from '../places';
import type { Entity } from '../report';
import { OWL, RDF, SHACL, formatOf } from '../text/format';
import { scanTurtle } from '../text/turtleScan';
import { Prefixes, scanXml } from '../text/xmlScan';

export interface FileNames {
    standard: Set<string>;
    untyped: string[];
    rules: string[];
    undeclared: Set<string>;
    prefixes: Array<[prefix: string, space: string]>;
}

interface WrittenSubject {
    iri: string;
    typed: boolean;
    rule: boolean;
}

export const NO_NAMES: FileNames = { standard: new Set(), untyped: [], rules: [], undeclared: new Set(), prefixes: [] };

const MOST_TEXT = 5e6;
const STANDARD_SPACES = [
    'http://www.w3.org/ns/shacl#', 'http://www.w3.org/ns/shacl-test#',
    'http://www.w3.org/2001/sw/DataAccess/tests/test-manifest#', 'http://datashapes.org/dash#'
];

export function namesIn(document: OntologyText, entities: Entity[]): FileNames {
    const written = blocksOf(document);
    const standard = new Set(entities.map(e => e.iri)
        .filter(iri => isTheFileItself(iri, document) || (isStandard(iri) && !written.has(iri))));
    const text = document.getText();
    if (text.length > MOST_TEXT) { return { ...NO_NAMES, standard }; }
    try {
        const { subjects, prefixes } = subjectsOf(text);
        if (!subjects.length) { return { ...NO_NAMES, standard }; }
        const own = subjects.filter(s => !isStandard(s.iri) && !isTheFileItself(s.iri, document));
        const typed = new Set(subjects.filter(s => s.typed).map(s => s.iri));
        const rules = new Set(own.filter(s => s.rule).map(s => s.iri));
        const known = new Set([...entities.map(e => e.iri), ...typed, ...rules]);
        return {
            standard, rules: [...rules], prefixes: Object.entries(prefixes),
            untyped: [...new Set(own.map(s => s.iri).filter(iri => !known.has(iri)))],
            undeclared: new Set(entities.filter(e => e.kind === 'annotationProperty' && !typed.has(e.iri)).map(e => e.iri))
        };
    } catch {
        return { ...NO_NAMES, standard };
    }
}

export function originOf(iri: string, { prefixes }: FileNames): string {
    const space = iri.slice(0, iri.length - localName(iri).length);
    const prefix = prefixes.find(([name, address]) => name && address === space)?.[0];
    return prefix ? prefix + ':' + localName(iri) : space;
}

function subjectsOf(text: string): { subjects: WrittenSubject[]; prefixes: Prefixes } {
    const format = formatOf(text);
    const isType = ({ predicate }: { predicate: string | null }): boolean => predicate === RDF + 'type';
    const isRule = ({ predicate }: { predicate: string | null }): boolean => Boolean(predicate?.startsWith(SHACL));
    if (format === 'turtle') {
        const { subjects, prefixes } = scanTurtle(text);
        return { subjects: subjects.map(s => ({ iri: s.iri, typed: s.pairs.some(isType), rule: s.pairs.some(isRule) })), prefixes };
    }
    if (format !== 'xml') { return { subjects: [], prefixes: {} }; }
    const { subjects } = scanXml(text);
    const named = subjects.filter(s => s.iri && s.depth === 1)
        .map(s => ({ iri: s.iri as string, typed: !/(^|:)Description$/.test(s.tag) || s.statements.some(isType), rule: s.statements.some(isRule) }));
    return { subjects: named, prefixes: subjects[0]?.prefixes ?? {} };
}

function isStandard(iri: string): boolean {
    return STANDARD_SPACES.some(space => iri.startsWith(space)) || iri.startsWith(OWL);
}

function isTheFileItself(iri: string, document: OntologyText): boolean {
    if (!iri.startsWith('file:')) { return !iri; }
    const name = localName(iri);
    return name === encodeURI(path.basename(document.fileName)) || name === 'unsaved' + path.extname(document.fileName);
}
