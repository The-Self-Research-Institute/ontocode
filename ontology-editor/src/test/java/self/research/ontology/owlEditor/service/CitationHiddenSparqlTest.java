package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.query.BindingSet;
import org.eclipse.rdf4j.query.QueryResults;
import org.eclipse.rdf4j.query.TupleQueryResult;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import self.research.ontology.owlEditor.dto.IndividualDto;
import self.research.ontology.owlEditor.dto.OntologyDto;

import java.io.StringReader;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

class CitationHiddenSparqlTest {

    private static final String P = "p";
    private static final String HEADER = """
            @prefix owl: <http://www.w3.org/2002/07/owl#> .
            @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
            @prefix bibo: <http://purl.org/ontology/bibo/> .
            @prefix ex: <http://example.org/> .
            """;
    private static final String REAL = """
            ex:Real a owl:Class ; rdfs:label "Real" .
            ex:pizza1 a owl:NamedIndividual , ex:Real ; rdfs:label "Pizza one" .
            """;
    private static final String CITATION = """
            bibo:Document a owl:Class .
            <urn:citation:AB12> a owl:NamedIndividual , bibo:Document .
            """;

    private final SailRepository repo = new SailRepository(new MemoryStore());

    @AfterEach
    void tearDown() {
        repo.shutDown();
    }

    private OntologyQueryService service(String turtle) throws Exception {
        repo.init();
        try (RepositoryConnection c = repo.getConnection()) {
            c.add(new StringReader(HEADER + turtle), "", RDFFormat.TURTLE);
        }
        SparqlDatasetService data = Mockito.mock(SparqlDatasetService.class);
        when(data.execSelect(Mockito.eq(P), anyString())).thenAnswer(inv -> select(inv.getArgument(1)));
        when(data.execSelectInProjectGraph(Mockito.eq(P), anyString())).thenAnswer(inv -> select(inv.getArgument(1)));
        when(data.execSelect(Mockito.eq(P), anyString(), Mockito.anyBoolean())).thenAnswer(inv -> select(inv.getArgument(1)));
        when(data.execAsk(Mockito.eq(P), anyString())).thenAnswer(inv -> ask(inv.getArgument(1)));
        return new OntologyQueryService(data, Mockito.mock(TopLevelClassCacheService.class));
    }

    private TupleQueryResult select(String query) {
        try (RepositoryConnection c = repo.getConnection(); TupleQueryResult rows = c.prepareTupleQuery(query).evaluate()) {
            return new SimpleTupleQueryResult(rows.getBindingNames(), QueryResults.asList(rows));
        }
    }

    private boolean ask(String query) {
        try (RepositoryConnection c = repo.getConnection()) {
            return c.prepareBooleanQuery(query).evaluate();
        }
    }

    @Test
    void individualsAndTheirTotalLeaveOutTheCitationRecord() throws Exception {
        OntologyQueryService service = service(REAL + CITATION);

        List<IndividualDto> listed = service.individuals(P, 100, 0);

        assertEquals(List.of("http://example.org/pizza1"), listed.stream().map(IndividualDto::getIri).toList());
        assertEquals(1L, service.individualCount(P));
    }

    @Test
    void theClassTreeRootsTheAllClassesListAndTheSchemaLeaveOutTheCitationClass() throws Exception {
        OntologyQueryService service = service(REAL + CITATION);

        assertEquals(List.of("http://example.org/Real"),
                service.topLevelClasses(P, 100).stream().map(OntologyDto.TreeNode::getId).toList());
        assertEquals(List.of("http://example.org/Real"),
                service.allClasses(P, 100).classes().stream().map(OntologyDto.TreeNode::getId).toList());
        assertEquals(List.of("http://example.org/Real"), service.getOntologySchema(P).get("classes"));
    }

    @Test
    void aProjectWithOnlyCitationsIsEmptyAndNotWaitingForAClass() throws Exception {
        OntologyQueryService service = service(CITATION);

        assertEquals(0, service.topLevelClassCount(P));
        assertTrue(service.topLevelClasses(P, 100).isEmpty());
        assertEquals(0L, service.individualCount(P));
        assertTrue(service.individuals(P, 100, 0).isEmpty());
    }

    @Test
    void aProjectWithARealClassIsReadyBecauseOfTheRealClass() throws Exception {
        assertEquals(1, service(REAL + CITATION).topLevelClassCount(P));
    }

    @Test
    void instanceCountsAndInstanceListsLeaveOutTheCitationRecord() throws Exception {
        OntologyQueryService service = service(REAL + CITATION);

        Map<String, Map<String, Integer>> counts = service.getClassInstanceCounts(P);

        assertEquals(Map.of("http://example.org/Real", Map.of("direct", 1, "inferred", 0, "total", 1)), counts);
        assertTrue(service.getClassInstances(P, "http://purl.org/ontology/bibo/Document").isEmpty());
        assertEquals(1, service.getClassInstances(P, "http://example.org/Real").size());
    }

    @Test
    void aLabelledCitationClassStaysVisible() throws Exception {
        OntologyQueryService service = service(REAL + CITATION + "bibo:Document rdfs:label \"Document\" .\n");

        List<String> ids = service.allClasses(P, 100).classes().stream().map(OntologyDto.TreeNode::getId).sorted().toList();

        assertEquals(List.of("http://example.org/Real", "http://purl.org/ontology/bibo/Document"), ids);
        assertFalse(service.individuals(P, 100, 0).stream().anyMatch(i -> i.getIri().startsWith("urn:citation:")));
    }
}
