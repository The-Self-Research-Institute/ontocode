import { SHACL, escapeForPattern, formatOf, uncheckedStyle } from './text/format';

const ONTOLOGY_TERMS = /\bowl:(Ontology|Class|ObjectProperty|DatatypeProperty|AnnotationProperty|NamedIndividual)\b|\brdfs:Class\b|\brdf:Property\b/;
const FULL_ONTOLOGY_TERMS = /owl#(Ontology|Class|ObjectProperty|DatatypeProperty|AnnotationProperty|NamedIndividual)["'>]|rdf-schema#Class["'>]|22-rdf-syntax-ns#Property["'>]/;

const SHACL_SHORT_FORMS = new RegExp(
    '(?:@?prefix\\s+([\\w.-]*):\\s*<|xmlns:([\\w.-]+)\\s*=\\s*["\']|<!ENTITY\\s+([\\w.-]+)\\s+["\'])' + escapeForPattern(SHACL) + '["\'>]', 'gi');

export function describesAnOntology(text: string): boolean {
    return ONTOLOGY_TERMS.test(text) || FULL_ONTOLOGY_TERMS.test(text);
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
    const withoutHeader = text.replace(/\bowl:Ontology\b|owl#Ontology["'>]/g, '');
    return holdsShaclRules(text) && !describesAnOntology(withoutHeader);
}

export function holdsOnlyData(text: string): boolean {
    const format = formatOf(text);
    return (format === 'turtle' || format === 'xml') && !uncheckedStyle(text) && !describesAnOntology(text) && !holdsShaclRules(text);
}
