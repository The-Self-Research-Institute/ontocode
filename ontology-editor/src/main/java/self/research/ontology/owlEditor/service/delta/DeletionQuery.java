package self.research.ontology.owlEditor.service.delta;

import java.util.Collection;
import java.util.List;
import java.util.stream.Collectors;

final class DeletionQuery {

    private static final String OWL = "http://www.w3.org/2002/07/owl#";
    private static final String RDF = "http://www.w3.org/1999/02/22-rdf-syntax-ns#";
    private static final String SWRL = "http://www.w3.org/2003/11/swrl#";

    private static final List<String> EXPRESSION_LINKS = List.of(RDF + "first", RDF + "rest",
            OWL + "intersectionOf", OWL + "unionOf", OWL + "oneOf", OWL + "complementOf", OWL + "someValuesFrom",
            OWL + "allValuesFrom", OWL + "hasValue", OWL + "onClass", OWL + "onProperty", OWL + "members",
            OWL + "distinctMembers", OWL + "annotatedSource", OWL + "annotatedTarget", SWRL + "body", SWRL + "head",
            SWRL + "classPredicate");

    private DeletionQuery() {
    }

    static String around(String graphUri, Collection<String> classes) {
        String values = "VALUES ?x { " + classes.stream().map(iri -> "<" + iri + ">")
                .collect(Collectors.joining(" ")) + " } ";
        String down = EXPRESSION_LINKS.stream().map(iri -> "<" + iri + ">").collect(Collectors.joining("|", "(", ")*"));
        String up = EXPRESSION_LINKS.stream().map(iri -> "^<" + iri + ">").collect(Collectors.joining("|", "(", ")*"));
        String top = values + "{ { ?n ?q ?x } UNION { ?x ?q ?n } } FILTER(isBlank(?n)) ?n " + up
                + " ?top . FILTER(isBlank(?top)) ";
        return "CONSTRUCT { ?s ?p ?o } FROM <" + graphUri + "> WHERE { "
                + "{ " + values + "?x ?p ?o . BIND(?x AS ?s) } "
                + "UNION { " + values + "?s ?p ?x . BIND(?x AS ?o) } "
                + "UNION { " + top + "?top " + down + " ?s . FILTER(isBlank(?s)) ?s ?p ?o } "
                + "UNION { " + top + "?s ?p ?top . FILTER(isIRI(?s)) BIND(?top AS ?o) } }";
    }
}
