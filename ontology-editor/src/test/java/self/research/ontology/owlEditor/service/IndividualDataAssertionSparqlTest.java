package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.query.TupleQueryResult;
import org.eclipse.rdf4j.repository.Repository;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;
import org.springframework.test.util.ReflectionTestUtils;
import self.research.ontology.owlEditor.service.OntologyMutationService.MutationOp;

import java.io.StringReader;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Executor;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.verify;

class IndividualDataAssertionSparqlTest {

    private static final String PIZZA = "http://example.org/pizza#Americana";
    private static final String CALORIES = "http://example.org/pizza#hasCaloricContent";
    private static final String XSD = "http://www.w3.org/2001/XMLSchema#";

    @Mock private SparqlDatasetService datasetService;
    @Mock private OntologyIndexService indexService;
    @Mock private ProjectMetadataService metadataService;
    @Mock private GraphGeneratingService graphGeneratingService;
    @Mock private TopLevelClassCacheService topLevelCacheService;
    @Mock private StorageManager storageManager;
    @Mock private OntologyHistoryService historyService;
    @Mock private DraftCopyService draftCopyService;
    @Mock private DraftTrackingService draftTrackingService;

    private OntologyMutationService service;
    private Repository repo;

    @BeforeEach
    void setUp() {
        MockitoAnnotations.openMocks(this);
        Executor direct = Runnable::run;
        service = new OntologyMutationService(datasetService, indexService, metadataService,
                graphGeneratingService, topLevelCacheService, storageManager, direct);
        ReflectionTestUtils.setField(service, "historyService", historyService);
        ReflectionTestUtils.setField(service, "draftCopyService", draftCopyService);
        doNothing().when(datasetService).execUpdate(anyString(), anyString());
        repo = new SailRepository(new MemoryStore());
        repo.init();
    }

    @AfterEach
    void tearDown() {
        repo.shutDown();
    }

    private void load(String turtle) throws Exception {
        try (RepositoryConnection c = repo.getConnection()) {
            c.add(new StringReader("@prefix owl: <http://www.w3.org/2002/07/owl#> .\n"
                    + "@prefix xsd: <" + XSD + "> .\n@prefix : <http://example.org/pizza#> .\n" + turtle), "", RDFFormat.TURTLE);
        }
    }

    private void run(String type, String value, String language, String datatype) {
        service.apply("p", List.of(new MutationOp(type, PIZZA, null, null, CALORIES, value, null, null,
                null, null, null, null, language, datatype, null)));
        ArgumentCaptor<String> sparql = ArgumentCaptor.forClass(String.class);
        verify(datasetService, atLeastOnce()).execUpdate(anyString(), sparql.capture());
        try (RepositoryConnection c = repo.getConnection()) {
            c.prepareUpdate(sparql.getValue()).execute();
        }
    }

    private List<String> values(String query) {
        List<String> found = new ArrayList<>();
        try (RepositoryConnection c = repo.getConnection();
             TupleQueryResult rows = c.prepareTupleQuery(query).evaluate()) {
            rows.forEach(row -> found.add(row.getValue("v").toString()));
        }
        found.sort(String::compareTo);
        return found;
    }

    private List<String> positives() {
        return values("SELECT ?v WHERE { <" + PIZZA + "> <" + CALORIES + "> ?v }");
    }

    private List<String> negatives() {
        return values("PREFIX owl: <http://www.w3.org/2002/07/owl#> SELECT ?v WHERE { ?n a owl:NegativePropertyAssertion ;"
                + " owl:targetValue ?v }");
    }

    private static final String MIXED = ":Americana :hasCaloricContent \"5\"^^xsd:integer, \"5\"@en, \"5\" , \"5\"^^xsd:decimal .";

    @Test
    void deletingATypedValueLeavesTheSameTextWithOtherTypesAndLanguages() throws Exception {
        load(MIXED);

        run("deleteDataPropertyAssertion", "5", null, XSD + "integer");

        assertEquals(List.of("\"5\"", "\"5\"@en", "\"5\"^^<" + XSD + "decimal>"), positives());
    }

    @Test
    void deletingALanguageValueLeavesTheRest() throws Exception {
        load(MIXED);

        run("deleteDataPropertyAssertion", "5", "en", null);

        assertEquals(List.of("\"5\"", "\"5\"^^<" + XSD + "decimal>", "\"5\"^^<" + XSD + "integer>"), positives());
    }

    @Test
    void deletingAPlainValueByItsStringTypeLeavesTypedValues() throws Exception {
        load(MIXED);

        run("deleteDataPropertyAssertion", "5", null, XSD + "string");

        assertEquals(List.of("\"5\"@en", "\"5\"^^<" + XSD + "decimal>", "\"5\"^^<" + XSD + "integer>"), positives());
    }

    @Test
    void aCallerThatSendsNoTypeAndNoLanguageKeepsTheOldBehaviour() throws Exception {
        load(MIXED);

        run("deleteDataPropertyAssertion", "5", null, null);

        assertEquals(List.of(), positives());
    }

    @Test
    void aLanguageValueCannotChangeTheDeleteQuery() throws Exception {
        load(MIXED);

        run("deleteDataPropertyAssertion", "5", "x\") || true || (LANG(?v) = \"en", null);

        assertEquals(4, positives().size());
    }

    @Test
    void aTypedNegativeAssertionKeepsItsType() throws Exception {
        load("");

        run("addNegativeDataPropertyAssertion", "5", null, XSD + "integer");

        assertEquals(List.of("\"5\"^^<" + XSD + "integer>"), negatives());
    }

    @Test
    void negativeAssertionsWithTheSameTextAndDifferentTypesAreDistinctAndDeletedOneByOne() throws Exception {
        load("");
        run("addNegativeDataPropertyAssertion", "5", null, XSD + "integer");
        run("addNegativeDataPropertyAssertion", "5", "en", null);
        run("addNegativeDataPropertyAssertion", "5", null, null);
        assertEquals(3, negatives().size());

        run("deleteNegativeDataPropertyAssertion", "5", null, XSD + "integer");

        assertEquals(List.of("\"5\"", "\"5\"@en"), negatives());
    }
}
