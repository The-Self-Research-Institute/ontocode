package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.query.QueryResults;
import org.eclipse.rdf4j.query.TupleQueryResult;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.StringReader;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class CitationHiddenCountsTest {

    private static final String P = "p";
    private static final String DATA = """
            @prefix owl: <http://www.w3.org/2002/07/owl#> .
            @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
            @prefix bibo: <http://purl.org/ontology/bibo/> .
            @prefix ex: <http://example.org/> .
            bibo:Document a owl:Class .
            ex:Real a owl:Class ; rdfs:label "Real" .
            <urn:citation:AB12> a owl:NamedIndividual , bibo:Document .
            ex:pizza1 a owl:NamedIndividual , ex:Real .
            """;

    private final SailRepository repo = new SailRepository(new MemoryStore());
    private SparqlDatasetService data;

    @BeforeEach
    void setUp() throws Exception {
        repo.init();
        try (RepositoryConnection c = repo.getConnection()) {
            c.add(new StringReader(DATA), "", RDFFormat.TURTLE);
        }
        data = mock(SparqlDatasetService.class);
        when(data.execSelect(Mockito.eq(P), anyString())).thenAnswer(inv -> select(inv.getArgument(1)));
        when(data.execSelectInProjectGraph(Mockito.eq(P), anyString())).thenAnswer(inv -> select(inv.getArgument(1)));
    }

    @AfterEach
    void tearDown() {
        repo.shutDown();
    }

    private TupleQueryResult select(String query) {
        try (RepositoryConnection c = repo.getConnection(); TupleQueryResult rows = c.prepareTupleQuery(query).evaluate()) {
            return new SimpleTupleQueryResult(rows.getBindingNames(), QueryResults.asList(rows));
        }
    }

    @Test
    void theStoredMetricsQueryCountsOneClassAndOneIndividual() throws Exception {
        String query = (String) ReflectionTestUtils.getField(OntologyIndexService.class, "METRICS_QUERY");

        var row = select(query).next();

        assertEquals("1", row.getValue("classCount").stringValue());
        assertEquals("1", row.getValue("individualCount").stringValue());
    }

    @Test
    void theLiveSparqlTypeCountsLeaveOutTheCitationRecordAndClass() {
        OntologyMetrics metrics = new OntologyMetrics(data, mock(ProjectMetadataService.class), null, mock(ManchesterExpressionService.class),
                mock(OntologyCountQueries.class), id -> "http://ex.org/o", (a, b) -> 0L, id -> Optional.empty());

        var counts = metrics.getDynamicMetrics(P);

        assertEquals(1, counts.get("classCount"));
        assertEquals(1, counts.get("individualCount"));
    }
}
