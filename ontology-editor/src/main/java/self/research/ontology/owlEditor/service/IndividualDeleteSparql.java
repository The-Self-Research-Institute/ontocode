package self.research.ontology.owlEditor.service;

final class IndividualDeleteSparql {

    private IndividualDeleteSparql() {
    }

    static String build(String iri, boolean alsoAClass, String hasValueCleanup) {
        String keepClass = alsoAClass
                ? " FILTER(?p IN (owl:sameAs, owl:differentFrom) || ?p = rdf:type && ?o != owl:Class"
                + " || EXISTS { ?p a ?kind . FILTER(?kind IN (owl:ObjectProperty, owl:DatatypeProperty)) })"
                : "";
        String keepIncoming = alsoAClass
                ? " FILTER(?p IN (owl:sameAs, owl:differentFrom) || EXISTS { ?p a owl:ObjectProperty })"
                : "";
        return ListAxiomCleanupSparql.deleteReferencing(iri) + ";\n"
                + (alsoAClass ? "" : hasValueCleanup + ";\n")
                + "DELETE { ?n ?x ?y } WHERE { ?n a owl:NegativePropertyAssertion ; owl:sourceIndividual|owl:targetIndividual <"
                + iri + "> ; ?x ?y };\n"
                + "DELETE { <" + iri + "> ?p ?o } WHERE { <" + iri + "> ?p ?o ." + keepClass + " };\n"
                + "DELETE { ?s ?p <" + iri + "> } WHERE { ?s ?p <" + iri + "> ." + keepIncoming + " }";
    }

    static String deleteNegativeObject(String source, String property, String target) {
        return "DELETE { ?n ?x ?y } WHERE { ?n a owl:NegativePropertyAssertion ; owl:sourceIndividual <" + source
                + "> ; owl:assertionProperty <" + property + "> ; owl:targetIndividual <" + target + "> ; ?x ?y }";
    }

    static String deleteNegativeData(String source, String property, String quotedValue) {
        return "DELETE { ?n ?x ?y } WHERE { ?n a owl:NegativePropertyAssertion ; owl:sourceIndividual <" + source
                + "> ; owl:assertionProperty <" + property + "> ; owl:targetValue ?value . FILTER(STR(?value) = "
                + quotedValue + ") ?n ?x ?y }";
    }
}
