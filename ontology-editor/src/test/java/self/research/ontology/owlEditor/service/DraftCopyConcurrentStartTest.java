package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DuplicateKeyException;
import self.research.ontology.owlEditor.model.DraftCopyStatus;
import self.research.ontology.owlEditor.model.DraftSession;
import self.research.ontology.owlEditor.model.collaboration.QueueStatusMessage;
import self.research.ontology.owlEditor.repository.DraftSessionRepository;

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
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class DraftCopyConcurrentStartTest {

    private static final String P = "proj";
    private static final String U = "6ab0aa07dd61926a63117ae4";

    private SparqlDatasetService datasets;
    private DraftSessionRepository sessions;
    private DraftCopyService service;
    private final Map<String, DraftSession> rows = new ConcurrentHashMap<>();
    private final CountDownLatch bothAskedToStart = new CountDownLatch(2);

    @BeforeEach
    void setUp() {
        datasets = mock(SparqlDatasetService.class);
        sessions = mock(DraftSessionRepository.class);
        MainGraphRevisionService revisions = mock(MainGraphRevisionService.class);
        ImportQueueManager queue = mock(ImportQueueManager.class);
        DraftPublishMergeService merge = mock(DraftPublishMergeService.class);
        when(queue.getQueueStats()).thenReturn(QueueStatusMessage.QueueStats.builder().build());
        when(datasets.countMainGraphTriples(anyString())).thenReturn(5L);
        service = new DraftCopyService(datasets, sessions, revisions, queue, merge);
        when(sessions.findByProjectIdAndUserId(anyString(), anyString()))
                .thenAnswer(call -> Optional.ofNullable(rows.get(call.getArgument(0) + "|" + call.getArgument(1))));
        when(sessions.save(any(DraftSession.class))).thenAnswer(call -> {
            DraftSession session = call.getArgument(0);
            String key = session.getProjectId() + "|" + session.getUserId();
            DraftSession existing = rows.get(key);
            if (session.getId() == null && existing != null) {
                throw new DuplicateKeyException("duplicate key value violates unique constraint \"draft_session_project_user\"");
            }
            if (session.getId() == null) {
                session.setId("row-" + key);
            }
            rows.put(key, session);
            return session;
        });
        try {
            when(merge.captureBaselineSnapshot(anyString(), anyString())).thenAnswer(call -> {
                bothAskedToStart.countDown();
                bothAskedToStart.await(300, TimeUnit.MILLISECONDS);
                return "snapshot";
            });
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    @Test
    void twoStartsAtTheSameMomentCreateOneDraftAndBothSucceed() throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<DraftCopyService.InitiateResult> first = pool.submit(() -> service.initiateCopy(P, U));
            Future<DraftCopyService.InitiateResult> second = pool.submit(() -> service.initiateCopy(P, U));

            assertTrue(first.get(10, TimeUnit.SECONDS).accepted());
            assertTrue(second.get(10, TimeUnit.SECONDS).accepted());
        } finally {
            pool.shutdownNow();
        }
        assertEquals(1, rows.size());
        verify(datasets, times(1)).copyMainGraphToDraft(P, U);
    }

    @Test
    void aStartWhileTheCopyIsRunningIsAcceptedAsInProgressNotRefused() {
        DraftSession running = new DraftSession(P, U, 4L, 9L);
        running.setId("row-1");
        running.setCopyStatus(DraftCopyStatus.COPYING);
        rows.put(P + "|" + U, running);

        DraftCopyService.InitiateResult result = service.initiateCopy(P, U);

        assertTrue(result.accepted());
        assertEquals(9L, result.tripleCount());
        assertEquals(4L, result.mainRevisionAtCopy());
        verify(datasets, never()).copyMainGraphToDraft(anyString(), anyString());
        verify(sessions, never()).save(any(DraftSession.class));
    }

    @Test
    void aDuplicateRowFromAnotherServerIsTreatedAsAlreadyStarting() {
        when(sessions.findByProjectIdAndUserId(P, U))
                .thenReturn(Optional.empty())
                .thenReturn(Optional.empty())
                .thenAnswer(call -> {
                    DraftSession other = new DraftSession(P, U, 3L, 7L);
                    other.setId("row-other");
                    other.setCopyStatus(DraftCopyStatus.COPYING);
                    return Optional.of(other);
                });
        when(sessions.save(any(DraftSession.class))).thenThrow(new DuplicateKeyException("draft_session_project_user"));

        DraftCopyService.InitiateResult result = service.initiateCopy(P, U);

        assertTrue(result.accepted());
        verify(datasets, never()).copyMainGraphToDraft(anyString(), anyString());
    }

    @Test
    void anotherUsersStartIsNotHeldUpByTheFirstUsersCopy() throws Exception {
        CountDownLatch copyEntered = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        org.mockito.Mockito.doAnswer(call -> {
            if (U.equals(call.getArgument(1))) {
                copyEntered.countDown();
                release.await(10, TimeUnit.SECONDS);
            }
            return null;
        }).when(datasets).copyMainGraphToDraft(anyString(), anyString());
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<DraftCopyService.InitiateResult> slow = pool.submit(() -> service.initiateCopy(P, U));
            assertTrue(copyEntered.await(10, TimeUnit.SECONDS));
            Future<DraftCopyService.InitiateResult> other = pool.submit(() -> service.initiateCopy(P, "someone-else"));

            assertTrue(other.get(5, TimeUnit.SECONDS).accepted());
            assertFalse(slow.isDone());
            release.countDown();
            assertTrue(slow.get(10, TimeUnit.SECONDS).accepted());
        } finally {
            release.countDown();
            pool.shutdownNow();
        }
    }
}
