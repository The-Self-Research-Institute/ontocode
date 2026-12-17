package self.research.ontology.owlEditor.service;

import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.Set;
import org.eclipse.rdf4j.model.IRI;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

final class ImportGraphSwap {

    private static final Logger log = LoggerFactory.getLogger(ImportGraphSwap.class);
    private static final String STAGING_SUFFIX = "/import-staging";

    private final String liveBase;
    private final String stagingBase;
    private final Set<String> stagedGraphs = new LinkedHashSet<>();
    private boolean open;

    ImportGraphSwap(String liveGraphUri) {
        this.liveBase = liveGraphUri;
        this.stagingBase = liveGraphUri + STAGING_SUFFIX;
    }

    String base() {
        return stagingBase;
    }

    IRI track(IRI stagedGraph) {
        stagedGraphs.add(stagedGraph.stringValue());
        return stagedGraph;
    }

    String liveFor(String graph) {
        return graph.startsWith(stagingBase) ? liveBase + graph.substring(stagingBase.length()) : graph;
    }

    void reset(RepositoryConnection conn) {
        open = true;
        conn.prepareUpdate(drop(stagingBase)).execute();
    }

    void checkCount(long actual, int expected) {
        if (actual != expected) {
            throw new IllegalStateException("Import verification failed: expected " + expected
                    + " distinct triples but found " + actual);
        }
    }

    void swap(RepositoryConnection conn, Collection<String> knownLivePartitions) {
        conn.prepareUpdate(swapUpdate(knownLivePartitions)).execute();
        open = false;
    }

    void discard(RepositoryConnection conn) {
        if (!open) {
            return;
        }
        Set<String> all = new LinkedHashSet<>(stagedGraphs);
        all.add(stagingBase);
        try {
            conn.prepareUpdate(String.join(" ; ", all.stream().map(ImportGraphSwap::drop).toList())).execute();
        } catch (Exception e) {
            log.warn("Could not remove import staging graphs {}: {}", all, e.getMessage());
        }
        open = false;
    }

    static String difference(String mainGraphUri, String stagingGraphUri) {
        String deleteQuery = String.format("""
            DELETE { GRAPH <%s> { ?s ?p ?o } }
            WHERE {
              GRAPH <%s> { ?s ?p ?o }
              FILTER NOT EXISTS { GRAPH <%s> { ?s ?p ?o } }
            }
            """, mainGraphUri, mainGraphUri, stagingGraphUri);

        String insertQuery = String.format("""
            INSERT { GRAPH <%s> { ?s ?p ?o } }
            WHERE {
              GRAPH <%s> { ?s ?p ?o }
              FILTER NOT EXISTS { GRAPH <%s> { ?s ?p ?o } }
            }
            """, mainGraphUri, stagingGraphUri, mainGraphUri);

        return deleteQuery + " ; " + insertQuery;
    }

    String swapUpdate(Collection<String> knownLivePartitions) {
        if (stagedGraphs.isEmpty() && knownLivePartitions.isEmpty()) {
            return difference(liveBase, stagingBase) + " ; " + drop(stagingBase);
        }
        Set<String> staged = new LinkedHashSet<>();
        staged.add(stagingBase);
        staged.addAll(stagedGraphs);
        Set<String> replaced = new LinkedHashSet<>();
        StringBuilder update = new StringBuilder();
        for (String stagedGraph : staged) {
            String live = liveFor(stagedGraph);
            replaced.add(live);
            update.append("CLEAR SILENT GRAPH <").append(live).append("> ; ADD SILENT <").append(stagedGraph)
                    .append("> TO <").append(live).append("> ; ").append(drop(stagedGraph)).append(" ; ");
        }
        for (String stale : knownLivePartitions) {
            if (replaced.add(stale)) {
                update.append("CLEAR SILENT GRAPH <").append(stale).append("> ; ");
            }
        }
        return update.substring(0, update.length() - 3);
    }

    private static String drop(String graph) {
        return "DROP SILENT GRAPH <" + graph + ">";
    }
}
