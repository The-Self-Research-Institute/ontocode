package self.research.ontology.reasoner.service;

import org.junit.jupiter.api.Test;
import org.semanticweb.owlapi.io.StringDocumentSource;
import org.semanticweb.owlapi.model.OWLOntology;
import self.research.ontology.common.owl.OntologyImports;
import self.research.ontology.reasoner.model.ReasoningJob;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.when;

class ProfileCheckJobTest {

    private static final String HEAD = "Prefix(:=<http://example.org/p#>)\nOntology(<http://example.org/p>\n";

    private static OWLOntology ontology(String axioms) throws Exception {
        return OntologyImports.manager().loadOntologyFromOntologyDocument(new StringDocumentSource(HEAD + axioms + "\n)"));
    }

    private static OntologySessionService sessions(OWLOntology ontology, long revision) {
        OntologySessionService sessions = mock(OntologySessionService.class);
        when(sessions.currentRevision("P1")).thenReturn(revision);
        when(sessions.loadForParse(any(), any(), anyLong())).thenReturn(ontology);
        return sessions;
    }

    private static ReasoningJob job(String owner, List<String> profiles) {
        return ReasoningJob.builder()
                .jobId("job-1")
                .jobType(ReasoningJob.JobType.PROFILE_CHECK)
                .projectId("P1")
                .ownerEmail(owner)
                .params(profiles == null ? null : Map.of("profiles", profiles))
                .build();
    }

    @Test
    @SuppressWarnings("unchecked")
    void savedCheckReportsEveryProfileAndTheRevision() throws Exception {
        OntologySessionService sessions = sessions(ontology("Declaration(Class(:A))"), 7L);

        Map<String, Object> result = new ReasoningJobExecutor(sessions,
                new ReasoningSnapshotService(sessions, ReasoningSnapshotStore.disabled(), 6, 120, 1.0))
                .execute(job(null, null));

        assertEquals("saved", result.get("scope"));
        assertEquals(7L, result.get("ontologyRevision"));
        assertEquals(Boolean.TRUE, result.get("complete"));
        assertEquals(4, ((List<Object>) result.get("profiles")).size());
        verify(sessions).loadForParse("P1", null, 5_000_000L);
    }

    @Test
    void draftCheckLoadsTheOwnersDraftAndOmitsTheSavedRevision() throws Exception {
        OntologySessionService sessions = sessions(ontology("Declaration(Class(:A))"), 7L);

        Map<String, Object> result = new ProfileCheckJob(sessions).run(job("owner@example.com", List.of("EL")));

        assertEquals("draft", result.get("scope"));
        assertNull(result.get("ontologyRevision"));
        verify(sessions).loadForParse("P1", "owner@example.com", 5_000_000L);
    }

    @Test
    @SuppressWarnings("unchecked")
    void onlyTheRequestedProfilesAreChecked() throws Exception {
        OntologySessionService sessions = sessions(ontology("Declaration(Class(:A))"), -1L);

        Map<String, Object> result = new ProfileCheckJob(sessions).run(job(null, List.of("RL", "DL")));

        List<Map<String, Object>> profiles = (List<Map<String, Object>>) result.get("profiles");
        assertEquals(List.of("DL", "RL"), profiles.stream().map(p -> p.get("profile")).toList());
        assertFalse(result.containsKey("ontologyRevision"));
    }

    @Test
    void anUnknownProfileFailsTheJobWithoutLoadingAnything() throws Exception {
        OntologySessionService sessions = sessions(ontology(""), 1L);
        ReasoningJob bad = job(null, List.of("FULL"));

        org.junit.jupiter.api.Assertions.assertThrows(IllegalArgumentException.class,
                () -> new ProfileCheckJob(sessions).run(bad));
        verify(sessions, never()).loadForParse(any(), any(), anyLong());
    }

