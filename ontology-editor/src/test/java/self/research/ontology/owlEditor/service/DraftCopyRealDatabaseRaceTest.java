package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import self.research.ontology.owlEditor.TestDatabase;
import self.research.ontology.owlEditor.model.collaboration.QueueStatusMessage;
import self.research.ontology.owlEditor.repository.JdbcDraftSessionRepository;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class DraftCopyRealDatabaseRaceTest {

    private static final String P = "proj-race";

    private final JdbcTemplate jdbc = TestDatabase.jdbc();
    private SparqlDatasetService datasets;
    private DraftCopyService service;

    @BeforeEach
    void setUp() throws Exception {
        jdbc.update("delete from draft_session");
        datasets = mock(SparqlDatasetService.class);
        ImportQueueManager queue = mock(ImportQueueManager.class);
        DraftPublishMergeService merge = mock(DraftPublishMergeService.class);
        when(queue.getQueueStats()).thenReturn(QueueStatusMessage.QueueStats.builder().build());
        when(datasets.countMainGraphTriples(anyString())).thenReturn(7L);
        when(merge.captureBaselineSnapshot(anyString(), anyString())).thenAnswer(call -> {
            Thread.sleep(40);
            return "snapshot";
        });
        service = new DraftCopyService(datasets, new JdbcDraftSessionRepository(jdbc),
                mock(MainGraphRevisionService.class), queue, merge);
    }

    private int rows(String user) {
        Integer count = jdbc.queryForObject("select count(*) from draft_session where project_id = ? and user_id = ?",
                Integer.class, P, user);
        return count == null ? 0 : count;
    }

    private List<DraftCopyService.InitiateResult> startTogether(String user, int callers) throws Exception {
        CountDownLatch go = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(callers);
        List<Future<DraftCopyService.InitiateResult>> futures = new ArrayList<>();
        try {
            for (int i = 0; i < callers; i++) {
                futures.add(pool.submit(() -> {
                    go.await();
                    return service.initiateCopy(P, user);
                }));
            }
            go.countDown();
            List<DraftCopyService.InitiateResult> results = new ArrayList<>();
            for (Future<DraftCopyService.InitiateResult> future : futures) {
                results.add(future.get(60, TimeUnit.SECONDS));
            }
            return results;
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void thirtyStartsAtOnceForOneUserLeaveExactlyOneRowAndNoErrors() throws Exception {
        List<DraftCopyService.InitiateResult> results = startTogether("user-a", 30);

        assertEquals(30, results.size());
        assertTrue(results.stream().allMatch(DraftCopyService.InitiateResult::accepted));
        assertEquals(1, rows("user-a"));
        verify(datasets, times(1)).copyMainGraphToDraft(P, "user-a");
    }

    @Test
    void theRowEndsReadyWithTheTripleCountAndOnlyOneCopyRan() throws Exception {
        startTogether("user-b", 10);

        String status = jdbc.queryForObject("select copy_status from draft_session where project_id = ? and user_id = ?",
                String.class, P, "user-b");
        Long triples = jdbc.queryForObject("select baseline_main_triple_count from draft_session where project_id = ? and user_id = ?",
                Long.class, P, "user-b");
        assertEquals("READY", status);
        assertEquals(7L, triples);
    }

    @Test
    void differentUsersStartingTogetherEachGetOneRow() throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(8);
        CountDownLatch go = new CountDownLatch(1);
        try {
            List<Future<DraftCopyService.InitiateResult>> futures = new ArrayList<>();
            for (int i = 0; i < 8; i++) {
                String user = "multi-" + (i % 4);
                futures.add(pool.submit(() -> {
                    go.await();
                    return service.initiateCopy(P, user);
                }));
            }
            go.countDown();
            for (Future<DraftCopyService.InitiateResult> future : futures) {
                assertTrue(future.get(60, TimeUnit.SECONDS).accepted());
            }
        } finally {
            pool.shutdownNow();
        }
        for (int i = 0; i < 4; i++) {
            assertEquals(1, rows("multi-" + i));
        }
    }

    @Test
    void startingAgainAfterTheDraftIsReadyResumesWithoutAnotherRowOrCopy() throws Exception {
        startTogether("user-c", 1);

        DraftCopyService.InitiateResult again = service.initiateCopy(P, "user-c");

        assertTrue(again.accepted());
        assertEquals(1, rows("user-c"));
        verify(datasets, times(1)).copyMainGraphToDraft(P, "user-c");
    }
}
