package self.research.ontology.auth.repository;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import self.research.ontology.auth.repository.PlaygroundRepository.InterestResult;
import self.research.ontology.auth.repository.PlaygroundRepository.InterestStatus;
import self.research.ontology.common.db.testing.EmbeddedTestDatabase;

import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class JdbcPlaygroundRepositoryTest {

    private static final String CONSENT = "v1";

    private final JdbcTemplate jdbc = EmbeddedTestDatabase.jdbc();
    private final JdbcPlaygroundRepository repository = new JdbcPlaygroundRepository(jdbc, EmbeddedTestDatabase.transactions());
    private final Instant now = Instant.parse("2026-12-10T10:00:00Z");

    @BeforeEach
    void clean() {
        jdbc.update("delete from playground_interest");
        jdbc.update("delete from playground_visit_day");
    }

    private long interestRows() {
        return jdbc.queryForObject("select count(*) from playground_interest", Long.class);
    }

    private InterestResult submit(String id, String email, String note, int max) {
        return repository.recordInterest(id, email, note, CONSENT, max, now);
    }

    @Test
    void savesFirstSubmissionWithEmailAndNote() {
        InterestResult result = submit("a", "a@x.org", "swrl", 100);

        assertEquals(InterestStatus.SAVED, result.status());
        assertFalse(result.emailMissing());
        assertEquals("a@x.org", jdbc.queryForObject("select email from playground_interest where id_hash='a'", String.class));
        assertEquals("swrl", jdbc.queryForObject("select note from playground_interest where id_hash='a'", String.class));
    }

    @Test
    void savesSubmissionWithoutEmail() {
        InterestResult result = submit("a", null, null, 100);

        assertEquals(InterestStatus.SAVED, result.status());
        assertTrue(result.emailMissing());
        assertNull(jdbc.queryForObject("select email from playground_interest where id_hash='a'", String.class));
    }

    @Test
    void secondSubmissionFromSameIdAddsNoRow() {
        submit("a", "a@x.org", null, 100);

        InterestResult again = submit("a", "a@x.org", null, 100);

        assertEquals(InterestStatus.ALREADY_SUBMITTED, again.status());
        assertFalse(again.emailMissing());
        assertEquals(1, interestRows());
    }

    @Test
    void emailAddedLaterFillsTheSameRow() {
        submit("a", null, null, 100);

        InterestResult again = submit("a", "late@x.org", "later note", 100);

        assertEquals(InterestStatus.ALREADY_SUBMITTED, again.status());
        assertFalse(again.emailMissing());
        assertEquals(1, interestRows());
        assertEquals("late@x.org", jdbc.queryForObject("select email from playground_interest where id_hash='a'", String.class));
    }

    @Test
    void emailAddedLaterNeverReplacesAnExistingEmail() {
        submit("a", "first@x.org", null, 100);

        submit("a", "other@x.org", null, 100);

        assertEquals("first@x.org", jdbc.queryForObject("select email from playground_interest where id_hash='a'", String.class));
    }

    @Test
    void sameEmailFromAnotherBrowserLooksLikeASaveButKeepsOneEmailRow() {
        submit("a", "same@x.org", null, 100);

        InterestResult other = submit("b", "same@x.org", "n", 100);

        assertEquals(InterestStatus.SAVED, other.status());
        assertFalse(other.emailMissing());
        assertEquals(1, jdbc.queryForObject("select count(*) from playground_interest where email='same@x.org'", Long.class));
        assertNull(jdbc.queryForObject("select email from playground_interest where id_hash='b'", String.class));
    }

    @Test
    void addingAnEmailAlreadyUsedElsewhereLeavesTheRowWithoutEmail() {
        submit("a", "taken@x.org", null, 100);
        submit("b", null, null, 100);

        InterestResult result = submit("b", "taken@x.org", null, 100);

        assertEquals(InterestStatus.ALREADY_SUBMITTED, result.status());
        assertTrue(result.emailMissing());
        assertNull(jdbc.queryForObject("select email from playground_interest where id_hash='b'", String.class));
    }

    @Test
    void listFullRefusesNewRowsButStillRecognisesExistingOnes() {
        submit("a", null, null, 2);
        submit("b", null, null, 2);

        assertEquals(InterestStatus.LIST_FULL, submit("c", null, null, 2).status());
        assertEquals(InterestStatus.ALREADY_SUBMITTED, submit("a", null, null, 2).status());
        assertEquals(2, interestRows());
    }

    @Test
    void fiftySimultaneousSubmissionsFromOneIdGiveOneRow() throws Exception {
        List<InterestResult> results = runConcurrently(50, i -> submit("same-id", i % 2 == 0 ? "x@x.org" : null, null, 1000));

        assertEquals(1, interestRows());
        assertEquals(1, results.stream().filter(r -> r.status() == InterestStatus.SAVED).count());
    }

    @Test
    void fiftySimultaneousSubmissionsOfOneEmailFromDifferentIdsKeepOneEmailRow() throws Exception {
        runConcurrently(50, i -> submit("id-" + i, "shared@x.org", null, 1000));

        assertEquals(1, jdbc.queryForObject("select count(*) from playground_interest where email='shared@x.org'", Long.class));
    }

    @Test
    void concurrentSubmissionsNeverExceedTheRowCap() throws Exception {
        runConcurrently(40, i -> submit("cap-" + i, null, null, 10));

        assertEquals(10, interestRows());
    }

    @Test
    void sameVisitorOnTheSameDayIsCountedOnce() {
        LocalDate day = LocalDate.parse("2026-12-10");
        repository.recordVisit(day, "h1", now);
        repository.recordVisit(day, "h1", now);
        repository.recordVisit(day, "h2", now);

        assertEquals(2, jdbc.queryForObject("select count(*) from playground_visit_day", Long.class));
    }

    @Test
    void sameVisitorOnAnotherDayIsCountedAgain() {
        repository.recordVisit(LocalDate.parse("2026-12-10"), "h1", now);
        repository.recordVisit(LocalDate.parse("2026-12-11"), "h1", now);

        assertEquals(2, jdbc.queryForObject("select count(*) from playground_visit_day", Long.class));
    }

    @Test
    void fiftySimultaneousVisitsFromOneVisitorGiveOneRow() throws Exception {
        runConcurrently(50, i -> {
            repository.recordVisit(LocalDate.parse("2026-12-10"), "one", now);
            return null;
        });

        assertEquals(1, jdbc.queryForObject("select count(*) from playground_visit_day", Long.class));
    }

    @Test
    void retentionDeletesOnlyOldRowsAndIsSafeToRunTwice() {
        repository.recordInterest("old", null, null, CONSENT, 100, now.minus(200, ChronoUnit.DAYS));
        repository.recordInterest("new", null, null, CONSENT, 100, now.minus(10, ChronoUnit.DAYS));
        repository.recordVisit(LocalDate.parse("2025-01-01"), "old", now);
        repository.recordVisit(LocalDate.parse("2026-12-01"), "new", now);

        Instant interestCutoff = now.minus(180, ChronoUnit.DAYS);
        LocalDate visitCutoff = LocalDate.parse("2026-12-10").minusDays(400);

        assertEquals(1, repository.deleteInterestBefore(interestCutoff));
        assertEquals(0, repository.deleteInterestBefore(interestCutoff));
        assertEquals(1, repository.deleteVisitsBefore(visitCutoff));
        assertEquals(0, repository.deleteVisitsBefore(visitCutoff));
        assertEquals(1, interestRows());
        assertEquals(1, jdbc.queryForObject("select count(*) from playground_visit_day", Long.class));
    }

    private <T> List<T> runConcurrently(int threads, java.util.function.IntFunction<T> task) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<T>> futures = new ArrayList<>();
        for (int i = 0; i < threads; i++) {
            int n = i;
            futures.add(pool.submit(() -> {
                start.await();
                return task.apply(n);
            }));
        }
        start.countDown();
        List<T> results = new ArrayList<>();
        for (Future<T> future : futures) {
            results.add(future.get());
        }
        pool.shutdown();
        return results;
    }
}