    @Test
    @SuppressWarnings("unchecked")
    void aViolationIsReportedAsViolatesWithAnEntity() throws Exception {
        OntologySessionService sessions = sessions(ontology(
                "Declaration(Class(:A))\nDeclaration(Class(:B))\nDeclaration(ObjectProperty(:p))\n"
                        + "SubClassOf(:A ObjectAllValuesFrom(:p :B))"), 3L);

        Map<String, Object> result = new ProfileCheckJob(sessions).run(job(null, List.of("EL", "RL")));

        List<Map<String, Object>> profiles = (List<Map<String, Object>>) result.get("profiles");
        assertEquals("violates", profiles.get(0).get("state"));
        assertEquals("conforms", profiles.get(1).get("state"));
        assertTrue(((List<Map<String, Object>>) profiles.get(0).get("violations")).get(0)
                .get("entityIri").toString().startsWith("http://example.org/p#"));
    }

    @Test
    void theLoadedOntologyIsReleasedAfterTheCheck() throws Exception {
        OWLOntology ontology = ontology("Declaration(Class(:A))");
        org.semanticweb.owlapi.model.OWLOntologyManager manager = ontology.getOWLOntologyManager();
        OntologySessionService sessions = sessions(ontology, 1L);

        new ProfileCheckJob(sessions).run(job(null, null));

        assertTrue(manager.getOntologies().isEmpty());
        verify(sessions, never()).openSession(any(), any(), any());
    }

    private static OntologySessionService revisions(OWLOntology ontology, long... sequence) {
        OntologySessionService sessions = mock(OntologySessionService.class);
        java.util.concurrent.atomic.AtomicInteger calls = new java.util.concurrent.atomic.AtomicInteger();
        when(sessions.currentRevision("P1")).thenAnswer(i -> sequence[Math.min(calls.getAndIncrement(), sequence.length - 1)]);
        when(sessions.loadForParse(any(), any(), anyLong())).thenReturn(ontology);
        return sessions;
    }

    @Test
    void theReportNamesTheRevisionThatWasLoadedEvenIfTheProjectChangesWhileChecking() throws Exception {
        OntologySessionService sessions = revisions(ontology("Declaration(Class(:A))"), 10L, 10L, 11L);

        Map<String, Object> result = new ProfileCheckJob(sessions).run(job(null, null));

        assertEquals(10L, result.get("ontologyRevision"));
        assertEquals(Boolean.FALSE, result.get("revisionCurrent"));
        assertEquals(Boolean.TRUE, result.get("complete"));
    }

