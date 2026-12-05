package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import self.research.ontology.owlEditor.service.HealthReportService.Issue;
import self.research.ontology.owlEditor.service.HealthReportService.Key;
import self.research.ontology.owlEditor.service.HealthReportService.Page;
import self.research.ontology.owlEditor.service.HealthReportService.ReportError;
import self.research.ontology.owlEditor.service.HealthReportService.Result;
import self.research.ontology.owlEditor.service.HealthReportService.Scope;
import self.research.ontology.owlEditor.service.HealthReportService.Severity;
import self.research.ontology.owlEditor.service.HealthReportService.Status;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class HealthSavedSummariesTest {
    private static final Instant CHECKED = Instant.parse("2026-12-05T10:00:00Z");
    private final HealthReportService reports = mock(HealthReportService.class);
    private final HealthSummaryCache cache = new HealthSummaryCache();
    private final HealthSavedSummaries summaries = new HealthSavedSummaries(reports, cache);

    @Test
    void keepsASummaryAfterTheFullReportIsGoneUntilTheSavedVersionChanges() {
        cache.finished(run("p1", "7", Status.COMPLETE, List.of(issue(Severity.WARNING), issue(Severity.WARNING),
                issue(Severity.INFO), issue(Severity.ERROR))));
        when(reports.retainedSavedProjects(Set.of("p1", "p2"))).thenReturn(List.of());
        when(reports.latest("p1")).thenThrow(notFound());
        when(reports.savedKey("p1")).thenReturn(key("p1", "7"));

        assertEquals(List.of("p1"), summaries.candidates(Set.of("p1", "p2")));
        var kept = summaries.latest("p1").orElseThrow();
        assertEquals(List.of(2, 1, 1), List.of(kept.warnings(), kept.info(), kept.errors()));
        assertTrue(kept.exact());
        assertEquals(CHECKED, kept.checkedAt());
        assertTrue(summaries.upToDate("p1"));

        when(reports.savedKey("p1")).thenReturn(key("p1", "8"));
        assertTrue(summaries.latest("p1").isEmpty());
        assertFalse(cache.has("p1"));
        assertFalse(summaries.upToDate("p1"));
    }

    @Test
    void prefersTheRetainedReportAndTreatsUnfinishedOrUnreadyFilesAsNotUpToDate() {
        cache.finished(run("p1", "7", Status.COMPLETE, List.of()));
        when(reports.latest("p1")).thenReturn(new Page("live", "SAVED", "7", Status.INCOMPLETE, List.of(), null, 3,
                Map.of(Severity.WARNING, new HealthReportService.Total(3, false)), List.of(), CHECKED, List.of(), null));
        var live = summaries.latest("p1").orElseThrow();
        assertEquals("live", live.reportId());
        assertEquals(3, live.warnings());
        assertFalse(summaries.upToDate("p1"));

        when(reports.latest("p2")).thenThrow(notFound());
        when(reports.savedKey("p2")).thenThrow(new ReportError(409, "IMPORT_NOT_READY", "NOT_READY", "not ready", 3));
        assertTrue(summaries.latest("p2").isEmpty());
        assertFalse(summaries.upToDate("p2"));
    }

    @Test
    void ignoresDraftAndStaleRunsAndKeepsAtMostTenThousandFiles() {
        var draft = new HealthReportService.Run(new Key("d", "1", null, Scope.DRAFT, "u1", null));
        draft.result = new Result(Status.COMPLETE, List.of(), List.of(), CHECKED, CHECKED, false);
        cache.finished(draft);
        var stale = new HealthReportService.Run(key("s", "1"));
        stale.result = new Result(Status.FAILED, List.of(), List.of(), null, CHECKED, true);
        cache.finished(stale);
        assertEquals(0, cache.size());

        IntStream.range(0, HealthSummaryCache.MAX_ENTRIES + 5)
                .forEach(i -> cache.finished(run("p" + i, "1", Status.COMPLETE, List.of())));
        assertEquals(HealthSummaryCache.MAX_ENTRIES, cache.size());
        assertFalse(cache.has("p0"));
        assertTrue(cache.has("p" + (HealthSummaryCache.MAX_ENTRIES + 4)));
    }

    private static HealthReportService.Run run(String project, String revision, Status status, List<Issue> issues) {
        var run = new HealthReportService.Run(key(project, revision));
        run.result = new Result(status, issues, List.of(), CHECKED, CHECKED, false);
        return run;
    }

    private static Key key(String project, String revision) {
        return new Key(project, revision, null, Scope.SAVED, null, null);
    }

    private static Issue issue(Severity severity) {
        return new Issue("i" + severity, "MISSING_LABEL", severity, "m", null, null, false);
    }

    private static ReportError notFound() {
        return new ReportError(404, "REPORT_NOT_FOUND", "UNAVAILABLE", "none", null);
    }
}
