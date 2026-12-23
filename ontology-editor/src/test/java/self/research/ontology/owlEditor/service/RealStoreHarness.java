package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.Model;
import org.eclipse.rdf4j.model.impl.LinkedHashModel;
import org.eclipse.rdf4j.model.impl.SimpleValueFactory;
import org.eclipse.rdf4j.query.BindingSet;
import org.eclipse.rdf4j.query.QueryResults;
import org.eclipse.rdf4j.query.TupleQueryResult;
import org.eclipse.rdf4j.repository.Repository;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.StringReader;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

final class RealStoreHarness implements AutoCloseable {

    static final String G = "urn:test:graph";
    static final String PROJECT = "p";
    private static final String PREFIXES = "PREFIX rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#>\n"
            + "PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>\n"
            + "PREFIX owl: <http://www.w3.org/2002/07/owl#>\n"
            + "PREFIX xsd: <http://www.w3.org/2001/XMLSchema#>\n";

    final Repository repo = new SailRepository(new MemoryStore());
    private final SparqlDatasetService injector = Mockito.mock(SparqlDatasetService.class, Mockito.CALLS_REAL_METHODS);
    private final OntologyMutationService mutator = Mockito.mock(OntologyMutationService.class, Mockito.CALLS_REAL_METHODS);
    private final OntologyQueryService query;

    RealStoreHarness(String ttl) throws Exception {
        repo.init();
        try (RepositoryConnection c = repo.getConnection()) {
            c.add(new StringReader(ttl), "", RDFFormat.TURTLE, SimpleValueFactory.getInstance().createIRI(G));
        }
        SparqlDatasetService reads = Mockito.mock(SparqlDatasetService.class);
        when(reads.execSelect(eq(PROJECT), anyString())).thenAnswer(inv -> select(inv.getArgument(1)));
        when(reads.execSelectInProjectGraph(eq(PROJECT), anyString())).thenAnswer(inv -> select(inv.getArgument(1)));
        when(reads.execSelect(eq(PROJECT), anyString(), Mockito.anyBoolean())).thenAnswer(inv -> select(inv.getArgument(1)));
        query = new OntologyQueryService(reads, Mockito.mock(TopLevelClassCacheService.class));
        ReflectionTestUtils.setField(mutator, "datasetService", reads);
    }

    static OntologyMutationService.MutationOp op(String type, String iri, String property, String value, String target) {
        return new OntologyMutationService.MutationOp(type, iri, null, null, property, value, target, null,
                null, null, null, null, null, null, null);
    }

    static OntologyMutationService.MutationOp withAncestor(String type, String iri, String value, String ancestorIri) {
        return new OntologyMutationService.MutationOp(type, iri, null, null, null, value, null, null,
                null, null, null, null, null, null, ancestorIri);
    }

    static OntologyMutationService.MutationOp restriction(String type, String classIri, Map<String, String> shown, String axiomType) {
        String card = shown.get("cardinality");
        return new OntologyMutationService.MutationOp(type, classIri, null, null, shown.get("propertyIri"), shown.get("definition"),
                shown.get("fillerIri"), null, shown.get("restrictionType"),
                card == null || card.isBlank() ? null : Integer.valueOf(card), axiomType, null, null, null, null);
    }

    String updateFor(OntologyMutationService.MutationOp... ops) {
        return List.of(ops).stream()
                .map(o -> (String) ReflectionTestUtils.invokeMethod(mutator, "toUpdate", PROJECT, o))
                .filter(s -> s != null && !s.isBlank())
                .collect(Collectors.joining("\n;\n"));
    }

    void apply(OntologyMutationService.MutationOp... ops) {
        String body = updateFor(ops).replaceAll("(?m)^\\s*PREFIX\\s+(rdf|rdfs|owl|xsd):.*$", "");
        String injected = ReflectionTestUtils.invokeMethod(injector, "injectGraphContext", PREFIXES + body, G);
        try (RepositoryConnection c = repo.getConnection()) {
            c.prepareUpdate(injected).execute();
        }
    }

    boolean ask(String where) {
        try (RepositoryConnection c = repo.getConnection()) {
            return c.prepareBooleanQuery(PREFIXES + "PREFIX : <http://ex/>\nASK { " + where + " }").evaluate();
        }
    }

    Model dump() {
        try (RepositoryConnection c = repo.getConnection()) {
            Model model = new LinkedHashModel();
            c.getStatements(null, null, null, false).forEach(s -> model.add(s.getSubject(), s.getPredicate(), s.getObject()));
            return model;
        }
    }

    @SuppressWarnings("unchecked")
    List<Map<String, String>> classAxioms(String classIri, String key) {
        Object value = query.classDetails(PROJECT, classIri).get(key);
        return value == null ? List.of() : (List<Map<String, String>>) value;
    }

    private TupleQueryResult select(String q) {
        try (RepositoryConnection c = repo.getConnection(); TupleQueryResult rows = c.prepareTupleQuery(q).evaluate()) {
            List<String> names = rows.getBindingNames();
            List<BindingSet> all = QueryResults.asList(rows);
            return new SimpleTupleQueryResult(names, all);
        }
    }

    @Override
    public void close() {
        repo.shutDown();
    }
}