    @Test
    void anUnchangedRevisionIsMarkedCurrent() throws Exception {
        OntologySessionService sessions = revisions(ontology("Declaration(Class(:A))"), 10L, 10L, 10L);

        Map<String, Object> result = new ProfileCheckJob(sessions).run(job(null, null));

        assertEquals(10L, result.get("ontologyRevision"));
        assertEquals(Boolean.TRUE, result.get("revisionCurrent"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void aProjectEditedWhileItWasBeingReadHasNoRevisionAndNoFinalAnswer() throws Exception {
        OntologySessionService sessions = revisions(ontology("Declaration(Class(:A))"), 10L, 11L, 11L);

        Map<String, Object> result = new ProfileCheckJob(sessions).run(job(null, null));

        assertFalse(result.containsKey("ontologyRevision"));
        assertEquals(Boolean.FALSE, result.get("complete"));
        assertEquals(Boolean.FALSE, result.get("inputComplete"));
        assertTrue(result.get("incompleteReasons").toString().contains("edited while"));
        ((List<Map<String, Object>>) result.get("profiles")).forEach(p -> assertEquals("indeterminate", p.get("state")));
    }

    @Test
    void anUnavailableRevisionLeavesOutTheRevisionButStillGivesAFinalAnswer() throws Exception {
        OntologySessionService sessions = revisions(ontology("Declaration(Class(:A))"), -1L);

        Map<String, Object> result = new ProfileCheckJob(sessions).run(job(null, null));

        assertFalse(result.containsKey("ontologyRevision"));
        assertFalse(result.containsKey("revisionCurrent"));
        assertEquals(Boolean.TRUE, result.get("complete"));
    }

    @Test
    void aKnownRevisionBeforeButUnknownAfterLoadingIsNotLabelledAsTheCheckedVersion() throws Exception {
        OntologySessionService sessions = revisions(ontology("Declaration(Class(:A))"), 10L, -1L, -1L);

        Map<String, Object> result = new ProfileCheckJob(sessions).run(job(null, null));

        assertFalse(result.containsKey("ontologyRevision"));
        assertFalse(result.containsKey("revisionCurrent"));
    }

    @Test
    void anUnknownRevisionBeforeButKnownAfterLoadingIsNotLabelledAsTheCheckedVersion() throws Exception {
        OntologySessionService sessions = revisions(ontology("Declaration(Class(:A))"), -1L, 10L, 10L);

        Map<String, Object> result = new ProfileCheckJob(sessions).run(job(null, null));

        assertFalse(result.containsKey("ontologyRevision"));
        assertFalse(result.containsKey("revisionCurrent"));
    }

    @Test
    void aSmallSavedGraphDoesNotLetALargeDraftSkipTheStreamBudget() throws Exception {
        OntologySessionService sessions = sessions(ontology("Declaration(Class(:A))"), 1L);
        when(sessions.currentTripleCount("P1")).thenReturn(10L);
        when(sessions.loadForParse("P1", "owner@example.com", 5_000_000L))
                .thenThrow(new self.research.ontology.common.profile.TripleBudgetInputStream.Exceeded(5_000_000L));

        Map<String, Object> result = new ProfileCheckJob(sessions).run(job("owner@example.com", null));

        assertEquals("draft", result.get("scope"));
        assertEquals(Boolean.FALSE, result.get("inputComplete"));
        assertTrue(result.get("incompleteReasons").toString().contains("counted while reading"));
    }

    @Test
    void aLargeSavedGraphDoesNotRefuseASmallDraft() throws Exception {
        OntologySessionService sessions = sessions(ontology("Declaration(Class(:A))"), 1L);
        when(sessions.currentTripleCount("P1")).thenReturn(50_000_000L);

        Map<String, Object> result = new ProfileCheckJob(sessions).run(job("owner@example.com", null));

        assertEquals(Boolean.TRUE, result.get("complete"));
        verify(sessions, never()).currentTripleCount(any());
    }

    @Test
    void aSavedGraphThatGrowsPastTheBudgetWhileReadingIsRefused() throws Exception {
        OntologySessionService sessions = sessions(ontology(""), 1L);
        when(sessions.currentTripleCount("P1")).thenReturn(10L);
        when(sessions.loadForParse("P1", null, 5_000_000L))
                .thenThrow(new self.research.ontology.common.profile.TripleBudgetInputStream.Exceeded(5_000_000L));

        Map<String, Object> result = new ProfileCheckJob(sessions).run(job(null, null));

        assertEquals(Boolean.FALSE, result.get("inputComplete"));
        assertFalse(result.containsKey("ontologyRevision"));
    }

    @Test
    void aDraftResultCarriesItsOwnerAndASavedResultDoesNot() throws Exception {
        assertEquals("owner@example.com", new ProfileCheckJob(sessions(ontology("Declaration(Class(:A))"), 1L))
                .run(job("owner@example.com", null)).get("privateOwner"));
        assertFalse(new ProfileCheckJob(sessions(ontology("Declaration(Class(:A))"), 1L)).run(job(null, null)).containsKey("privateOwner"));
    }

    @Test
    void aRefusedDraftResultStillCarriesItsOwner() throws Exception {
        OntologySessionService sessions = sessions(ontology(""), 1L);
        when(sessions.loadForParse("P1", "owner@example.com", 5_000_000L))
                .thenThrow(new self.research.ontology.common.profile.TripleBudgetInputStream.Exceeded(5_000_000L));

        assertEquals("owner@example.com", new ProfileCheckJob(sessions).run(job("owner@example.com", null)).get("privateOwner"));
    }

    @Test
    void aDraftCheckNamesTheDraftVersionItReadAndSaysWhetherItIsStillCurrent() throws Exception {
        OntologySessionService sessions = revisions(ontology("Declaration(Class(:A))"), 10L);
        when(sessions.currentDraftVersion("P1", "owner@example.com")).thenReturn("i:3.7", "i:3.7", "i:3.9");

        Map<String, Object> result = new ProfileCheckJob(sessions).run(job("owner@example.com", null));

        assertEquals("i:3.7", result.get("draftVersion"));
        assertEquals(false, result.get("revisionCurrent"));
        assertTrue((Boolean) result.get("complete"));
    }

    @Test
    void aDraftEditedWhileItWasBeingReadIsNotReportedAsAnExactVersion() throws Exception {
        OntologySessionService sessions = revisions(ontology("Declaration(Class(:A))"), 10L);
        when(sessions.currentDraftVersion("P1", "owner@example.com")).thenReturn("i:3.7", "i:3.8");

        Map<String, Object> result = new ProfileCheckJob(sessions).run(job("owner@example.com", null));

        assertFalse(result.containsKey("draftVersion"));
        assertFalse((Boolean) result.get("complete"));
        assertTrue(result.get("incompleteReasons").toString().contains("edited while"));
    }

    @Test
    void draftChecksNeverAskForTheSavedRevision() throws Exception {
        OntologySessionService sessions = revisions(ontology("Declaration(Class(:A))"), 10L);

        Map<String, Object> result = new ProfileCheckJob(sessions).run(job("owner@example.com", null));

        assertFalse(result.containsKey("revisionCurrent"));
        verify(sessions, never()).currentRevision(any());
    }

    @Test
    @SuppressWarnings("unchecked")
    void anOntologyOverTheTripleLimitIsRefusedBeforeAnythingIsLoaded() throws Exception {
        OntologySessionService sessions = sessions(ontology(""), 1L);
        when(sessions.currentTripleCount("P1")).thenReturn(5_000_001L);

        Map<String, Object> result = new ProfileCheckJob(sessions).run(job(null, null));

        verify(sessions, never()).loadForParse(any(), any(), anyLong());
        assertEquals(Boolean.FALSE, result.get("complete"));
        assertTrue(result.get("incompleteReasons").toString().contains("triples"));
        ((List<Map<String, Object>>) result.get("profiles")).forEach(p -> assertEquals("indeterminate", p.get("state")));
    }

    @Test
    void anUnreadableTripleCountIsRefusedBeforeLoading() throws Exception {
        OntologySessionService sessions = sessions(ontology(""), 1L);
        when(sessions.currentTripleCount("P1")).thenReturn(-1L);

        Map<String, Object> result = new ProfileCheckJob(sessions).run(job(null, null));

        verify(sessions, never()).loadForParse(any(), any(), anyLong());
        assertEquals(Boolean.FALSE, result.get("inputComplete"));
        assertTrue(result.get("incompleteReasons").toString().contains("size"));
    }

    @Test
    void lowFreeMemoryRefusesBeforeLoading() throws Exception {
        OntologySessionService sessions = sessions(ontology(""), 1L);
        System.setProperty("ontocode.profile.min-free-heap-ratio", "1.01");
        try {
            Map<String, Object> result = new ProfileCheckJob(sessions).run(job(null, null));

            verify(sessions, never()).loadForParse(any(), any(), anyLong());
            assertTrue(result.get("incompleteReasons").toString().contains("free memory"));
        } finally {
            System.clearProperty("ontocode.profile.min-free-heap-ratio");
        }
    }
}
