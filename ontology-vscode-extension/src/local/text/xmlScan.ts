import { RDF, resolveIri } from './format';

export type Prefixes = Record<string, string>;

export interface XmlReference {
    iri: string;
    start: number;
    end: number;
    raw: string | null;
}

export interface XmlStatement {
    predicate: string;
    start: number;
    end: number;
    selfClosed: boolean;
    resource: string | null;
    language: string;
    datatype: string | null;
    textStart: number;
    textEnd: number;
    nested: boolean;
    literalXml: boolean;
}

export interface XmlSubject {
    iri: string | null;
    fromId: boolean;
    depth: number;
    start: number;
    end: number;
    close: number;
    selfClosed: boolean;
    tag: string;
    prefixes: Prefixes;
    statements: XmlStatement[];
}

export interface XmlScan {
    subjects: XmlSubject[];
    references: XmlReference[];
    decode: (text: string) => string;
}

interface Attribute {
    name: string;
    value: string;
    raw: string;
    start: number;
    end: number;
}

interface OpenElement {
    prefixes: Prefixes;
    base: string;
    language: string;
    literal: boolean;
    name: string | null;
    subject: XmlSubject | null;
    statement: XmlStatement | null;
}

const MARKUP = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^\[>]*(?:\[[\s\S]*?\]\s*)?>|<\/([^\s<>\/="']+)\s*>|<([^\s<>\/="'!?]+)((?:\s+[^\s<>\/="']+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
const ATTRIBUTE = /([^\s<>\/="']+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const ENTITY = /<!ENTITY\s+([\w.-]+)\s+(?:"([^"]*)"|'([^']*)')\s*>/g;

export function scanXml(text: string, outlineOnly = false): XmlScan {
    return new XmlScanner(text, outlineOnly).run();
}

class XmlScanner {
    private readonly entities = new Map([['lt', '<'], ['gt', '>'], ['amp', '&'], ['quot', '"'], ['apos', '\'']]);
    private readonly subjects: XmlSubject[] = [];
    private readonly references: XmlReference[] = [];
    private readonly open: OpenElement[] = [];
    private literalDepth = 0;

    constructor(private readonly text: string, private readonly outlineOnly: boolean) { }

    run(): XmlScan {
        const markup = new RegExp(MARKUP);
        for (let match = markup.exec(this.text); match; match = markup.exec(this.text)) {
            if (match[0].startsWith('<!DOCTYPE')) {
                this.readEntities(match[0]);
            } else if (match[1]) {
                this.closeElement(match[1], match.index, markup.lastIndex);
            } else if (match[2]) {
                this.openElement(match, markup.lastIndex);
            }
        }
        return { subjects: this.subjects, references: this.references, decode: value => this.decode(value) };
    }

    private readEntities(doctype: string): void {
        for (const entity of doctype.matchAll(ENTITY)) {
            this.entities.set(entity[1], this.decode(entity[2] ?? entity[3]));
        }
    }

    private decode(value: string): string {
        if (!value.includes('&')) { return value; }
        return value.replace(/&(#x[0-9a-fA-F]+|#\d+|[\w.-]+);/g, (whole, name: string) => {
            if (!name.startsWith('#')) { return this.entities.get(name) ?? whole; }
            return String.fromCodePoint(name[1] === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1)));
        });
    }

    private closeElement(tag: string, start: number, end: number): void {
        const element = this.open.pop();
        if (!element) { return; }
        if (element.literal) { this.literalDepth--; }
        if (!this.literalDepth && element.name) { this.addTagReference(element.name, tag, start + 2); }
        if (element.statement) {
            element.statement.end = end;
            element.statement.textEnd = start;
        }
        if (element.subject) { element.subject.close = end; }
    }

    private openElement(match: RegExpExecArray, end: number): void {
        const parent = this.open[this.open.length - 1];
        const tag = match[2];
        const attributes = this.attributes(match[3], match.index + 1 + tag.length);
        const prefixes = withOwnPrefixes(parent?.prefixes ?? {}, attributes);
        const valueOf = (name: string): string | undefined => attributes.find(a => a.name === name)?.value;
        const base = valueOf('xml:base') || (parent?.base ?? '');
        const language = valueOf('xml:lang') ?? parent?.language ?? '';
        const name = expand(prefixes, tag);
        const rdf = rdfAttributes(prefixes, attributes);
        const literal = rdf.get('parseType')?.value === 'Literal';
        const element: OpenElement = { prefixes, base, language, literal, name: this.literalDepth ? null : name, subject: null, statement: null };
        if (!this.literalDepth) {
            this.addReferences(rdf, base);
            this.addTagReference(name, tag, match.index + 1);
            this.describe(element, parent, rdf, { tag, start: match.index, end, selfClosed: Boolean(match[4]) });
        }
        if (match[4]) { return; }
        this.open.push(element);
        if (literal) { this.literalDepth++; }
    }

    private describe(element: OpenElement, parent: OpenElement | undefined, rdf: Map<string, Attribute>,
        tag: { tag: string; start: number; end: number; selfClosed: boolean }): void {
        const iriOf = (name: string): string | null => {
            const attribute = rdf.get(name);
            return attribute ? resolveIri(element.base, attribute.value) : null;
        };
        if (parent?.subject && !parent.statement) {
            element.statement = {
                predicate: element.name ?? '', start: tag.start, end: tag.end, selfClosed: tag.selfClosed,
                resource: iriOf('resource'), language: element.language, datatype: iriOf('datatype'),
                textStart: tag.end, textEnd: tag.end, nested: false, literalXml: element.literal
            };
            if (!this.outlineOnly) { parent.subject.statements.push(element.statement); }
            return;
        }
        if (element.name === RDF + 'RDF') { return; }
        if (parent?.statement) { parent.statement.nested = true; }
        const id = rdf.get('ID');
        const iri = iriOf('about') ?? (id ? resolveIri(element.base, '#' + id.value) : null);
        element.subject = {
            iri, fromId: !rdf.has('about'), depth: this.open.length, start: tag.start, end: tag.end, close: tag.end,
            selfClosed: tag.selfClosed, tag: tag.tag, prefixes: element.prefixes, statements: []
        };
        if (iri) { this.subjects.push(element.subject); }
    }

    private attributes(source: string, offset: number): Attribute[] {
        return [...source.matchAll(ATTRIBUTE)].map(match => {
            const raw = match[2] ?? match[3];
            const end = offset + (match.index ?? 0) + match[0].length - 1;
            return { name: match[1], value: this.decode(raw), raw, start: end - raw.length, end };
        });
    }

    private addReferences(rdf: Map<string, Attribute>, base: string): void {
        if (this.outlineOnly) { return; }
        for (const name of ['about', 'resource', 'datatype', 'ID']) {
            const found = rdf.get(name);
            if (!found) { continue; }
            const iri = resolveIri(base, name === 'ID' ? '#' + found.value : found.value);
            this.references.push({ iri, start: found.start, end: found.end, raw: found.raw });
        }
    }

    private addTagReference(iri: string, tag: string, offset: number): void {
        if (this.outlineOnly) { return; }
        this.references.push({ iri, start: offset + tag.indexOf(':') + 1, end: offset + tag.length, raw: null });
    }
}

function withOwnPrefixes(inherited: Prefixes, attributes: Attribute[]): Prefixes {
    const own = attributes.filter(a => a.name === 'xmlns' || a.name.startsWith('xmlns:'));
    if (!own.length) { return inherited; }
    return { ...inherited, ...Object.fromEntries(own.map(a => [a.name === 'xmlns' ? '' : a.name.slice(6), a.value])) };
}

function expand(prefixes: Prefixes, name: string): string {
    const colon = name.indexOf(':');
    return colon < 0 ? (prefixes[''] ?? '') + name : (prefixes[name.slice(0, colon)] ?? '') + name.slice(colon + 1);
}

function rdfAttributes(prefixes: Prefixes, attributes: Attribute[]): Map<string, Attribute> {
    const found = new Map<string, Attribute>();
    for (const attribute of attributes) {
        if (attribute.name.startsWith('xml') || !attribute.name.includes(':')) { continue; }
        const name = expand(prefixes, attribute.name);
        if (name.startsWith(RDF)) { found.set(name.slice(RDF.length), attribute); }
    }
    return found;
}
