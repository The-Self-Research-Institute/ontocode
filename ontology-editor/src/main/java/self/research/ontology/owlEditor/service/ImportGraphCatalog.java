package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.query.BindingSet;
import org.eclipse.rdf4j.query.TupleQueryResult;
import org.eclipse.rdf4j.repository.Repository;
import org.eclipse.rdf4j.repository.RepositoryConnection;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;

final class ImportGraphCatalog {

    private static final String OWL_IMPORTS = "http://www.w3.org/2002/07/owl#imports";
    private static final String SEGMENT = "/imports/";

    private final Map<String, List<String>> byEditableGraph = new ConcurrentHashMap<>();
    private final Map<String, AtomicLong> generations = new ConcurrentHashMap<>();

    static String graphUri(String projectId, String importIri) {
        return SparqlGraphUris.mainProjectGraph(projectId) + SEGMENT
                + URLEncoder.encode(importIri, StandardCharsets.UTF_8).replace("+", "%20");
    }

    List<String> graphsFor(Repository repository, String projectId, String editableGraph) {
        String key = projectId + " " + editableGraph;
        List<String> cached = byEditableGraph.get(key);
        if (cached != null) {
            return cached;
        }
        long generation = generation(projectId).get();
        List<String> loaded = load(repository, projectId, editableGraph);
        if (loaded == null) {
            return List.of();
        }
        if (generation(projectId).get() == generation) {
            byEditableGraph.put(key, loaded);
        }
        return loaded;
    }

    void invalidate(String projectId) {
        generation(projectId).incrementAndGet();
        String prefix = projectId + " ";
        byEditableGraph.keySet().removeIf(key -> key.startsWith(prefix));
    }

    private AtomicLong generation(String projectId) {
        return generations.computeIfAbsent(projectId, ignored -> new AtomicLong());
    }

    private static List<String> load(Repository repository, String projectId, String editableGraph) {
        String query = "SELECT DISTINCT ?i WHERE { GRAPH <" + editableGraph + "> { ?o <" + OWL_IMPORTS
                + "> ?i } FILTER(isIRI(?i)) }";
        try (RepositoryConnection conn = repository.getConnection();
             TupleQueryResult result = conn.prepareTupleQuery(query).evaluate()) {
            List<String> graphs = new ArrayList<>();
            while (result.hasNext()) {
                BindingSet row = result.next();
                if (row.hasBinding("i")) {
                    graphs.add(graphUri(projectId, row.getValue("i").stringValue()));
                }
            }
            return List.copyOf(graphs);
        } catch (RuntimeException e) {
            return null;
        }
    }
}
