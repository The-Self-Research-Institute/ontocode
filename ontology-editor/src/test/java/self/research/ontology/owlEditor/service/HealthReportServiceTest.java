package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import self.research.ontology.common.admission.WorkKind;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.Duration;
import java.util.ArrayDeque;
import java.util.List;
import java.util.Optional;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class HealthReportServiceTest {
    private final ProjectMetadataService metadata = mock(ProjectMetadataService.class);
    private final ProjectImportService imports = mock(ProjectImportService.class);
    private final OntologyValidationService validator = mock(OntologyValidationService.class);
    private final HeavyWorkAdmission admission = mock(HeavyWorkAdmission.class);
    private final ArrayDeque<Runnable> tasks = new ArrayDeque<>();
    private final TestClock clock = new TestClock();
    private final HealthReportService reports =
            new HealthReportService(metadata, imports, validator, admission, tasks::add, clock, null);

    @BeforeEach
    void ready() {
        when(metadata.readHealthSavedState(anyString()))
                .thenReturn(Optional.of(new ProjectMetadataService.HealthSavedState("COMPLETED", 7L, null)));
        when(admission.admit(anyString(), eq(WorkKind.SPARQL_QUERY), anyLong())).thenReturn(HeavyWorkAdmission.Hold.NONE);
        when(validator.inspectSavedGraph(anyString(), anyInt(), anyLong(), anyInt())).thenReturn(scan(List.of(), "COMPLETE"));
    }

    @Test
    void lookupNeverAdmitsAndSameRevisionReusesPendingAndCompletedReport() {
        assertCode("REPORT_NOT_FOUND", () -> reports.latest("one"));
        verifyNoInteractions(admission, validator);
        var first = reports.start("one", "viewer", false);
        assertEquals(HealthReportService.Status.PENDING, first.status());
        assertEquals("SAVED", first.scope());
        assertEquals(first.reportId(), reports.latest("one").reportId());
        assertEquals(first.reportId(), reports.start("one", "another", false).reportId());
        assertCode("REPORT_NOT_FOUND", () -> reports.read("two", first.reportId(), null, 50, null));

        tasks.remove().run();
        var complete = reports.latest("one");
        assertEquals(HealthReportService.Status.COMPLETE, complete.status());
        assertEquals(Integer.valueOf(0), complete.totalIssues());
        assertEquals(clock.instant(), complete.checkedAt());
        assertEquals(first.reportId(), reports.start("one", "viewer", false).reportId());
        verify(admission).admit("viewer", WorkKind.SPARQL_QUERY, 8L * 1024 * 1024);
        verifyNoMoreInteractions(admission);
        verify(validator).inspectSavedGraph(eq("one"), anyInt(), anyLong(), anyInt());
    }

    @Test
    void pagesMoreThanOneHundredAndCarriesWholeReportTotals() {
        var findings = IntStream.range(0, 151)
                .mapToObj(i -> new OntologyValidationService.Finding(i < 121 ? "MISSING_LABEL" : "ISOLATED_CLASS",
                        "urn:entity:" + i, "CLASS", null, null, "Finding"))
                .toList();
        when(validator.inspectSavedGraph(anyString(), anyInt(), anyLong(), anyInt())).thenReturn(scan(findings, "COMPLETE"));
        var start = reports.start("one", "viewer", false);
        tasks.remove().run();

        var warnings = reports.read("one", start.reportId(), null, 100, HealthReportService.Severity.WARNING);
        assertEquals(100, warnings.issues().size());
        assertEquals(151, warnings.totalIssues());
        assertEquals(121, warnings.totalsBySeverity().get(HealthReportService.Severity.WARNING).count());
        assertEquals(30, warnings.totalsBySeverity().get(HealthReportService.Severity.INFO).count());
        assertCode("INVALID_CURSOR", () -> reports.read("one", start.reportId(), warnings.nextCursor(), 100, null));
        var tail = reports.read("one", start.reportId(), warnings.nextCursor(), 100, HealthReportService.Severity.WARNING);
        assertEquals(21, tail.issues().size());
        assertNull(tail.nextCursor());
        assertEquals(HealthReportService.Severity.WARNING, reports.latest("one").issues().getFirst().severity());
    }

    @Test
    void incompleteEmptyIsNotCleanAndReadsDoNotExtendRetention() {
        when(validator.inspectSavedGraph(anyString(), anyInt(), anyLong(), anyInt())).thenReturn(scan(List.of(), "UNAVAILABLE"));
        var start = reports.start("one", "viewer", false);
        tasks.remove().run();
        var report = reports.latest("one");
        assertEquals(HealthReportService.Status.INCOMPLETE, report.status());
        assertNull(report.totalIssues());
        assertFalse(report.totalsBySeverity().get(HealthReportService.Severity.WARNING).exact());
        assertEquals(List.of("IMPORT_RESOLUTION_UNVERIFIED"), report.incompleteReasons());

        clock.now = clock.now.plus(Duration.ofMinutes(29));
        assertEquals(start.reportId(), reports.latest("one").reportId());
        clock.now = clock.now.plus(Duration.ofMinutes(1));
        assertCode("REPORT_NOT_FOUND", () -> reports.latest("one"));
        assertCode("REPORT_NOT_FOUND", () -> reports.read("one", start.reportId(), null, 50, null));
        verify(admission).admit(anyString(), eq(WorkKind.SPARQL_QUERY), anyLong());
    }

    @Test
    void desktopLazyGraphAndActiveImportAreIndependentReadinessStates() {
        when(imports.isFusekiSyncPending("one")).thenReturn(true);
        assertCode("SAVED_GRAPH_NOT_READY", () -> reports.start("one", "viewer", false));
        assertCode("REPORT_NOT_FOUND", () -> reports.latest("one"));
        when(imports.isImportActiveOrQueued("one")).thenReturn(true);
        assertCode("IMPORT_NOT_READY", () -> reports.start("one", "viewer", false));
        verifyNoInteractions(admission, validator);
    }

    @Test
    void reimportDuringScanSuppressesResultsForTheOldRevision() {
        when(validator.inspectSavedGraph(anyString(), anyInt(), anyLong(), anyInt())).thenAnswer(call -> {
            when(imports.isImportActiveOrQueued("one")).thenReturn(true);
            return scan(List.of(), "COMPLETE");
        });
        var first = reports.start("one", "viewer", false);
        tasks.remove().run();
        assertCode("STALE_REPORT", () -> reports.read("one", first.reportId(), null, 50, null));
        assertCode("REPORT_NOT_FOUND", () -> reports.latest("one"));

        when(imports.isImportActiveOrQueued("one")).thenReturn(false);
        when(metadata.readHealthSavedState("one"))
                .thenReturn(Optional.of(new ProjectMetadataService.HealthSavedState("COMPLETED", 8L, null)));
        assertCode("REPORT_NOT_FOUND", () -> reports.latest("one"));
        assertNotEquals(first.reportId(), reports.start("one", "viewer", false).reportId());
    }

    @Test
    void scanDiscardsDraftContextAndRestoresItAfterwards() {
        when(validator.inspectSavedGraph(anyString(), anyInt(), anyLong(), anyInt())).thenAnswer(call -> {
            assertFalse(SparqlQueryContext.wantsDraft());
            assertNull(SparqlQueryContext.getUserId());
            return scan(List.of(), "COMPLETE");
        });
        SparqlQueryContext.setUserId("viewer");
        SparqlQueryContext.setWantsDraft(true);
        try {
            reports.start("one", "viewer", false);
            tasks.remove().run();
            assertEquals("viewer", SparqlQueryContext.getUserId());
            assertTrue(SparqlQueryContext.wantsDraft());
        } finally {
            SparqlQueryContext.clear();
        }
    }

    @Test
    void desktopReadsOnlySavedFileAndDoesNotRequireOrStartLazySync(
            @org.junit.jupiter.api.io.TempDir java.nio.file.Path directory) throws Exception {
        var storage = mock(StorageManager.class);
        var validation = new OntologyValidationService(mock(SparqlDatasetService.class));
        var desktop = new DesktopSavedHealthGraph(storage, validation);
        var local = new HealthReportService(metadata, imports, validator, admission,
                tasks::add, clock, desktop);
        when(imports.isFusekiSyncPending("one")).thenReturn(true);
        when(storage.findCurrentOntology("one")).thenReturn(Optional.empty());
        assertCode("SAVED_GRAPH_NOT_READY", () -> local.start("one", "viewer", false));
        assertCode("REPORT_NOT_FOUND", () -> local.latest("one"));
        verifyNoInteractions(admission);

        var saved = directory.resolve("ontology.current.ttl");
        java.nio.file.Files.writeString(saved, """
                @prefix owl: <http://www.w3.org/2002/07/owl#> .
                <urn:class:saved> a owl:Class .
                """);
        var draft = directory.resolve("ontology.draft.ttl");
        java.nio.file.Files.writeString(draft, """
                @prefix owl: <http://www.w3.org/2002/07/owl#> .
                <urn:class:draft> a owl:Class .
                """);
        when(storage.findCurrentOntology("one")).thenReturn(Optional.of(saved));
        var start = local.start("one", "viewer", false);
        tasks.remove().run();
        var report = local.latest("one");
        assertEquals(HealthReportService.Status.COMPLETE, report.status(), report.incompleteReasons().toString());
        assertFalse(report.issues().isEmpty());
        assertTrue(report.issues().stream().allMatch(issue ->
                issue.navigationTarget().entityIri().equals("urn:class:saved")));
        verify(storage, never()).findWorkingOntology(anyString());
        verify(imports, never()).syncProjectToFuseki(anyString());
        verify(admission).admit("viewer", WorkKind.SPARQL_QUERY, 64L * 1024 * 1024);
        verifyNoMoreInteractions(admission);

        java.nio.file.Files.writeString(saved, "# new saved version");
        assertCode("REPORT_NOT_FOUND", () -> local.latest("one"));
        assertCode("STALE_REPORT", () -> local.read("one", start.reportId(), null, 50, null));
    }

    @Test
    void simultaneousStartsShareOneAdmissionAndOneWorker() throws Exception {
        try (var executor = java.util.concurrent.Executors.newFixedThreadPool(2)) {
            var released = new java.util.concurrent.CountDownLatch(1);
            java.util.concurrent.Callable<String> start = () -> {
                released.await();
                return reports.start("one", "viewer", false).reportId();
            };
            var first = executor.submit(start);
            var second = executor.submit(start);
            released.countDown();
            assertEquals(first.get(5, java.util.concurrent.TimeUnit.SECONDS),
                    second.get(5, java.util.concurrent.TimeUnit.SECONDS));
            assertEquals(1, tasks.size());
            verify(admission).admit("viewer", WorkKind.SPARQL_QUERY, 8L * 1024 * 1024);
        }
    }

    @Test
    void olderMetadataWithoutAStatusDoesNotAdmitWork() {
        when(metadata.readHealthSavedState("one"))
                .thenReturn(Optional.of(new ProjectMetadataService.HealthSavedState(null, 7L, null)));
        assertCode("IMPORT_NOT_READY", () -> reports.start("one", "viewer", false));
        assertCode("REPORT_NOT_FOUND", () -> reports.latest("one"));
        verifyNoInteractions(admission);
    }

    @Test
    void aLabelFixNamesItsEntityAndAFixedReportIsNoLongerCurrent() {
        when(validator.inspectSavedGraph(anyString(), anyInt(), anyLong(), anyInt())).thenReturn(scan(List.of(
                new OntologyValidationService.Finding("MISSING_LABEL", "urn:entity:a", "CLASS", null, null, "No label")),
                "COMPLETE"));
        var start = reports.start("one", "viewer", false);
        tasks.remove().run();
        var issue = reports.latest("one").issues().stream().filter(HealthReportService.Issue::fixAvailable)
                .findFirst().orElseThrow();

        var fix = reports.labelFix("one", start.reportId(), issue.id(), "viewer", false);
        assertEquals("urn:entity:a", fix.entityIri());
        assertEquals("7", fix.revision());
        assertCode("REPORT_NOT_FOUND", () -> reports.labelFix("one", start.reportId(), "other", "viewer", false));
        assertEquals("7", reports.revisionAfterFix("one", "viewer", false, "prior"));

        reports.markFixed(start.reportId());
        reports.markFixed("unknown");
        assertCode("STALE_REPORT", () -> reports.read("one", start.reportId(), null, 50, null));
        when(imports.isImportActiveOrQueued("one")).thenReturn(true);
        assertEquals("prior", reports.revisionAfterFix("one", "viewer", false, "prior"));
        assertCode("REPORT_NOT_FOUND", () -> reports.latest("one"));
    }

    @Test
    void pageSizesOutsideOneToOneHundredAreRefused() {
        var start = reports.start("one", "viewer", false);
        tasks.remove().run();
        assertCode("INVALID_PAGE_SIZE", () -> reports.read("one", start.reportId(), null, 0, null));
        assertCode("INVALID_PAGE_SIZE", () -> reports.read("one", start.reportId(), null, 101, null));
    }

    @Test
    void librarySummariesListOnlyRequestedProjectsWithACurrentSavedReport() {
        for (String project : List.of("one", "two", "three")) {
            reports.start(project, "viewer", false);
            tasks.remove().run();
        }
        reports.markFixed(reports.latest("three").reportId());

        assertEquals(List.of("one"), reports.retainedSavedProjects(java.util.Set.of("one", "three", "four")));
    }

    @Test
    void theOldestFinishedReportMakesRoomWhenTwentyFourAreKept() {
        for (int i = 0; i < 25; i++) {
            reports.start("p" + i, "viewer", false);
            tasks.remove().run();
        }
        assertCode("REPORT_NOT_FOUND", () -> reports.latest("p0"));
        assertEquals(HealthReportService.Status.COMPLETE, reports.latest("p24").status());
    }

    @Test
    void aFullWorkerQueueAnswersBusyAndReleasesItsReservation() {
        var hold = mock(HeavyWorkAdmission.Hold.class);
        when(admission.admit(anyString(), eq(WorkKind.SPARQL_QUERY), anyLong())).thenReturn(hold);
        var busy = new HealthReportService(metadata, imports, validator, admission, task -> {
            throw new java.util.concurrent.RejectedExecutionException("full");
        }, clock, null);
        var error = assertThrows(HealthReportService.ReportError.class, () -> busy.start("one", "viewer", false));
        assertEquals(429, error.httpStatus());
        assertEquals("HEALTH_REPORT_BUSY", error.code());
        assertCode("REPORT_NOT_FOUND", () -> busy.latest("one"));

        var broken = new HealthReportService(metadata, imports, validator, admission, task -> {
            throw new IllegalStateException("executor gone");
        }, clock, null);
        assertThrows(IllegalStateException.class, () -> broken.start("one", "viewer", false));
        verify(hold, times(2)).close();
    }

    private static OntologyValidationService.HealthFindings scan(List<OntologyValidationService.Finding> issues,
                                                                 String status) {
        return new OntologyValidationService.HealthFindings(issues,
                List.of(new HealthReportService.CheckResult("IMPORT_RESOLUTION", status,
                        status.equals("COMPLETE") ? null : "IMPORT_RESOLUTION_UNVERIFIED")));
    }

    private static void assertCode(String expected, Runnable action) {
        assertEquals(expected, assertThrows(HealthReportService.ReportError.class, action::run).code());
    }

    private static final class TestClock extends Clock {
        private Instant now = Instant.parse("2026-12-05T12:00:00Z");

        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return Clock.fixed(now, zone); }
        @Override public Instant instant() { return now; }
    }
}
