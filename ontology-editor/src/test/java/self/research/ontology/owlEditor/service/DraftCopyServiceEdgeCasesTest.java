package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import self.research.ontology.owlEditor.model.DraftCopyStatus;
import self.research.ontology.owlEditor.model.DraftSession;
import self.research.ontology.owlEditor.model.collaboration.QueueStatusMessage;
import self.research.ontology.owlEditor.repository.DraftSessionRepository;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class DraftCopyServiceEdgeCasesTest {

    private static final String P = "proj";
    private static final String U = "user-1";

    private SparqlDatasetService datasets;
    private DraftSessionRepository sessions;
    private ImportQueueManager queue;
    private DraftPublishMergeService merge;
    private DraftCopyService service;
    private final Map<String, DraftSession> rows = new ConcurrentHashMap<>();

    @BeforeEach
    void setUp() throws Exception {
        datasets = mock(SparqlDatasetService.class);
        sessions = mock(DraftSessionRepository.class);
        queue = mock(ImportQueueManager.class);
        merge = mock(DraftPublishMergeService.class);
        when(queue.getQueueStats()).thenReturn(QueueStatusMessage.QueueStats.builder().build());
        when(datasets.countMainGraphTriples(anyString())).thenReturn(5L);
        service = new DraftCopyService(datasets, sessions, mock(MainGraphRevisionService.class), queue, merge);
        when(sessions.findByProjectIdAndUserId(anyString(), anyString()))
                .thenAnswer(call -> Optional.ofNullable(rows.get(call.getArgument(0) + "|" + call.getArgument(1))));
        when(sessions.save(any(DraftSession.class))).thenAnswer(call -> {
            DraftSession session = call.getArgument(0);
            if (session.getId() == null) {
                session.setId("row-" + session.getProjectId() + "-" + session.getUserId());
            }
            rows.put(session.getProjectId() + "|" + session.getUserId(), session);
            return session;
        });
        when(merge.captureBaselineSnapshot(anyString(), anyString())).thenReturn("snapshot");
    }

    private void existing(DraftCopyStatus status) {
        DraftSession session = new DraftSession(P, U, 3L, 8L);
        session.setId("row-existing");
        session.setCopyStatus(status);
        rows.put(P + "|" + U, session);
    }

    @Test
    void aFirstStartCopiesTheMainGraphAndEndsReady() {
        DraftCopyService.InitiateResult result = service.initiateCopy(P, U);

        assertTrue(result.accepted());
        assertEquals(5L, result.tripleCount());
        assertEquals(DraftCopyStatus.READY, service.getStatus(P, U));
        verify(datasets, times(1)).copyMainGraphToDraft(P, U);
    }

    @Test
    void anEmptyOntologyIsReadyAtOnceWithoutCopying() {
        when(datasets.countMainGraphTriples(P)).thenReturn(0L);

        assertTrue(service.initiateCopy(P, U).accepted());

        assertEquals(DraftCopyStatus.READY, service.getStatus(P, U));
        verify(datasets, never()).copyMainGraphToDraft(anyString(), anyString());
    }

    @Test
    void aDraftThatIsAlreadyReadyIsResumedNotRecopied() {
        existing(DraftCopyStatus.READY);

        DraftCopyService.InitiateResult result = service.initiateCopy(P, U);

        assertTrue(result.accepted());
        assertEquals(3L, result.mainRevisionAtCopy());
        verify(datasets, never()).copyMainGraphToDraft(anyString(), anyString());
        verify(datasets, never()).clearDraftGraph(anyString(), anyString());
    }

    @Test
    void aFailedEarlierCopyCanBeStartedAgain() {
        existing(DraftCopyStatus.FAILED);

        assertTrue(service.initiateCopy(P, U).accepted());

        assertEquals(DraftCopyStatus.READY, service.getStatus(P, U));
        verify(datasets, times(1)).copyMainGraphToDraft(P, U);
    }

    @Test
    void anImportInProgressRefusesTheStartAndWritesNothing() {
        when(queue.getQueueStats()).thenReturn(QueueStatusMessage.QueueStats.builder().activeProjectIds(List.of(P)).build());

        DraftCopyService.InitiateResult result = service.initiateCopy(P, U);

        assertFalse(result.accepted());
        assertTrue(result.reason().contains("import"));
        verify(sessions, never()).save(any(DraftSession.class));
        verify(datasets, never()).clearDraftGraph(anyString(), anyString());
    }

    @Test
    void anImportOnAnotherProjectDoesNotBlockThisOne() {
        when(queue.getQueueStats()).thenReturn(QueueStatusMessage.QueueStats.builder().activeProjectIds(List.of("other")).build());

        assertTrue(service.initiateCopy(P, U).accepted());
    }

    @Test
    void aSnapshotThatCannotBeCapturedDoesNotStopTheDraft() throws Exception {
        when(merge.captureBaselineSnapshot(anyString(), anyString())).thenThrow(new IllegalStateException("disk full"));

        assertTrue(service.initiateCopy(P, U).accepted());

        assertEquals(DraftCopyStatus.READY, service.getStatus(P, U));
    }

    @Test
    void aCopyThatFailsMarksTheDraftFailedWithoutThrowingToTheCaller() {
        doThrow(new IllegalStateException("fuseki down")).when(datasets).copyMainGraphToDraft(P, U);

        assertTrue(service.initiateCopy(P, U).accepted());

        assertEquals(DraftCopyStatus.FAILED, service.getStatus(P, U));
    }

    @Test
    void ifClearingTheOldDraftFailsTheDraftIsMarkedFailedAndTheErrorIsShown() {
        doThrow(new IllegalStateException("fuseki down")).when(datasets).clearDraftGraph(P, U);

        assertThrows(IllegalStateException.class, () -> service.initiateCopy(P, U));

        assertEquals(DraftCopyStatus.FAILED, service.getStatus(P, U));
        verify(datasets, never()).copyMainGraphToDraft(anyString(), anyString());
    }

    @Test
    void aStatusCheckForAUserWithNoDraftIsNotFound() {
        assertEquals(DraftCopyStatus.NOT_FOUND, service.getStatus(P, "nobody"));
        assertFalse(service.isReady(P, "nobody"));
        assertEquals(-1L, service.getMainRevisionAtCopy(P, "nobody"));
    }

    @Test
    void twentyStartsAtOnceForOneUserCopyOnceAndAllSucceed() throws Exception {
        int callers = 20;
        CountDownLatch go = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(callers);
        List<Future<DraftCopyService.InitiateResult>> results = new ArrayList<>();
        try {
            for (int i = 0; i < callers; i++) {
                results.add(pool.submit(() -> {
                    go.await();
                    return service.initiateCopy(P, U);
                }));
            }
            go.countDown();
            for (Future<DraftCopyService.InitiateResult> result : results) {
                assertTrue(result.get(20, TimeUnit.SECONDS).accepted());
            }
        } finally {
            pool.shutdownNow();
        }
        verify(datasets, times(1)).copyMainGraphToDraft(P, U);
        assertEquals(1, rows.size());
    }

    @Test
    void fiveUsersStartingTogetherEachGetTheirOwnDraft() throws Exception {
        CountDownLatch go = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(5);
        List<Future<DraftCopyService.InitiateResult>> results = new ArrayList<>();
        try {
            for (int i = 0; i < 5; i++) {
                String user = "user-" + i;
                results.add(pool.submit(() -> {
                    go.await();
                    return service.initiateCopy(P, user);
                }));
            }
            go.countDown();
            for (Future<DraftCopyService.InitiateResult> result : results) {
                assertTrue(result.get(20, TimeUnit.SECONDS).accepted());
            }
        } finally {
            pool.shutdownNow();
        }
        assertEquals(5, rows.size());
        for (int i = 0; i < 5; i++) {
            verify(datasets, times(1)).copyMainGraphToDraft(P, "user-" + i);
        }
    }
}
