package self.research.ontology.owlEditor.service;

import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLAxiom;
import org.semanticweb.owlapi.model.OWLDataFactory;
import org.semanticweb.owlapi.model.OWLOntology;

import java.util.Optional;
import java.util.Set;

final class EntityDeclarations {

    private static final String OWL = "http://www.w3.org/2002/07/owl#";
    private static final String RDFS = "http://www.w3.org/2000/01/rdf-schema#";
    private static final String RDF = "http://www.w3.org/1999/02/22-rdf-syntax-ns#";
    private static final String XSD = "http://www.w3.org/2001/XMLSchema#";

    private static final Set<String> BUILT_IN_ANNOTATION_PROPERTIES = Set.of(
            RDFS + "label", RDFS + "comment", RDFS + "seeAlso", RDFS + "isDefinedBy",
            OWL + "deprecated", OWL + "versionInfo", OWL + "priorVersion",
            OWL + "backwardCompatibleWith", OWL + "incompatibleWith");

    private EntityDeclarations() {
    }

    static boolean annotationPropertyNeedsDeclaration(String iri) {
        return iri != null && !iri.isBlank() && !BUILT_IN_ANNOTATION_PROPERTIES.contains(iri)
                && !iri.startsWith(RDF) && !iri.startsWith(OWL) && !iri.startsWith(RDFS);
    }

    static boolean classNeedsDeclaration(String iri) {
        return iri != null && !iri.isBlank() && !iri.startsWith(RDF) && !iri.startsWith(OWL)
                && !iri.startsWith(RDFS) && !iri.startsWith(XSD);
    }

    static String declareAnnotationProperty(String iri) {
        return declareIfMissing(iri, "AnnotationProperty", "<" + OWL + "AnnotationProperty>, <" + OWL + "DatatypeProperty>, <" + OWL + "ObjectProperty>");
    }

    static String declareClass(String iri) {
        return declareIfMissing(iri, "Class", "<" + OWL + "Class>, <" + RDFS + "Datatype>");
    }

    static String followingAnnotationDeclaration(String propertyIri) {
        return annotationPropertyNeedsDeclaration(propertyIri) ? ";\n" + declareAnnotationProperty(propertyIri) : "";
    }

    static Optional<OWLAxiom> cacheDeclaration(OWLOntology ontology, OWLDataFactory df, String propertyIri) {
        if (!annotationPropertyNeedsDeclaration(propertyIri)) {
            return Optional.empty();
        }
        IRI iri = IRI.create(propertyIri);
        if (ontology.containsDataPropertyInSignature(iri) || ontology.containsObjectPropertyInSignature(iri)) {
            return Optional.empty();
        }
        return Optional.of(df.getOWLDeclarationAxiom(df.getOWLAnnotationProperty(iri)));
    }

    private static String declareIfMissing(String iri, String kind, String existingKinds) {
        return "INSERT { <" + iri + "> a <" + OWL + kind + "> } WHERE { FILTER NOT EXISTS { <" + iri + "> a ?kind . FILTER(?kind IN ("
                + existingKinds + ")) } }";
    }
}
