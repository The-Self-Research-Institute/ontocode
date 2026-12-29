package self.research.ontology.owlEditor.service.delta;

import lombok.extern.slf4j.Slf4j;
import org.eclipse.rdf4j.model.Literal;
import org.eclipse.rdf4j.model.Model;
import org.eclipse.rdf4j.model.impl.LinkedHashModel;
import org.eclipse.rdf4j.query.TupleQueryResult;
import org.eclipse.rdf4j.repository.Repository;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import self.research.ontology.owlEditor.service.Limit;

import java.util.Collection;
import java.util.Optional;

@Slf4j
public final class DeletionCapture {

    private final Repository repository;
    private final String graphUri;
    private final Model before;
    private final long sizeBefore;

    private DeletionCapture(Repository repository, String graphUri, Model before, long sizeBefore) {
        this.repository = repository;
        this.graphUri = graphUri;
        this.before = before;
        this.sizeBefore = sizeBefore;
    }

    public static Optional<DeletionCapture> begin(Repository repository, String graphUri, Collection<String> classes) {
        if (!DeltaCapture.isUsableIri(graphUri) || classes.isEmpty()
                || !classes.stream().allMatch(DeltaCapture::isUsableIri)) {
            return Optional.empty();
        }
        Model around = DeltaCapture.construct(repository, DeletionQuery.around(graphUri, classes));
        if (around.isEmpty() || around.size() > Limit.WHOLE_GRAPH_MAX_TRIPLES.value()
                || !CanonicalGraph.isComplete(around) || !DeltaSparql.isRenderable(around)) {
            log.warn("[UNDO] This delete cannot be recorded: {} statements around the class, complete={}",
                    around.size(), CanonicalGraph.isComplete(around));
            return Optional.empty();
        }
        return Optional.of(new DeletionCapture(repository, graphUri, around, size(repository, graphUri)));
    }

    public DeltaCapture.Finish finish(String executedUpdate) {
        DeltaCapture.Finish unknown = new DeltaCapture.Finish(Optional.empty(), false);
        if (executedUpdate == null) {
            return unknown;
        }
        ExactDelta delta = ExactDelta.between(CanonicalGraph.canonicalise(before),
                CanonicalGraph.canonicalise(replay(executedUpdate)));
        long removed = sizeBefore - size(repository, graphUri);
        if (delta.isEmpty() || delta.isTooLarge() || removed != delta.deleted().size() - delta.inserted().size()) {
            log.warn("[UNDO] This delete is not recorded: the copy removed {} and added {}, the graph lost {}",
                    delta.deleted().size(), delta.inserted().size(), removed);
            return unknown;
        }
        return new DeltaCapture.Finish(Optional.of(delta), false);
    }

    private Model replay(String update) {
        Repository copy = new SailRepository(new MemoryStore());
        try (RepositoryConnection connection = copy.getConnection()) {
            connection.add(before);
            connection.prepareUpdate(update).execute();
            Model after = new LinkedHashModel();
            connection.getStatements(null, null, null, false)
                    .forEach(st -> after.add(st.getSubject(), st.getPredicate(), st.getObject()));
            return after;
        } finally {
            copy.shutDown();
        }
    }

    private static long size(Repository repository, String graphUri) {
        try (RepositoryConnection connection = repository.getConnection();
             TupleQueryResult rows = connection.prepareTupleQuery(
                     "SELECT (COUNT(*) AS ?n) FROM <" + graphUri + "> WHERE { ?s ?p ?o }").evaluate()) {
            return ((Literal) rows.next().getValue("n")).longValue();
        }
    }
}
