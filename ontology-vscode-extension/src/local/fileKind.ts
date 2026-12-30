import { SHACL, formatOf, uncheckedStyle } from './text/format';

const ONTOLOGY_TERMS = /\bowl:(Ontology|Class|ObjectProperty|DatatypeProperty|AnnotationProperty|NamedIndividual)\b|\brdfs:Class\b|\brdf:Property\b/;
const FULL_ONTOLOGY_TERMS = /owl#(Ontology|Class|ObjectProperty|DatatypeProperty|AnnotationProperty|NamedIndividual)["'>]|rdf-schema#Class["'>]|22-rdf-syntax-ns#Property["'>]/;

export function describesAnOntology(text: string): boolean {
    return ONTOLOGY_TERMS.test(text) || FULL_ONTOLOGY_TERMS.test(text);
}

export function holdsShaclRules(text: string): boolean {
    return text.includes(SHACL);
}

export function holdsOnlyShaclRules(text: string): boolean {
    const withoutHeader = text.replace(/\bowl:Ontology\b|owl#Ontology["'>]/g, '');
    return holdsShaclRules(text) && !describesAnOntology(withoutHeader);
}

export function holdsOnlyData(text: string): boolean {
    const format = formatOf(text);
    return (format === 'turtle' || format === 'xml') && !uncheckedStyle(text) && !describesAnOntology(text) && !holdsShaclRules(text);
}
