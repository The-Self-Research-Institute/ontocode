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
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.verify;

class UpdateAnnotationLanguageTest {

    private static final String LABEL = "http://www.w3.org/2000/01/rdf-schema#label";
    private static final String PAPER = "http://example.org/research#Paper";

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
            c.add(new StringReader("@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .\n"
                    + "@prefix : <http://example.org/research#> .\n" + turtle), "", RDFFormat.TURTLE);
        }
    }

    private List<String> labelsAfter(String oldValue, String newValue, String language) {
        service.apply("p", List.of(new MutationOp("updateAnnotation", PAPER, null, null, LABEL, newValue, null, null,
                null, null, null, oldValue, language, null, null)));
        ArgumentCaptor<String> sparql = ArgumentCaptor.forClass(String.class);
        verify(datasetService).execUpdate(anyString(), sparql.capture());
        try (RepositoryConnection c = repo.getConnection()) {
            c.prepareUpdate(sparql.getValue()).execute();
            List<String> labels = new ArrayList<>();
            try (TupleQueryResult rows = c.prepareTupleQuery(
                    "SELECT ?l WHERE { <" + PAPER + "> <" + LABEL + "> ?l } ORDER BY ?l").evaluate()) {
                rows.forEach(row -> labels.add(row.getValue("l").toString()));
            }
            return labels;
        }
    }

    @Test
    void anUnspecifiedOldLanguageStillFindsAnEnglishLabelAndKeepsItsLanguage() throws Exception {
        load(":Paper rdfs:label \"Paper\"@en .");

        assertEquals(List.of("\"Research paper\"@en"), labelsAfter("Paper", "Research paper", null));
    }

    @Test
    void anExplicitMatchingLanguageEditsTheLabel() throws Exception {
        load(":Paper rdfs:label \"Paper\"@en .");

        assertEquals(List.of("\"Research paper\"@en"), labelsAfter("Paper", "Research paper", "en"));
    }

    @Test
    void anExplicitEmptyLanguageDoesNotTouchALabelThatHasALanguage() throws Exception {
        load(":Paper rdfs:label \"Paper\"@en .");

        assertEquals(List.of("\"Paper\"@en"), labelsAfter("Paper", "Research paper", ""));
    }

    @Test
    void anUnspecifiedOldLanguageChangesNothingWhenTwoLanguagesShareTheText() throws Exception {
        load(":Paper rdfs:label \"Paper\"@en, \"Paper\"@fr .");

        assertEquals(List.of("\"Paper\"@en", "\"Paper\"@fr"), labelsAfter("Paper", "Research paper", null));
    }

    @Test
    void aLanguageValueCannotChangeTheQuery() throws Exception {
        load(":Paper rdfs:label \"Paper\"@en .");

        assertEquals(List.of("\"Paper\"@en"),
                labelsAfter("Paper", "Research paper", "x\") || true || (LCASE(lang(?oldValue)) = \"en"));
    }

    @Test
    void aPlainLabelStaysPlain() throws Exception {
        load(":Paper rdfs:label \"Paper\" .");

        assertEquals(List.of("\"Research paper\""), labelsAfter("Paper", "Research paper", null));
    }
}
