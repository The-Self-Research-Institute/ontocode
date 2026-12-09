package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import self.research.ontology.owlEditor.service.HealthBatchQueue.BatchState;
import self.research.ontology.owlEditor.service.HealthBatchQueue.ItemState;
import self.research.ontology.owlEditor.service.HealthReportService.Page;
import self.research.ontology.owlEditor.service.HealthReportService.ReportError;
import self.research.ontology.owlEditor.service.HealthReportService.Status;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class HealthBatchQueueTest {
    private final HealthReportService reports = mock(HealthReportService.class);
    private final HealthSavedSummaries summaries = mock(HealthSavedSummaries.class);
    private final MutableClock clock = new MutableClock();
    private final HealthBatchQueue queue = new HealthBatchQueue(reports, summaries, clock);

    @Test
    void thePickedChecksReachEachFilesRunAndTheGiveUpFollowsTheRunLimit() {
        var picked = List.of("SUBCLASS_CYCLE", "MISSING_LABEL");
        when(reports.start("a", "u1", true, picked)).thenReturn(page(Status.COMPLETE));
        queue.start("u1", List.of("a"), id -> true, picked);
        queue.tick();
        verify(reports).start("a", "u1", true, picked);
        assertEquals(Duration.ofSeconds(Limit.HEALTH_RUN_SECONDS.value()).plusMinutes(3), HealthBatchQueue.checkGiveUp());
    }

    @Test
    void checksOneFileAtATimeAndSkipsFilesThatAreAlreadyUpToDate() {
        when(summaries.upToDate("fresh")).thenReturn(true);
        when(reports.start(anyString(), eq("u1"), eq(true), isNull())).thenReturn(page(Status.RUNNING));
        when(reports.latest(anyString())).thenReturn(page(Status.RUNNING));

        queue.start("u1", List.of("a", "fresh", "b"), id -> true, null);
        queue.tick();
        assertEquals(List.of(ItemState.CHECKING, ItemState.WAITING, ItemState.WAITING), states("u1"));
        verify(reports).start("a", "u1", true, null);
        verify(reports, never()).start(eq("b"), anyString(), anyBoolean(), any());

        when(reports.latest("a")).thenReturn(page(Status.COMPLETE));
        queue.tick();
        assertEquals(List.of(ItemState.DONE, ItemState.SKIPPED, ItemState.CHECKING), states("u1"));
        assertEquals("UP_TO_DATE", queue.current("u1").orElseThrow().items().get(1).reason());
        verify(reports, never()).start(eq("fresh"), anyString(), anyBoolean(), any());

        when(reports.latest("b")).thenReturn(page(Status.INCOMPLETE));
        queue.tick();
        var done = queue.current("u1").orElseThrow();
        assertEquals(BatchState.FINISHED, done.state());
        assertEquals("INCOMPLETE", done.items().get(2).reason());
    }

    @Test
    void skipsFilesWithoutAccessOrNotReadyAndKeepsGoing() {
        when(reports.start("importing", "u1", true, null))
                .thenThrow(new ReportError(409, "IMPORT_NOT_READY", "NOT_READY", "not ready", 3));
        when(reports.start("ok", "u1", true, null)).thenReturn(page(Status.COMPLETE));

        queue.start("u1", List.of("secret", "importing", "ok"), id -> !id.equals("secret"), null);
        queue.tick();
        var progress = queue.current("u1").orElseThrow();
        assertEquals(BatchState.FINISHED, progress.state());
        assertEquals(List.of("NO_ACCESS", "NOT_READY"), progress.items().subList(0, 2).stream().map(HealthBatchQueue.Item::reason).toList());
        assertEquals(ItemState.DONE, progress.items().get(2).state());
        verify(reports, never()).start(eq("secret"), anyString(), anyBoolean(), any());
    }

    @Test
    void waitsAndRetriesWhenTheCheckerIsBusyThenGivesUpAfterTenMinutes() {
        var busy = new ReportError(429, "HEALTH_REPORT_BUSY", "BUSY", "busy", 3);
        when(reports.start("a", "u1", true, null)).thenThrow(busy).thenReturn(page(Status.COMPLETE));
        queue.start("u1", List.of("a"), id -> true, null);

        queue.tick();
        assertEquals(List.of(ItemState.WAITING), states("u1"));
        clock.advance(Duration.ofSeconds(1));
        queue.tick();
        verify(reports, times(1)).start("a", "u1", true, null);
        clock.advance(Duration.ofSeconds(3));
        queue.tick();
        assertEquals(List.of(ItemState.DONE), states("u1"));

        when(reports.start("b", "u2", true, null)).thenThrow(new BusyException(null, "busy", 2_000));
        queue.start("u2", List.of("b"), id -> true, null);
        for (int i = 0; i < 400 && queue.current("u2").orElseThrow().state() != BatchState.FINISHED; i++) {
            queue.tick();
            clock.advance(Duration.ofSeconds(2));
        }
        var gaveUp = queue.current("u2").orElseThrow();
        assertEquals(BatchState.FINISHED, gaveUp.state());
        assertEquals("BUSY", gaveUp.items().get(0).reason());
    }

    @Test
    void refusesASecondRunEmptyOrOversizedListsAndLetsTwoRunAtOnce() {
        when(reports.start(anyString(), anyString(), eq(true), isNull())).thenReturn(page(Status.RUNNING));
        when(reports.latest(anyString())).thenReturn(page(Status.RUNNING));
        queue.start("u1", List.of("a"), id -> true, null);
        assertEquals(409, assertThrows(HealthBatchQueue.BatchError.class,
                () -> queue.start("u1", List.of("b"), id -> true, null)).httpStatus());
        assertEquals("NO_PROJECTS", assertThrows(HealthBatchQueue.BatchError.class,
                () -> queue.start("u9", List.of(), id -> true, null)).code());
        var tooMany = IntStream.range(0, 51).mapToObj(i -> "p" + i).toList();
        assertEquals("TOO_MANY_PROJECTS", assertThrows(HealthBatchQueue.BatchError.class,
                () -> queue.start("u9", tooMany, id -> true, null)).code());

        queue.start("u2", List.of("b"), id -> true, null);
        var third = queue.start("u3", List.of("c"), id -> true, null);
        queue.tick();
        assertEquals(BatchState.RUNNING, queue.current("u2").orElseThrow().state());
        assertEquals(BatchState.WAITING, queue.current("u3").orElseThrow().state());
        assertEquals(2, queue.current("u3").orElseThrow().batchesAhead());
        assertEquals(2, third.batchesAhead());
        verify(reports, never()).start(eq("c"), anyString(), anyBoolean(), any());
    }

    @Test
    void stopLetsTheRunningFileFinishAndStartsNoMore() {
        when(reports.start(anyString(), eq("u1"), eq(true), isNull())).thenReturn(page(Status.RUNNING));
        when(reports.latest("a")).thenReturn(page(Status.RUNNING));
        queue.start("u1", List.of("a", "b"), id -> true, null);
        queue.tick();
        assertEquals(BatchState.STOPPING, queue.stop("u1").orElseThrow().state());
        queue.tick();
        assertEquals(List.of(ItemState.CHECKING, ItemState.WAITING), states("u1"));

        when(reports.latest("a")).thenReturn(page(Status.COMPLETE));
        queue.tick();
        var stopped = queue.current("u1").orElseThrow();
        assertEquals(BatchState.STOPPED, stopped.state());
        assertEquals(List.of(ItemState.DONE, ItemState.SKIPPED), states("u1"));
        assertEquals("STOPPED", stopped.items().get(1).reason());
        verify(reports, never()).start(eq("b"), anyString(), anyBoolean(), any());

        queue.start("u2", List.of("x"), id -> true, null);
        assertEquals(BatchState.STOPPED, queue.stop("u2").orElseThrow().state());
    }

    @Test
    void marksAFileFailedWhenItsReportDisappearsOrRunsTooLongAndForgetsOldRuns() {
        when(reports.start(anyString(), eq("u1"), eq(true), isNull())).thenReturn(page(Status.RUNNING));
        when(reports.latest("gone")).thenThrow(new ReportError(404, "REPORT_NOT_FOUND", "UNAVAILABLE", "gone", null));
        when(reports.latest("slow")).thenReturn(page(Status.RUNNING));
        queue.start("u1", List.of("gone", "slow"), id -> true, null);
        queue.tick();
        queue.tick();
        assertEquals("CHANGED", queue.current("u1").orElseThrow().items().get(0).reason());
        clock.advance(HealthBatchQueue.checkGiveUp());
        queue.tick();
        assertEquals("TIMED_OUT", queue.current("u1").orElseThrow().items().get(1).reason());
        queue.tick();
        assertEquals(BatchState.FINISHED, queue.current("u1").orElseThrow().state());

        clock.advance(HealthBatchQueue.RETENTION);
        assertTrue(queue.current("u1").isEmpty());
    }

    private List<ItemState> states(String user) {
        return queue.current(user).orElseThrow().items().stream().map(HealthBatchQueue.Item::state).toList();
    }

    private static Page page(Status status) {
        return new Page("r", "SAVED", "7", status, List.of(), null, 0, Map.of(), List.of(), null, List.of(), null);
    }

    private static final class MutableClock extends Clock {
        private Instant now = Instant.parse("2026-12-05T10:00:00Z");

        void advance(Duration duration) {
            now = now.plus(duration);
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return now;
        }
    }
}
