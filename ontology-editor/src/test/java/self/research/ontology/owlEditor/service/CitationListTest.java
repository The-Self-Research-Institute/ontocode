package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.Resource;
import org.eclipse.rdf4j.model.ValueFactory;
import org.eclipse.rdf4j.model.impl.SimpleValueFactory;
import org.eclipse.rdf4j.query.TupleQueryResult;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class CitationListTest {

    private static final ValueFactory VF = SimpleValueFactory.getInstance();
    private static final String DCT = "http://purl.org/dc/terms/";
    private static final String BIBO = "http://purl.org/ontology/bibo/";
    private static final String DC = "http://purl.org/dc/elements/1.1/";
    private static final String RDF_TYPE = "http://www.w3.org/1999/02/22-rdf-syntax-ns#type";

    private SailRepository repository;
    private CitationService citations;

    @BeforeEach
    void setUp() {
        repository = new SailRepository(new MemoryStore());
        repository.init();
        SparqlDatasetService datasets = mock(SparqlDatasetService.class);
        when(datasets.getConnection()).thenAnswer(inv -> repository.getConnection());
        when(datasets.executeQuery(org.mockito.ArgumentMatchers.any(RepositoryConnection.class), eq("p1"), anyString()))
                .thenAnswer(inv -> {
                    RepositoryConnection conn = inv.getArgument(0);
                    return conn.prepareTupleQuery((String) inv.getArgument(2)).evaluate();
                });
        citations = new CitationService();
        ReflectionTestUtils.setField(citations, "datasetService", datasets);
    }

    @AfterEach
    void tearDown() {
        repository.shutDown();
    }

    private void add(String subject, String predicate, String literal) {
        try (RepositoryConnection c = repository.getConnection()) {
            c.add(VF.createIRI(subject), VF.createIRI(predicate), VF.createLiteral(literal), (Resource) null);
        }
    }

    private void type(String subject, String type) {
        try (RepositoryConnection c = repository.getConnection()) {
            c.add(VF.createIRI(subject), VF.createIRI(RDF_TYPE), VF.createIRI(type), (Resource) null);
        }
    }

    @Test
    void aCitationWithSeveralAuthorsIsListedOnceWithAllOfThem() {
        type("urn:citation:A1", BIBO + "Document");
        add("urn:citation:A1", DCT + "title", "A paper");
        add("urn:citation:A1", DCT + "creator", "Ada Lovelace");
        add("urn:citation:A1", DCT + "creator", "Alan Turing");
        add("urn:citation:A1", BIBO + "doi", "10.1/x");

        List<Map<String, Object>> listed = citations.getCitations("p1");

        assertEquals(1, listed.size());
        assertEquals("A paper", listed.get(0).get("title"));
        assertEquals("10.1/x", listed.get(0).get("doi"));
        String creator = (String) listed.get(0).get("creator");
        assertEquals(List.of("Ada Lovelace", "Alan Turing"), List.of(creator.split(", ")).stream().sorted().toList());
    }

    @Test
    void anOldStyleCitationWithOneCreatorStringStillListsOnce() {
        type("urn:citation:B2", "http://www.w3.org/ns/prov#Entity");
        add("urn:citation:B2", DC + "title", "Old paper");
        add("urn:citation:B2", DC + "creator", "A. Person, B. Other");

        List<Map<String, Object>> listed = citations.getCitations("p1");

        assertEquals(1, listed.size());
        assertEquals("A. Person, B. Other", listed.get(0).get("creator"));
    }
}
