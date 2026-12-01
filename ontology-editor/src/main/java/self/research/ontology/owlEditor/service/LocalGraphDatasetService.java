package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.Model;
import org.eclipse.rdf4j.query.BindingSet;
import org.eclipse.rdf4j.query.QueryResults;
import org.eclipse.rdf4j.query.TupleQueryResult;
import org.eclipse.rdf4j.repository.Repository;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.sail.memory.MemoryStore;

import java.util.List;

final class LocalGraphDatasetService extends SparqlDatasetService implements AutoCloseable {

    private final Repository local;
    private final long size;

    LocalGraphDatasetService(Model model) {
        local = new SailRepository(new MemoryStore());
        local.init();
        try (RepositoryConnection connection = local.getConnection()) {
            connection.add(model);
        }
        size = model.size();
    }

    @Override
    public TupleQueryResult execSelect(String projectId, String sparqlQuery) {
        return select(sparqlQuery);
    }

    @Override
    public TupleQueryResult execSelect(String projectId, String sparqlQuery, boolean includeInferred) {
        return select(sparqlQuery);
    }

    @Override
    public TupleQueryResult execSelect(String projectId, String sparqlQuery, boolean includeInferred, int timeoutSeconds) {
        return select(sparqlQuery);
    }

    @Override
    public boolean execAsk(String projectId, String sparqlQuery) {
        try (RepositoryConnection connection = local.getConnection()) {
            return connection.prepareBooleanQuery(sparqlQuery).evaluate();
        }
    }

    @Override
    public boolean isKnownLargeProject(String projectId) {
        return false;
    }

    @Override
    public boolean isLargeOrUnknownGraph(String projectId, long threshold) {
        return false;
    }

    @Override
    public boolean hasActiveDraftOverlay(String projectId, String userId) {
        return false;
    }

    @Override
    public long getGraphTripleCount(String projectId) {
        return size;
    }

    private TupleQueryResult select(String sparqlQuery) {
        try (RepositoryConnection connection = local.getConnection();
             TupleQueryResult rows = connection.prepareTupleQuery(sparqlQuery).evaluate()) {
            List<String> names = rows.getBindingNames();
            List<BindingSet> all = QueryResults.asList(rows);
            return new SimpleTupleQueryResult(names, all);
        }
    }

    @Override
    public void close() {
        local.shutDown();
    }
}
