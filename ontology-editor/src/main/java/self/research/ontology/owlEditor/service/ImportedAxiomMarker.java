package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.query.BindingSet;
import org.eclipse.rdf4j.query.TupleQueryResult;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

@Component
public class ImportedAxiomMarker {

    private static final Logger log = LoggerFactory.getLogger(ImportedAxiomMarker.class);
    private static final String RDFS = "http://www.w3.org/2000/01/rdf-schema#";
    private static final String OWL = "http://www.w3.org/2002/07/owl#";
    private static final Map<String, String> PREDICATE_BY_TYPE = Map.of(
            "SubClassOf", RDFS + "subClassOf",
            "EquivalentTo", OWL + "equivalentClass",
            "DisjointWith", OWL + "disjointWith");
    private static final List<String> AXIOM_LISTS = List.of(
            "subClassOfAxioms", "equivalentClassesAxioms", "disjointClassesAxioms",
            "disjointUnionAxioms", "hasKeyAxioms");

    private final SparqlDatasetService datasetService;

    public ImportedAxiomMarker(SparqlDatasetService datasetService) {
        this.datasetService = datasetService;
    }

    public void mark(String projectId, String classIri, Map<String, Object> details) {
        if (details == null || details.isEmpty() || classIri == null || classIri.contains(">")) {
            return;
        }
        try {
            List<String> imports = datasetService.importReadGraphUris(projectId);
            if (imports.isEmpty()) {
                return;
            }
            String editable = datasetService.editableReadGraphUri(projectId);
            try (RepositoryConnection conn = datasetService.graphTarget(projectId).repository().getConnection()) {
                Set<String> importedKeys = importedKeys(conn, classIri, editable, imports);
                boolean importedOnly = !ask(conn, "GRAPH <" + editable + "> { <" + classIri + "> ?p ?o }")
                        && ask(conn, "VALUES ?g { " + values(imports) + " } GRAPH ?g { <" + classIri + "> ?p ?o }");
                if (importedKeys.isEmpty() && !importedOnly) {
                    return;
                }
                if (importedOnly) {
                    details.put("importedOnly", true);
                }
                for (String list : AXIOM_LISTS) {
                    markList(details.get(list), importedKeys, importedOnly);
                }
            }
        } catch (RuntimeException e) {
            log.warn("[Imports] Could not mark imported axioms for {} in project {}: {}", classIri, projectId, e.getMessage());
        }
    }

    @SuppressWarnings("unchecked")
    private static void markList(Object list, Set<String> importedKeys, boolean all) {
        if (!(list instanceof List<?> items)) {
            return;
        }
        for (Object item : items) {
            if (item instanceof Map<?, ?> raw) {
                Map<String, Object> axiom = (Map<String, Object>) raw;
                if (all || importedKeys.contains(key(axiom))) {
                    axiom.put("readOnly", "true");
                    axiom.put("importedFrom", "import");
                }
            }
        }
    }

    private static String key(Map<String, Object> axiom) {
        String predicate = PREDICATE_BY_TYPE.get(String.valueOf(axiom.get("type")));
        if (predicate == null) {
            return "";
        }
        if ("true".equals(String.valueOf(axiom.get("isRestriction")))) {
            return "r|" + predicate + "|" + axiom.get("propertyIri") + "|" + nullToEmpty(axiom.get("fillerIri"));
        }
        return "n|" + predicate + "|" + axiom.get("id");
    }

    private static String nullToEmpty(Object value) {
        return value == null ? "" : String.valueOf(value);
    }

    private static boolean ask(RepositoryConnection conn, String pattern) {
        return conn.prepareBooleanQuery("ASK { " + pattern + " }").evaluate();
    }

    private static String values(List<String> graphs) {
        return graphs.stream().map(g -> "<" + g + ">").collect(Collectors.joining(" "));
    }

    private static Set<String> importedKeys(RepositoryConnection conn, String classIri, String editable, List<String> imports) {
        String values = values(imports);
        String query = """
                SELECT ?kind ?p ?o ?prop ?filler WHERE {
                  VALUES ?g { %2$s }
                  {
                    GRAPH ?g { <%1$s> ?p ?o }
                    FILTER(isIRI(?o))
                    FILTER NOT EXISTS { GRAPH <%3$s> { <%1$s> ?p ?o } }
                    BIND("n" AS ?kind)
                  } UNION {
                    GRAPH ?g { ?o ?p <%1$s> }
                    FILTER(isIRI(?o) && ?p IN (<%4$sequivalentClass>, <%4$sdisjointWith>))
                    FILTER NOT EXISTS { GRAPH <%3$s> { ?o ?p <%1$s> } }
                    BIND("n" AS ?kind)
                  } UNION {
                    GRAPH ?g {
                      <%1$s> ?p ?r .
                      ?r <%4$sonProperty> ?prop .
                      OPTIONAL { ?r <%4$ssomeValuesFrom>|<%4$sallValuesFrom>|<%4$shasValue>|<%4$sonClass>|<%4$sonDataRange> ?filler }
                    }
                    FILTER(isBlank(?r))
                    BIND("r" AS ?kind)
                  }
                }
                """.formatted(classIri, values, editable, OWL);
        Set<String> keys = new HashSet<>();
        try (TupleQueryResult rows = conn.prepareTupleQuery(query).evaluate()) {
            while (rows.hasNext()) {
                BindingSet row = rows.next();
                String kind = row.getValue("kind").stringValue();
                String predicate = row.getValue("p").stringValue();
                if ("r".equals(kind)) {
                    String filler = row.hasBinding("filler") && !row.getValue("filler").isBNode()
                            ? row.getValue("filler").stringValue() : "";
                    keys.add("r|" + predicate + "|" + row.getValue("prop").stringValue() + "|" + filler);
                } else if (row.hasBinding("o")) {
                    keys.add("n|" + predicate + "|" + row.getValue("o").stringValue());
                }
            }
        }
        return keys;
    }
}
