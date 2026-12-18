package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.query.BindingSet;
import org.eclipse.rdf4j.query.TupleQueryResult;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;

final class CitationRemoval {

    private static final Logger log = LoggerFactory.getLogger(CitationRemoval.class);
    private static final Pattern SAFE_IRI = Pattern.compile("[^<>\"{}|^`\\\\\\s]+");
    private static final String RDF_TYPE = "http://www.w3.org/1999/02/22-rdf-syntax-ns#type";

    record Declared(List<String> classes, List<String> properties) {
        static final Declared NONE = new Declared(List.of(), List.of());

        List<String> all() {
            List<String> iris = new ArrayList<>(classes);
            iris.addAll(properties);
            return iris;
        }
    }

    private CitationRemoval() {
    }

    static String update(String citationIri, Declared declared) {
        requireSafe(citationIri);
        StringBuilder sparql = new StringBuilder("""
                PREFIX rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#>
                PREFIX owl: <http://www.w3.org/2002/07/owl#>

                """);
        for (String type : declared.classes()) {
            requireSafe(type);
            sparql.append("DELETE { <").append(type).append("> a owl:Class } WHERE {\n")
                    .append("  <").append(type).append("> a owl:Class .\n")
                    .append("  FILTER NOT EXISTS { ?s ?p <").append(type).append("> . FILTER(?s != <").append(citationIri).append(">) }\n")
                    .append("  FILTER NOT EXISTS { <").append(type).append("> ?p ?o . FILTER(!(?p = rdf:type && ?o = owl:Class)) }\n")
                    .append("};\n");
        }
        for (String property : declared.properties()) {
            requireSafe(property);
            sparql.append("DELETE { <").append(property).append("> a owl:AnnotationProperty } WHERE {\n")
                    .append("  <").append(property).append("> a owl:AnnotationProperty .\n")
                    .append("  FILTER NOT EXISTS { ?s <").append(property).append("> ?o . FILTER(?s != <").append(citationIri).append(">) }\n")
                    .append("  FILTER NOT EXISTS { ?s ?p <").append(property).append("> . FILTER(?s != <").append(citationIri).append(">) }\n")
                    .append("  FILTER NOT EXISTS { <").append(property).append("> ?p ?o . FILTER(!(?p = rdf:type && ?o = owl:AnnotationProperty)) }\n")
                    .append("};\n");
        }
        return sparql.append("DELETE { <").append(citationIri).append("> ?p ?o . ?s ?p2 <").append(citationIri).append("> }\n")
                .append("WHERE { { <").append(citationIri).append("> ?p ?o } UNION { ?s ?p2 <").append(citationIri).append("> } }")
                .toString();
    }

    static Optional<Declared> declared(SparqlDatasetService datasets, String projectId, String citationIri, boolean draft,
                                       String userId) {
        try {
            requireSafe(citationIri);
            SparqlDatasetService.ProjectGraphTarget target = datasets.graphTarget(projectId);
            String graph = draft ? datasets.getDraftGraphUri(projectId, userId) : target.graphUri();
            String query = "SELECT DISTINCT ?p ?o WHERE { GRAPH <" + graph + "> { <" + citationIri + "> ?p ?o } }";
            Set<String> classes = new LinkedHashSet<>();
            Set<String> properties = new LinkedHashSet<>();
            try (RepositoryConnection connection = target.repository().getConnection();
                 TupleQueryResult rows = connection.prepareTupleQuery(query).evaluate()) {
                while (rows.hasNext()) {
                    BindingSet row = rows.next();
                    String predicate = row.getValue("p").stringValue();
                    String object = row.getValue("o").stringValue();
                    if (RDF_TYPE.equals(predicate)) {
                        if (row.getValue("o").isIRI() && EntityDeclarations.classNeedsDeclaration(object) && SAFE_IRI.matcher(object).matches()) {
                            classes.add(object);
                        }
                    } else if (EntityDeclarations.annotationPropertyNeedsDeclaration(predicate) && SAFE_IRI.matcher(predicate).matches()) {
                        properties.add(predicate);
                    }
                }
            }
            return Optional.of(new Declared(new ArrayList<>(classes), new ArrayList<>(properties)));
        } catch (RuntimeException e) {
            log.warn("[CitationService] Could not read what {} uses; its declarations will be kept: {}", citationIri, e.getMessage());
            return Optional.empty();
        }
    }

    private static void requireSafe(String iri) {
        if (iri == null || !SAFE_IRI.matcher(iri).matches()) {
            throw new IllegalArgumentException("Invalid citation identifier");
        }
    }
}
