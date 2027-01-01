export const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
export const RDFS = 'http://www.w3.org/2000/01/rdf-schema#';
export const OWL = 'http://www.w3.org/2002/07/owl#';
export const SHACL = 'http://www.w3.org/ns/shacl#';
export const EQUIVALENT = OWL + 'equivalentClass';

export type TextFormat = 'xml' | 'turtle' | 'functional' | 'manchester' | 'other';

const HEAD_LENGTH = 6000;

export function formatOf(text: string): TextFormat {
    const head = text.slice(0, HEAD_LENGTH);
    if (/^\s*(?:[{[]\s*["{}\]]|format-version:)|<TriX\b/.test(head)) { return 'other'; }
    if (/<(?:\w+:)?RDF\b|<\?xml|<!DOCTYPE/.test(head)) { return 'xml'; }
    if (/^\s*(?:Prefix|Ontology)\s*\(/m.test(head)) { return 'functional'; }
    if (/^\s*(?:Prefix|Ontology):/m.test(head)) { return 'manchester'; }
    return 'turtle';
}

export function uncheckedStyle(text: string): string {
    const head = text.slice(0, HEAD_LENGTH);
    if (/<Ontology\b/.test(head) && !/<rdf:RDF/.test(head)) { return 'OWL/XML'; }
    const format = formatOf(text);
    if (format === 'functional') { return 'functional syntax'; }
    return format === 'manchester' ? 'Manchester syntax' : '';
}

export function resolveIri(base: string, reference: string): string {
    if (!base || /^[A-Za-z][\w+.-]*:/.test(reference)) { return reference; }
    const document = base.replace(/#.*$/, '');
    if (reference === '') { return document; }
    if (reference.startsWith('#')) { return document + reference; }
    try {
        return new URL(reference, document).href;
    } catch {
        return reference;
    }
}

export function lineBreakOf(text: string): string {
    return text.includes('\r\n') ? '\r\n' : '\n';
}

export function escapeForPattern(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
