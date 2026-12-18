package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.query.QueryResults;
import org.eclipse.rdf4j.query.TupleQueryResult;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.io.StringReader;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

class AnnotationPropertyUsageCitationTest {

    private static final String P = "p";
    private static final String CREATOR = "http://purl.org/dc/terms/creator";

    private final SailRepository repo = new SailRepository(new MemoryStore());

    @AfterEach
    void tearDown() {
        repo.shutDown();
    }

    private OntologyQueryService service(String turtle) throws Exception {
        repo.init();
        try (RepositoryConnection c = repo.getConnection()) {
            c.add(new StringReader(turtle), "", RDFFormat.TURTLE);
        }
        SparqlDatasetService data = Mockito.mock(SparqlDatasetService.class);
        when(data.execSelect(Mockito.eq(P), anyString())).thenAnswer(inv -> select(inv.getArgument(1)));
        return new OntologyQueryService(data, Mockito.mock(TopLevelClassCacheService.class));
    }

    private TupleQueryResult select(String query) {
        try (RepositoryConnection c = repo.getConnection(); TupleQueryResult rows = c.prepareTupleQuery(query).evaluate()) {
            return new SimpleTupleQueryResult(rows.getBindingNames(), QueryResults.asList(rows));
        }
    }

    @Test
    void theUsageListLeavesOutCitationRecordsButKeepsRealSubjects() throws Exception {
        OntologyQueryService service = service("""
                @prefix owl: <http://www.w3.org/2002/07/owl#> .
                @prefix dcterms: <http://purl.org/dc/terms/> .
                @prefix ex: <http://example.org/> .
                dcterms:creator a owl:AnnotationProperty .
                <urn:citation:AB12> dcterms:creator "A. Person" .
                ex:Report dcterms:creator "B. Author" .
                """);

        List<Map<String, String>> usages = service.annotationPropertyUsage(P, CREATOR);

        List<String> subjects = usages.stream().filter(u -> "annotation".equals(u.get("type")))
                .map(u -> u.get("subject")).toList();
        assertEquals(List.of("http://example.org/Report"), subjects);
        assertTrue(usages.stream().anyMatch(u -> "declaration".equals(u.get("type"))));
    }
}
