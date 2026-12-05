package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.impl.SimpleValueFactory;
import org.eclipse.rdf4j.model.vocabulary.OWL;
import org.eclipse.rdf4j.model.vocabulary.RDF;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.test.util.ReflectionTestUtils;
import self.research.ontology.owlEditor.model.DraftCopyStatus;
import self.research.ontology.owlEditor.model.DraftPullRequest;
import self.research.ontology.owlEditor.model.DraftSession;
import self.research.ontology.owlEditor.repository.DraftPullRequestRepository;
import self.research.ontology.owlEditor.repository.DraftSessionRepository;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.util.ArrayDeque;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class HealthScopedReportsTest {
    private final SailRepository repository = new SailRepository(new MemoryStore());
    private final DraftSessionRepository sessions = mock(DraftSessionRepository.class);
    private final DraftPullRequestRepository pullRequests = mock(DraftPullRequestRepository.class);
    private final OntologyVersionStamps stamps = mock(OntologyVersionStamps.class);
    private final StorageManager storage = mock(StorageManager.class);
    private final SparqlDatasetService dataset = mock(SparqlDatasetService.class);
    private final ProjectMetadataService metadata = mock(ProjectMetadataService.class);
    private final HeavyWorkAdmission admission = mock(HeavyWorkAdmission.class);
    private final ArrayDeque<Runnable> work = new ArrayDeque<>();
    private HealthReportService reports;

    @BeforeEach
    void setup(@TempDir Path directory) throws Exception {
        when(storage.projectDir("project")).thenReturn(directory);
        when(dataset.graphTarget("project")).thenReturn(new SparqlDatasetService.ProjectGraphTarget(repository, "urn:public"));
        when(dataset.getDraftGraphUri(eq("project"), anyString())).thenAnswer(call -> "urn:graph:" + call.getArgument(1));
        when(stamps.draftVersion(eq("project"), anyString())).thenReturn("v1");
        when(admission.admit(any(), any(), anyLong())).thenReturn(HeavyWorkAdmission.Hold.NONE);
        when(metadata.readHealthSavedState("project"))
                .thenReturn(Optional.of(new ProjectMetadataService.HealthSavedState("COMPLETED", 0L, null)));
        reports = new HealthReportService(metadata, mock(ProjectImportService.class),
                new OntologyValidationService(dataset), admission, work::add, Clock.systemUTC(), null);
        ReflectionTestUtils.setField(reports, "graphs", new HealthReportGraphs(sessions, pullRequests, stamps, storage, dataset));
        addClass("alice", "PrivateClass");
        addClass("pr-snapshot-first", "FrozenClass");
        addClass("public", "PublicClass");
        ready("alice", null);

        var pr = new DraftPullRequest();
        pr.setId("first");
        pr.setProjectId("project");
        pr.setSnapshotKey("pr-snapshot-first");
        when(pullRequests.findById("first")).thenReturn(Optional.of(pr));
        Files.writeString(directory.resolve("baseline.ttl"),
                "<urn:example:BaselineClass> a <http://www.w3.org/2002/07/owl#Class> .");
        ready("pr-snapshot-first", "baseline.ttl");
    }

    @AfterEach
    void close() {
        repository.shutDown();
    }

    @Test
    void draftReadsOnlyItsOwnGraphAndIdsCannotBeReadByOthers() {
        var ref = reports.startScoped("project", "alice", HealthReportService.Scope.DRAFT, null, false, null);
        work.remove().run();
        var current = reports.latestScoped("project", "alice", HealthReportService.Scope.DRAFT, null);
        assertTrue(current.issues().stream().allMatch(i -> i.navigationTarget().entityIri().endsWith("PrivateClass")));
        assertEquals(2, current.issues().size());
        assertTrue(reports.ids("project", "alice", HealthReportService.Scope.DRAFT, null, ref.reportId()).complete());
        assertCode("REPORT_NOT_FOUND", () -> reports.ids("project", "bob", HealthReportService.Scope.DRAFT, null, ref.reportId()));
        assertCode("REPORT_NOT_FOUND", () -> reports.read("project", ref.reportId(), null, 50, null, null));
        assertCode("DRAFT_NOT_READY", () -> reports.startScoped("project", "bob", HealthReportService.Scope.DRAFT, null, false, null));
        when(stamps.draftVersion("project", "alice")).thenReturn("v2");
        assertCode("STALE_REPORT", () -> reports.readScoped("project", "alice", HealthReportService.Scope.DRAFT,
                null, ref.reportId(), null, 50, null, null));
    }

    @Test
    void draftAndReviewReadsFilterByProblemType() {
        var draft = reports.startScoped("project", "alice", HealthReportService.Scope.DRAFT, null, false, null);
        work.remove().run();
        var draftPage = reports.latestScoped("project", "alice", HealthReportService.Scope.DRAFT, null);
        assertEquals(2, draftPage.groups().stream().mapToInt(HealthIssueOrder.Group::count).sum());
        for (var group : draftPage.groups()) {
            var only = reports.readScoped("project", "alice", HealthReportService.Scope.DRAFT, null,
                    draft.reportId(), null, 50, null, group.code());
            assertEquals(group.count(), only.issues().size());
            assertTrue(only.issues().stream().allMatch(i -> i.code().equals(group.code())));
        }

        var review = reports.startScoped("project", "reviewer", HealthReportService.Scope.PR, "first", false, null);
        work.remove().run();
        work.remove().run();
        var reviewPage = reports.readScoped("project", "reviewer", HealthReportService.Scope.PR, "first",
                review.reportId(), null, 50, null, null);
        var code = reviewPage.groups().getFirst().code();
        var filtered = reports.readScoped("project", "reviewer", HealthReportService.Scope.PR, "first",
                review.reportId(), null, 50, null, code);
        assertEquals(reviewPage.groups().getFirst().count(), filtered.issues().size());
        assertTrue(filtered.issues().stream().allMatch(i -> i.code().equals(code)));
        assertEquals(reviewPage.comparisonBaselineReportId(), filtered.comparisonBaselineReportId());
    }

    @Test
    void frozenReviewUsesDistinctBaselineAndDoesNotReadAuthorsLiveDraft() {
        var ref = reports.startScoped("project", "reviewer", HealthReportService.Scope.PR, "first", false, null);
        work.remove().run();
        work.remove().run();
        var snapshot = reports.readScoped("project", "reviewer", HealthReportService.Scope.PR, "first",
                ref.reportId(), null, 50, null, null);
        assertEquals(2, snapshot.issues().size());
        assertTrue(snapshot.issues().stream().allMatch(i -> !i.fixAvailable()
                && i.navigationTarget().entityIri().endsWith("FrozenClass")));
        var baseline = reports.readScoped("project", "reviewer", HealthReportService.Scope.PR, "first",
                snapshot.comparisonBaselineReportId(), null, 50, null, null);
        assertEquals(2, baseline.issues().size());
        assertTrue(baseline.issues().stream().allMatch(i -> i.navigationTarget().entityIri().endsWith("BaselineClass")));
        assertCode("REPORT_NOT_FOUND", () -> reports.readScoped("project", "reviewer", HealthReportService.Scope.PR,
                "other", ref.reportId(), null, 50, null, null));
        assertCode("PR_SNAPSHOT_UNAVAILABLE", () -> reports.startScoped("project", "reviewer",
                HealthReportService.Scope.PR, "missing", false, null));
        when(stamps.draftVersion("project", "pr-snapshot-first")).thenReturn("v2");
        assertCode("STALE_REPORT", () -> reports.readScoped("project", "reviewer", HealthReportService.Scope.PR,
                "first", ref.reportId(), null, 50, null, null));
    }

    @Test
    void savedScopeDiscoversPersistedPartitionsAndIgnoresOtherGraphs() {
        addClassToGraph("urn:public", "Base");
        addClassToGraph("urn:public/ns/namespace", "Partition");
        addClassToGraph("urn:public-other/ns/namespace", "OtherPartition");
        addClassToGraph("urn:public/import/separate", "ImportOnly");

        reports.start("project", "reviewer", false);
        work.remove().run();

        var page = reports.latest("project");
        assertEquals(HealthReportService.Status.COMPLETE, page.status(), page.checks().toString());
        assertEquals(java.util.Set.of("urn:example:Base", "urn:example:Partition"),
                page.issues().stream().map(i -> i.navigationTarget().entityIri()).collect(java.util.stream.Collectors.toSet()));
        verify(dataset, never()).resolveUserQueryScope(anyString());
    }

    @Test
    void unreadableSavedScopeFailsEveryCheckAndCanBeRetried() {
        var broken = mock(org.eclipse.rdf4j.repository.Repository.class);
        when(broken.getConnection()).thenThrow(new org.eclipse.rdf4j.repository.RepositoryException("Unavailable"));
        when(dataset.graphTarget("project")).thenReturn(new SparqlDatasetService.ProjectGraphTarget(broken, "urn:public"));
        var old = reports.start("project", "reviewer", false);
        work.remove().run();

        var page = reports.latest("project");
        assertEquals(HealthReportService.Status.FAILED, page.status());
        assertNull(page.totalIssues());
        assertTrue(page.checks().stream().allMatch(check -> check.status().equals("FAILED")));
        assertEquals(java.util.List.of(HealthReportGraphs.SCOPE_UNVERIFIED), page.incompleteReasons());
        assertFalse(reports.ids("project", "reviewer", HealthReportService.Scope.SAVED, null, old.reportId()).complete());

        when(dataset.graphTarget("project")).thenReturn(new SparqlDatasetService.ProjectGraphTarget(repository, "urn:public"));
        var retry = reports.start("project", "reviewer", true);
        work.remove().run();
        assertNotEquals(old.reportId(), retry.reportId());
        assertEquals(HealthReportService.Status.COMPLETE, reports.latest("project").status());
    }

    @Test
    void partitionCapCannotReturnACompleteBaseOnlyReport() {
        for (int i = 0; i < 129; i++) addClassToGraph("urn:public/ns/" + i, "Partition");
        reports.start("project", "reviewer", false);
        work.remove().run();

        var page = reports.latest("project");
        assertEquals(HealthReportService.Status.FAILED, page.status());
        assertEquals(java.util.List.of(HealthReportGraphs.SCOPE_UNVERIFIED), page.incompleteReasons());
    }

    @Test
    void savedReportUsesCurrentImportEvidenceAndInvalidatesOlderReportWhenEvidenceArrives() {
        var vf = SimpleValueFactory.getInstance();
        try (var conn = repository.getConnection()) {
            var ontology = vf.createIRI("urn:example:Ontology");
            for (String local : java.util.List.of("Loaded", "Failed")) {
                conn.add(ontology, OWL.IMPORTS, vf.createIRI("urn:example:" + local), vf.createIRI("urn:public"));
            }
        }
        var pending = reports.start("project", "reviewer", false);
        work.remove().run();
        var unchecked = reports.latest("project");
        assertEquals(HealthReportService.Status.COMPLETE, unchecked.status());
        assertEquals(java.util.Set.of("urn:example:Loaded", "urn:example:Failed"), unchecked.issues().stream()
                .filter(row -> "IMPORT_NOT_CHECKED".equals(row.code()))
                .map(row -> row.navigationTarget().importIri()).collect(java.util.stream.Collectors.toSet()));
        assertTrue(unchecked.issues().stream().filter(row -> "IMPORT_NOT_CHECKED".equals(row.code()))
                .allMatch(row -> row.severity() == HealthReportService.Severity.INFO));

        var evidence = new HealthImportEvidence(java.util.Set.of("urn:example:Loaded"),
                java.util.Set.of("urn:example:Failed", "urn:example:Undeclared"));
        when(metadata.readHealthSavedState("project"))
                .thenReturn(Optional.of(new ProjectMetadataService.HealthSavedState("COMPLETED", 0L, evidence)));
        assertCode("STALE_REPORT", () -> reports.read("project", pending.reportId(), null, 50, null, null));
        var latest = reports.start("project", "reviewer", false);
        work.remove().run();

        var page = reports.read("project", latest.reportId(), null, 50, null, null);
        assertEquals(HealthReportService.Status.COMPLETE, page.status(), page.checks().toString());
        assertEquals(java.util.List.of("urn:example:Failed"), page.issues().stream()
                .filter(row -> "BROKEN_IMPORT".equals(row.code())).map(row -> row.navigationTarget().importIri()).toList());
        assertTrue(page.issues().stream().noneMatch(row -> "IMPORT_NOT_CHECKED".equals(row.code())));
        assertTrue(reports.ids("project", "reviewer", HealthReportService.Scope.SAVED, null, latest.reportId()).complete());

        when(metadata.readHealthSavedState("project"))
                .thenReturn(Optional.of(new ProjectMetadataService.HealthSavedState("UPDATED", 1L, null)));
        assertCode("STALE_REPORT", () -> reports.read("project", latest.reportId(), null, 50, null, null));
    }

    private void ready(String user, String path) {
        var session = new DraftSession();
        session.setCopyStatus(DraftCopyStatus.READY);
        session.setBaselineSnapshotPath(path);
        when(sessions.findByProjectIdAndUserId("project", user)).thenReturn(Optional.of(session));
    }

    private void addClass(String user, String name) {
        addClassToGraph("urn:graph:" + user, name);
    }

    private void addClassToGraph(String graph, String name) {
        var vf = SimpleValueFactory.getInstance();
        try (var conn = repository.getConnection()) {
            conn.add(vf.createIRI("urn:example:" + name), RDF.TYPE, OWL.CLASS, vf.createIRI(graph));
        }
    }

    private static void assertCode(String code, Runnable action) {
        assertEquals(code, assertThrows(HealthReportService.ReportError.class, action::run).code());
    }
}
