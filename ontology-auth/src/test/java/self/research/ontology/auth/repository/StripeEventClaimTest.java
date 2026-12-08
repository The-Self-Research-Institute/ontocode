package self.research.ontology.auth.repository;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import self.research.ontology.auth.model.StripeEvent;
import self.research.ontology.common.db.testing.EmbeddedTestDatabase;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class StripeEventClaimTest {

    private final JdbcTemplate jdbc = EmbeddedTestDatabase.jdbc();
    private final JdbcStripeEventRepository events = new JdbcStripeEventRepository(jdbc);

    @BeforeEach
    void clean() {
        jdbc.update("delete from stripe_event");
    }

    private void insert(String id, String status, LocalDateTime receivedAt) {
        StripeEvent e = new StripeEvent(id, "invoice.paid");
        e.setStatus(status);
        e.setReceivedAt(receivedAt);
        events.insert(e);
    }

    @Test
    void failedEventCanBeClaimedAndIsMarkedProcessing() {
        insert("evt_failed", "failed", LocalDateTime.now());
        assertTrue(events.claimForRetry("evt_failed", LocalDateTime.now().minusMinutes(5)));
        assertEquals("processing", events.findByStripeEventId("evt_failed").orElseThrow().getStatus());
    }

    @Test
    void processedEventIsNeverClaimed() {
        insert("evt_done", "processed", LocalDateTime.now().minusDays(1));
        assertFalse(events.claimForRetry("evt_done", LocalDateTime.now().minusMinutes(5)));
        assertEquals("processed", events.findByStripeEventId("evt_done").orElseThrow().getStatus());
    }

    @Test
    void freshProcessingEventIsNotClaimedButStaleOneIs() {
        insert("evt_fresh", "processing", LocalDateTime.now());
        insert("evt_stale", "processing", LocalDateTime.now().minusMinutes(30));
        LocalDateTime staleBefore = LocalDateTime.now().minusMinutes(5);
        assertFalse(events.claimForRetry("evt_fresh", staleBefore));
        assertTrue(events.claimForRetry("evt_stale", staleBefore));
    }

    @Test
    void unknownEventIsNotClaimed() {
        assertFalse(events.claimForRetry("evt_missing", LocalDateTime.now().minusMinutes(5)));
    }

    @Test
    void onlyOneOfManyConcurrentRetriesWins() throws Exception {
        insert("evt_race", "failed", LocalDateTime.now());
        int threads = 8;
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<Boolean>> results = new ArrayList<>();
        for (int i = 0; i < threads; i++) {
            results.add(pool.submit(() -> {
                start.await();
                return events.claimForRetry("evt_race", LocalDateTime.now().minusMinutes(5));
            }));
        }
        start.countDown();
        int winners = 0;
        for (Future<Boolean> f : results) {
            if (f.get()) winners++;
        }
        pool.shutdown();
        assertEquals(1, winners);
    }
}
