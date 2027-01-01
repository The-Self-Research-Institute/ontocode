import { SHACL, escapeForPattern, formatOf, uncheckedStyle } from './text/format';

const ONTOLOGY_TERMS = /\bowl:(Ontology|Class|ObjectProperty|DatatypeProperty|AnnotationProperty|NamedIndividual)\b|\brdfs:Class\b|\brdf:Property\b/;
const FULL_ONTOLOGY_TERMS = /owl#(Ontology|Class|ObjectProperty|DatatypeProperty|AnnotationProperty|NamedIndividual)["'>]|rdf-schema#Class["'>]|22-rdf-syntax-ns#Property["'>]/;

const SHACL_SHORT_FORMS = declarationsOf(SHACL);
const USUAL_NAMES = [
    ['owl', 'http://www.w3.org/2002/07/owl#'],
    ['rdfs', 'http://www.w3.org/2000/01/rdf-schema#'],
    ['rdf', 'http://www.w3.org/1999/02/22-rdf-syntax-ns#']
].map(([usual, namespace]) => ({ usual: usual + ':', declarations: declarationsOf(namespace) }));

function declarationsOf(namespace: string): RegExp {
    return new RegExp(
        '(?:@?prefix\\s+([\\w.-]*):\\s*<|xmlns:([\\w.-]+)\\s*=\\s*["\']|<!ENTITY\\s+([\\w.-]+)\\s+["\'])' + escapeForPattern(namespace) + '["\'>]', 'gi');
}

function withUsualNames(text: string): string {
    return USUAL_NAMES.reduce((written, { usual, declarations }) => {
        const others = new Set([...text.matchAll(declarations)]
            .map(([, turtle, xml, entity]) => (entity ? '&' + entity + ';' : (turtle ?? xml ?? '') + ':'))
            .filter(form => form !== usual));
        return [...others].reduce((renamed, form) => renamed.replace(
            new RegExp('(?<=^|[\\s;,\\[(</])' + escapeForPattern(form) + '(?=[A-Z])', 'g'), () => usual), written);
    }, text);
}

export function describesAnOntology(text: string): boolean {
    const written = withUsualNames(text);
    return ONTOLOGY_TERMS.test(written) || FULL_ONTOLOGY_TERMS.test(written);
}

export function holdsShaclRules(text: string): boolean {
    if (!text.includes(SHACL)) { return false; }
    const shortForms = new Set<string>();
    const withoutShortForms = text.replace(SHACL_SHORT_FORMS, (_, turtle?: string, xml?: string, entity?: string) => {
        shortForms.add(entity ? '&' + entity + ';' : (turtle ?? xml ?? '') + ':');
        return '';
    });
    return withoutShortForms.includes(SHACL)
        || [...shortForms].some(form => new RegExp('(?<![\\w.:-])' + escapeForPattern(form) + '[A-Za-z]').test(withoutShortForms));
}

export function holdsOnlyShaclRules(text: string): boolean {
    const withoutHeader = withUsualNames(text).replace(/\bowl:Ontology\b|owl#Ontology["'>]/g, '');
    return holdsShaclRules(text) && !describesAnOntology(withoutHeader);
}

export function holdsOnlyData(text: string): boolean {
    const format = formatOf(text);
    return (format === 'turtle' || format === 'xml') && !uncheckedStyle(text) && !describesAnOntology(text) && !holdsShaclRules(text);
}
