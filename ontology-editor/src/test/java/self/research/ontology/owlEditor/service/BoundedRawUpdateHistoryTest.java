package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.IRI;
import org.eclipse.rdf4j.model.impl.SimpleValueFactory;
import org.eclipse.rdf4j.query.GraphQueryResult;
import org.eclipse.rdf4j.repository.Repository;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class BoundedRawUpdateHistoryTest {

    private static final String G = "urn:test:big";
    private static final String P = "proj";
    private static final String ONT = "urn:test:ontology";
    private static final String HEAD = "PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>\n";
    private static final String COMMENT = HEAD + "INSERT DATA { GRAPH <" + G + "> { <" + ONT + "> rdfs:comment \"hello\" } }";

    private final SimpleValueFactory vf = SimpleValueFactory.getInstance();
    private Repository repo;
    private RepositoryConnection reader;
    private SparqlDatasetService datasets;
    private OntologyHistoryService history;
    private RawUpdateIntentStore intents;
    private BoundedUpdateHistory bounded;
    private RawUpdateHistory raw;

    @BeforeEach
    void setUp() {
        repo = new SailRepository(new MemoryStore());
        repo.init();
        reader = repo.getConnection();
        datasets = mock(SparqlDatasetService.class);
        when(datasets.graphTarget(P)).thenReturn(new SparqlDatasetService.ProjectGraphTarget(repo, G));
        history = mock(OntologyHistoryService.class);
        intents = mock(RawUpdateIntentStore.class);
        when(intents.begin(anyString(), anyString(), anyString(), anyBoolean(), anyString(), anyList(), anyString()))
                .thenReturn("intent-1");
        bounded = new BoundedUpdateHistory(datasets);
        ReflectionTestUtils.setField(bounded, "historyService", history);
        ReflectionTestUtils.setField(bounded, "intents", intents);
        raw = new RawUpdateHistory(datasets);
        ReflectionTestUtils.setField(raw, "historyService", history);
        ReflectionTestUtils.setField(raw, "bounded", bounded);
        when(datasets.execConstructAll(P)).thenAnswer(call ->
                reader.prepareGraphQuery("CONSTRUCT { ?s ?p ?o } FROM <" + G + "> WHERE { ?s ?p ?o }").evaluate());
    }

    @AfterEach
    void tearDown() {
        reader.close();
        repo.shutDown();
    }

    private void fill(int triples) {
        IRI graph = vf.createIRI(G);
        IRI p = vf.createIRI("urn:test:p");
        try (RepositoryConnection c = repo.getConnection()) {
            c.begin();
            c.add(vf.createIRI(ONT), vf.createIRI("http://www.w3.org/1999/02/22-rdf-syntax-ns#type"),
                    vf.createIRI("http://www.w3.org/2002/07/owl#Ontology"), graph);
            for (int i = 0; i < triples; i++) {
                c.add(vf.createIRI("urn:test:s" + i), p, vf.createLiteral("v" + i), graph);
            }
            c.commit();
        }
    }

    private void run(String update) {
        try (RepositoryConnection c = repo.getConnection()) {
            c.prepareUpdate(update).execute();
        }
    }

    private static int cap() {
        return Limit.WHOLE_GRAPH_MAX_TRIPLES.value();
    }

    private int storedTriples() {
        try (RepositoryConnection c = repo.getConnection()) {
            return (int) c.size(vf.createIRI(G));
        }
    }

    @Test
    void anEditOnAGraphOverTheCapIsRecordedFromItsNeighbourhoodOnly() {
        fill(cap() + 500);
        RawUpdateHistory.Ticket ticket = raw.begin(P, COMMENT, false, "u1", "User", null);

        assertNotNull(ticket.plan());
        assertNull(ticket.whole());
        assertTrue(ticket.plan().capture().beforeModel().size() <= 2, "only the ontology header should be captured");
        verify(intents).begin(anyString(), anyString(), anyString(), anyBoolean(), anyString(), anyList(), anyString());

        run(COMMENT);
        raw.finish(ticket, P, false, "u1", "User", null);

        assertTrue(Mockito.mockingDetails(history).getInvocations().size() > 0, "no history was written");
        verify(intents).graphApplied("intent-1");
        verify(intents).resolve("intent-1");
    }

    @Test
    void aPatternUpdateOnAGraphOverTheCapIsRefusedBeforeAnythingIsStored() {
        fill(cap() + 500);
        int before = storedTriples();
        String pattern = HEAD + "DELETE { GRAPH <" + G + "> { ?s <urn:test:p> ?o } } WHERE { GRAPH <" + G
                + "> { ?s <urn:test:p> ?o } }";

        assertThrows(SparqlUpdateTooLargeException.class, () -> raw.begin(P, pattern, false, "u1", "User", null));

        assertEquals(before, storedTriples());
        verify(intents, never()).begin(anyString(), anyString(), anyString(), anyBoolean(), anyString(), anyList(),
                anyString());
    }

    @Test
    void aGraphUnderTheCapKeepsTheWholeGraphHistory() {
        fill(10);
        RawUpdateHistory.Ticket ticket = raw.begin(P, COMMENT, false, "u1", "User", null);

        assertNull(ticket.plan());
        assertNotNull(ticket.whole());
        verify(intents, never()).begin(anyString(), anyString(), anyString(), anyBoolean(), anyString(), anyList(),
                anyString());
    }

    @Test
    void ifTheHistoryFailsAfterTheWriteTheIntentStaysForRepairAndRepairRecordsIt() {
        fill(cap() + 500);
        OntologyHistoryService broken = mock(OntologyHistoryService.class, call -> {
            throw new IllegalStateException("history is down");
        });
        ReflectionTestUtils.setField(bounded, "historyService", broken);
        RawUpdateHistory.Ticket ticket = raw.begin(P, COMMENT, false, "u1", "User", null);
        run(COMMENT);

        raw.finish(ticket, P, false, "u1", "User", null);

        verify(intents).graphApplied("intent-1");
        verify(intents, never()).resolve("intent-1");

        ArgumentCaptor<String> beforeNt = ArgumentCaptor.forClass(String.class);
        verify(intents).begin(anyString(), anyString(), anyString(), anyBoolean(), anyString(), anyList(), beforeNt.capture());
        ReflectionTestUtils.setField(bounded, "historyService", history);
        bounded.repair(new RawUpdateIntentStore.Intent("intent-1", P, "u1", "User", false, G, List.of(ONT),
                beforeNt.getValue(), RawUpdateIntentStore.GRAPH_APPLIED));

        assertTrue(Mockito.mockingDetails(history).getInvocations().size() > 0, "repair wrote no history");
        verify(intents).resolve("intent-1");
    }

    @Test
    void repairDropsAnIntentWhoseWriteNeverHappenedAndWritesNoHistory() {
        fill(cap() + 500);
        RawUpdateHistory.Ticket ticket = raw.begin(P, COMMENT, false, "u1", "User", null);
        ArgumentCaptor<String> beforeNt = ArgumentCaptor.forClass(String.class);
        verify(intents).begin(anyString(), anyString(), anyString(), anyBoolean(), anyString(), anyList(), beforeNt.capture());
        assertNotNull(ticket.plan());

        bounded.repair(new RawUpdateIntentStore.Intent("intent-1", P, "u1", "User", false, G, List.of(ONT),
                beforeNt.getValue(), RawUpdateIntentStore.STARTED));

        assertEquals(0, Mockito.mockingDetails(history).getInvocations().size());
        verify(intents).resolve("intent-1");
    }

    @Test
    void retryingTheSameInsertRecordsNoSecondChange() {
        fill(cap() + 500);
        RawUpdateHistory.Ticket first = raw.begin(P, COMMENT, false, "u1", "User", null);
        run(COMMENT);
        raw.finish(first, P, false, "u1", "User", null);
        int afterFirst = Mockito.mockingDetails(history).getInvocations().size();

        RawUpdateHistory.Ticket second = raw.begin(P, COMMENT, false, "u1", "User", null);
        run(COMMENT);
        raw.finish(second, P, false, "u1", "User", null);

        assertEquals(afterFirst, Mockito.mockingDetails(history).getInvocations().size());
        assertEquals(cap() + 500 + 2, storedTriples());
    }

    @Test
    void aFixedSubjectUpdateThatWouldChangeMoreThanTheHistoryCanHoldIsRefusedBeforeAnythingIsStored() {
        fill(cap() + 500);
        int before = storedTriples();
        String wide = HEAD + "INSERT { GRAPH <" + G + "> { <" + ONT + "> <urn:test:wide> ?o } } WHERE { GRAPH <" + G
                + "> { ?s <urn:test:p> ?o } }";

        assertThrows(SparqlUpdateTooLargeException.class, () -> raw.begin(P, wide, false, "u1", "User", null));

        assertEquals(before, storedTriples());
        verify(intents, never()).begin(anyString(), anyString(), anyString(), anyBoolean(), anyString(), anyList(),
                anyString());
    }

    @Test
    void aFixedSubjectUpdateWithAFewMatchesIsStillRecorded() {
        fill(cap() + 500);
        String few = HEAD + "DELETE { GRAPH <" + G + "> { <urn:test:s1> <urn:test:p> ?o } } WHERE { GRAPH <" + G
                + "> { <urn:test:s1> <urn:test:p> ?o } }";

        RawUpdateHistory.Ticket ticket = raw.begin(P, few, false, "u1", "User", null);

        assertNotNull(ticket.plan());
    }

    @Test
    void settlingAnEditWhoseHistoryAlreadyExistsRecordsNothingMore() {
        fill(cap() + 500);
        HistorySyncService sync = mock(HistorySyncService.class);
        when(sync.getChangeSet(P, "raw-intent-1")).thenReturn(List.of(new self.research.ontology.owlEditor.model.HistoryChange()));
        ReflectionTestUtils.setField(bounded, "historySync", sync);
        RawUpdateHistory.Ticket ticket = raw.begin(P, COMMENT, false, "u1", "User", null);
        run(COMMENT);

        raw.finish(ticket, P, false, "u1", "User", null);

        long recorded = Mockito.mockingDetails(history).getInvocations().stream()
                .count();
        assertEquals(0, recorded);
        verify(intents).resolve("intent-1");
    }

    @Test
    void anInsertDataWithMoreTriplesThanTheHistoryCanHoldIsRefusedBeforeAnythingIsStored() {
        fill(cap() + 500);
        int before = storedTriples();
        StringBuilder data = new StringBuilder(HEAD + "INSERT DATA { GRAPH <" + G + "> {");
        for (int i = 0; i < Limit.MAX_DELTA_TRIPLES.value() + 100; i++) {
            data.append(" <" + ONT + "> <urn:test:many> \"v" + i + "\" .");
        }
        data.append(" } }");

        assertThrows(SparqlUpdateTooLargeException.class, () -> raw.begin(P, data.toString(), false, "u1", "User", null));

        assertEquals(before, storedTriples());
    }

    @Test
    void aRequestWhoseLaterOperationDependsOnAnEarlierOneIsRefusedOnAGraphOverTheCap() {
        fill(cap() + 500);
        int before = storedTriples();
        String dependent = HEAD + "INSERT DATA { GRAPH <" + G + "> { <" + ONT + "> <urn:test:flag> \"1\" } } ; "
                + "INSERT { GRAPH <" + G + "> { <" + ONT + "> <urn:test:copy> ?o } } WHERE { GRAPH <" + G
                + "> { ?s <urn:test:p> ?o } }";

        assertThrows(SparqlUpdateTooLargeException.class, () -> raw.begin(P, dependent, false, "u1", "User", null));

        assertEquals(before, storedTriples());
    }
}
