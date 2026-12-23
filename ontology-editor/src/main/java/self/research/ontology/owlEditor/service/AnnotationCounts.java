package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.query.TupleQueryResult;

import java.util.Collection;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;

final class AnnotationCounts {

    private static final String RDF = "http://www.w3.org/1999/02/22-rdf-syntax-ns#";
    private static final String RDFS = "http://www.w3.org/2000/01/rdf-schema#";
    private static final String OWL = "http://www.w3.org/2002/07/owl#";
    private static final String XSD = "http://www.w3.org/2001/XMLSchema#";
    private static final String SWRL = "http://www.w3.org/2003/11/swrl#";
    private static final String PREFIXES = "PREFIX owl: <" + OWL + "> ";

    private static final Set<String> STRUCTURE = Stream.of(
            names(RDF, "type", "first", "rest"),
            names(RDFS, "subClassOf", "subPropertyOf", "domain", "range"),
            names(OWL, "equivalentClass", "disjointWith", "equivalentProperty", "inverseOf", "onProperty", "someValuesFrom",
                    "allValuesFrom", "hasValue", "onClass", "onDataRange", "intersectionOf", "unionOf", "complementOf", "oneOf",
                    "members", "distinctMembers", "imports", "versionIRI", "sameAs", "differentFrom", "minCardinality",
                    "maxCardinality", "cardinality", "minQualifiedCardinality", "maxQualifiedCardinality", "qualifiedCardinality",
                    "propertyChainAxiom", "withRestrictions", "onDatatype", "annotatedSource", "annotatedProperty", "annotatedTarget"))
            .flatMap(List::stream).collect(Collectors.toUnmodifiableSet());
    private static final Set<String> FACETS = Set.copyOf(names(XSD, "maxExclusive", "minExclusive", "maxInclusive", "minInclusive",
            "length", "minLength", "maxLength", "pattern"));
    private static final List<String> BUILT_IN = Stream.of(names(RDFS, "label", "comment", "seeAlso", "isDefinedBy"),
                    names(OWL, "deprecated", "versionInfo", "backwardCompatibleWith", "incompatibleWith", "priorVersion"))
            .flatMap(List::stream).toList();
    private static final String NOT_ANNOTATED = names(OWL, "Ontology", "Axiom", "Annotation", "AllDisjointClasses",
            "AllDisjointProperties", "AllDifferent", "NegativePropertyAssertion").stream().map(type -> "<" + type + ">")
            .collect(Collectors.joining(" "));
    private static final String NO_OTHER_PROPERTY = "FILTER NOT EXISTS { ?p a owl:ObjectProperty } "
            + "FILTER NOT EXISTS { ?p a owl:DatatypeProperty } ";

    private final SparqlDatasetService datasetService;

    AnnotationCounts(SparqlDatasetService datasetService) {
        this.datasetService = datasetService;
    }

    private static List<String> names(String namespace, String... names) {
        return Stream.of(names).map(name -> namespace + name).toList();
    }

    int properties(String projectId) {
        Set<String> candidates = properties(projectId, "SELECT DISTINCT ?p WHERE { ?s ?p ?o }");
        candidates.removeIf(p -> p.startsWith(SWRL) || STRUCTURE.contains(p) || FACETS.contains(p));
        Set<String> counted = new HashSet<>(declared(projectId));
        candidates.removeAll(counted);
        if (!candidates.isEmpty()) {
            counted.addAll(properties(projectId, "SELECT ?p WHERE { VALUES ?p { " + EntityTextLookup.values(candidates) + "} "
                    + NO_OTHER_PROPERTY + "FILTER NOT EXISTS { ?p a owl:Class } "
                    + "FILTER EXISTS { ?s ?p ?o . FILTER(!isBlank(?o)) } }"));
        }
        return counted.size();
    }

    int assertions(String projectId) {
        Set<String> wanted = new LinkedHashSet<>(BUILT_IN);
        wanted.addAll(declared(projectId));
        wanted.removeIf(p -> p.startsWith(SWRL) || STRUCTURE.contains(p));
        Set<String> allowed = properties(projectId, "SELECT ?p WHERE { VALUES ?p { " + EntityTextLookup.values(wanted) + "} "
                + NO_OTHER_PROPERTY + "}");
        if (allowed.isEmpty()) {
            return 0;
        }
        long all = number(projectId, "SELECT (COUNT(*) AS ?n) WHERE { VALUES ?p { " + EntityTextLookup.values(allowed)
                + "} ?s ?p ?o . FILTER(!isBlank(?o)) }");
        long elsewhere = number(projectId, "SELECT (COUNT(*) AS ?n) WHERE { { SELECT DISTINCT ?s WHERE { VALUES ?t { " + NOT_ANNOTATED
                + " } ?s a ?t } } ?s ?p ?o . FILTER(?p IN (" + listed(allowed) + ")) FILTER(!isBlank(?o)) }");
        return Math.toIntExact(all - elsewhere);
    }

    private Set<String> declared(String projectId) {
        return properties(projectId, "SELECT DISTINCT ?p WHERE { ?p a owl:AnnotationProperty . FILTER(!isBlank(?p)) }");
    }

    private static String listed(Collection<String> iris) {
        return EntityTextLookup.values(iris).trim().replace("> <", ">, <");
    }

    private Set<String> properties(String projectId, String query) {
        Set<String> found = new LinkedHashSet<>();
        TupleQueryResult rows = datasetService.execSelectInProjectGraph(projectId, PREFIXES + query);
        while (rows.hasNext()) {
            String iri = SparqlRows.resource(rows.next(), "p");
            if (iri != null) {
                found.add(iri);
            }
        }
        return found;
    }

    private long number(String projectId, String query) {
        TupleQueryResult rows = datasetService.execSelectInProjectGraph(projectId, PREFIXES + query);
        return rows.hasNext() ? Long.parseLong(SparqlRows.literal(rows.next(), "n")) : 0;
    }
}
