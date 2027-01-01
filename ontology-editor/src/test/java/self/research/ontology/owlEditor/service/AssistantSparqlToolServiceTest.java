package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;
import org.springframework.test.util.ReflectionTestUtils;
import self.research.ontology.owlEditor.document.AssistantSessionDocument;
import self.research.ontology.owlEditor.document.AssistantSessionDocument.AssistantSessionStatus;
import self.research.ontology.owlEditor.service.SparqlDatasetService.CappedSparqlResult;

import java.time.Clock;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

class AssistantSparqlToolServiceTest {

    @Mock
    private AssistantSessionService sessionService;

    @Mock
    private SparqlDatasetService datasetService;

    @Mock
    private OntologyMetadataService ontologyMetadataService;

    private AssistantSparqlToolService toolService;
    private AssistantAdmissionLimiter limiter;

    @BeforeEach
    void setUp() {
        MockitoAnnotations.openMocks(this);
        limiter = new AssistantAdmissionLimiter(4, 2, 32, 30, 3, Clock.systemUTC());
        toolService = new AssistantSparqlToolService(sessionService, datasetService, new ProjectWriteLockRegistry(),
                limiter, ontologyMetadataService);
        ReflectionTestUtils.setField(toolService, "maxRows", 200);
        ReflectionTestUtils.setField(toolService, "maxBytes", 200000L);
        ReflectionTestUtils.setField(toolService, "timeoutSeconds", 15);
        when(sessionService.tryConsumeTokenBudget(anyString(), anyInt())).thenReturn(true);
        when(sessionService.isRevisionStale(any())).thenReturn(false);
        when(ontologyMetadataService.getPrefixes(anyString())).thenReturn(List.of());
        when(sessionService.currentBudgetSnapshot(anyString(), any()))
                .thenReturn(Optional.of(new AssistantSessionService.BudgetSnapshot(5, 7500)));
    }

    @Test
    void returnsRevisionStaleWhenProjectHasMovedOnAndNeverSpendsBudget() {
        when(sessionService.getActiveSession("s1", "u@x.com")).thenReturn(Optional.of(activeSession()));
        when(sessionService.isRevisionStale(any())).thenReturn(true);

        AssistantSparqlToolService.SparqlToolResult result =
                toolService.runSparql("s1", "u@x.com", "SELECT * WHERE { ?s ?p ?o }");

        assertFalse(result.isOk());
        assertEquals("REVISION_STALE", result.getErrorCode());
        org.mockito.Mockito.verify(sessionService, org.mockito.Mockito.never()).tryConsumeRetrievalAttempt(anyString());
    }

    @Test
    void revisionThatMovesDuringTheQueryDiscardsTheResultInsteadOfMislabelingIt() {
        when(sessionService.getActiveSession("s1", "u@x.com")).thenReturn(Optional.of(activeSession()));
        when(sessionService.tryConsumeRetrievalAttempt("s1")).thenReturn(true);
        when(sessionService.isRevisionStale(any())).thenReturn(false, true);
        when(datasetService.execSelectCapped(eq("proj-1"), anyString(), anyInt(), anyInt(), anyLong()))
                .thenReturn(new CappedSparqlResult(List.of("s"), List.of(Map.of("s", "a")), false, null));

        AssistantSparqlToolService.SparqlToolResult result =
                toolService.runSparql("s1", "u@x.com", "SELECT ?s WHERE { ?s ?p ?o }");

        assertFalse(result.isOk());
        assertEquals("REVISION_STALE", result.getErrorCode());
        org.mockito.Mockito.verify(sessionService, org.mockito.Mockito.never()).tryConsumeTokenBudget(anyString(), anyInt());
    }

    @Test
    void returnsSessionNotFoundWhenSessionMissing() {
        when(sessionService.getActiveSession("s1", "u@x.com")).thenReturn(Optional.empty());

        AssistantSparqlToolService.SparqlToolResult result = toolService.runSparql("s1", "u@x.com", "SELECT * WHERE { ?s ?p ?o }");

        assertFalse(result.isOk());
        assertEquals("SESSION_NOT_FOUND", result.getErrorCode());
    }

    @Test
    void rejectsNonSelectQueries() {
        when(sessionService.getActiveSession("s1", "u@x.com")).thenReturn(Optional.of(activeSession()));

        AssistantSparqlToolService.SparqlToolResult result =
                toolService.runSparql("s1", "u@x.com", "DELETE WHERE { ?s ?p ?o }");

        assertFalse(result.isOk());
        assertEquals("NOT_SELECT_ONLY", result.getErrorCode());
    }

    @Test
    void allowsSelectWithLeadingPrefixDeclarations() {
        when(sessionService.getActiveSession("s1", "u@x.com")).thenReturn(Optional.of(activeSession()));
        when(sessionService.tryConsumeRetrievalAttempt("s1")).thenReturn(true);
        when(datasetService.execSelectCapped(eq("proj-1"), anyString(), anyInt(), anyInt(), anyLong()))
                .thenReturn(new CappedSparqlResult(List.of("s"), List.of(), false, null));

        AssistantSparqlToolService.SparqlToolResult result = toolService.runSparql(
                "s1", "u@x.com", "PREFIX ex: <http://example.org/> SELECT ?s WHERE { ?s a ex:Thing }");

        assertTrue(result.isOk());
    }

    @Test
    void shortAddressesAreCheckedAndRunAgainstTheOntologyIri() {
        when(sessionService.getActiveSession("s1", "u@x.com")).thenReturn(Optional.of(activeSession()));
        when(sessionService.tryConsumeRetrievalAttempt("s1")).thenReturn(true);
        when(ontologyMetadataService.currentOntologyIri(eq("proj-1"), org.mockito.ArgumentMatchers.anyBoolean(), any()))
                .thenReturn("http://ontocode.org/project/other");
        when(ontologyMetadataService.getPrefixes(anyString()))
                .thenReturn(List.of(Map.of("prefix", "ex", "namespace", "http://no/"), Map.of("prefix", "q", "namespace", "http://q/")));
        when(datasetService.execAsk(eq("proj-1"), anyString())).thenReturn(true);
        when(datasetService.execSelectCapped(eq("proj-1"), anyString(), anyInt(), anyInt(), anyLong()))
                .thenReturn(new CappedSparqlResult(List.of("s"), List.of(), false, null));

        assertTrue(toolService.runSparql("s1", "u@x.com", "PREFIX ex: <#> SELECT ?s { ?s a <#Person> }").isOk());
        org.mockito.Mockito.verify(datasetService).execSelectCapped(eq("proj-1"), eq("PREFIX q: <http://q/>\n"
                + "BASE <http://ontocode.org/project/other> PREFIX ex: <#> SELECT ?s { ?s a <#Person> }"),
                anyInt(), anyInt(), anyLong());
        for (String query : List.of("SELECT ?s { GRAPH <> { ?s ?p ?o } }", "SELECT ?s FROM <> { ?s ?p ?o }",
                "SELECT ?s { SERVICE <x> { ?s ?p ?o } }")) {
            assertEquals("SCOPE_NOT_ALLOWED", toolService.runSparql("s1", "u@x.com", query).getErrorCode());
        }
    }

    @Test
    void returnsBudgetExhaustedWhenRetrievalAttemptFails() {
        when(sessionService.getActiveSession("s1", "u@x.com")).thenReturn(Optional.of(activeSession()));
        when(sessionService.tryConsumeRetrievalAttempt("s1")).thenReturn(false);

        AssistantSparqlToolService.SparqlToolResult result =
                toolService.runSparql("s1", "u@x.com", "SELECT * WHERE { ?s ?p ?o }");

        assertFalse(result.isOk());
        assertEquals("BUDGET_EXHAUSTED", result.getErrorCode());
    }

    @Test
    void returnsCappedRowsOnSuccessWhenUnderCap() {
        when(sessionService.getActiveSession("s1", "u@x.com")).thenReturn(Optional.of(activeSession()));
        when(sessionService.tryConsumeRetrievalAttempt("s1")).thenReturn(true);
        when(datasetService.execSelectCapped(eq("proj-1"), anyString(), anyInt(), anyInt(), anyLong()))
                .thenReturn(new CappedSparqlResult(List.of("s", "p"), List.of(Map.of("s", "a", "p", "b")), false, null));

        AssistantSparqlToolService.SparqlToolResult result =
                toolService.runSparql("s1", "u@x.com", "SELECT ?s ?p WHERE { ?s ?p ?o }");

        assertTrue(result.isOk());
        assertFalse(result.isTruncated());
        assertEquals(1, result.getRowCount());
        assertEquals(42L, result.getRevision());
        assertEquals(5, result.getRetrievalAttemptsRemaining());
        assertEquals(7500, result.getTokenBudgetRemaining());
    }

    @Test
    void leavesBudgetFieldsNullWhenTheSnapshotLookupComesUpEmpty() {
        when(sessionService.getActiveSession("s1", "u@x.com")).thenReturn(Optional.of(activeSession()));
        when(sessionService.tryConsumeRetrievalAttempt("s1")).thenReturn(true);
        when(sessionService.currentBudgetSnapshot(anyString(), any())).thenReturn(Optional.empty());
        when(datasetService.execSelectCapped(eq("proj-1"), anyString(), anyInt(), anyInt(), anyLong()))
                .thenReturn(new CappedSparqlResult(List.of("s"), List.of(), false, null));

        AssistantSparqlToolService.SparqlToolResult result =
                toolService.runSparql("s1", "u@x.com", "SELECT ?s WHERE { ?s ?p ?o }");

        assertTrue(result.isOk());
        assertEquals(null, result.getRetrievalAttemptsRemaining());
        assertEquals(null, result.getTokenBudgetRemaining());
    }

    @Test
    void returnsRowCapExceededErrorWhenRowCapHit() {
        when(sessionService.getActiveSession("s1", "u@x.com")).thenReturn(Optional.of(activeSession()));
        when(sessionService.tryConsumeRetrievalAttempt("s1")).thenReturn(true);
        when(datasetService.execSelectCapped(eq("proj-1"), anyString(), anyInt(), anyInt(), anyLong()))
                .thenReturn(new CappedSparqlResult(List.of("s"), List.of(), true, "ROW_CAP_EXCEEDED"));

        AssistantSparqlToolService.SparqlToolResult result =
                toolService.runSparql("s1", "u@x.com", "SELECT ?s WHERE { ?s ?p ?o }");

        assertFalse(result.isOk());
        assertEquals("ROW_CAP_EXCEEDED", result.getErrorCode());
    }

    @Test
    void returnsByteCapExceededErrorWhenByteCapHit() {
        when(sessionService.getActiveSession("s1", "u@x.com")).thenReturn(Optional.of(activeSession()));
        when(sessionService.tryConsumeRetrievalAttempt("s1")).thenReturn(true);
        when(datasetService.execSelectCapped(eq("proj-1"), anyString(), anyInt(), anyInt(), anyLong()))
                .thenReturn(new CappedSparqlResult(List.of("s"), List.of(), true, "BYTE_CAP_EXCEEDED"));

        AssistantSparqlToolService.SparqlToolResult result =
                toolService.runSparql("s1", "u@x.com", "SELECT ?s WHERE { ?s ?p ?o }");

        assertFalse(result.isOk());
        assertEquals("BYTE_CAP_EXCEEDED", result.getErrorCode());
    }

    @Test
    void returnsBudgetExhaustedWhenTokenBudgetFails() {
        when(sessionService.getActiveSession("s1", "u@x.com")).thenReturn(Optional.of(activeSession()));
        when(sessionService.tryConsumeRetrievalAttempt("s1")).thenReturn(true);
        when(sessionService.tryConsumeTokenBudget(anyString(), anyInt())).thenReturn(false);
        when(datasetService.execSelectCapped(eq("proj-1"), anyString(), anyInt(), anyInt(), anyLong()))
                .thenReturn(new CappedSparqlResult(List.of("s", "p"), List.of(Map.of("s", "a", "p", "b")), false, null));

        AssistantSparqlToolService.SparqlToolResult result =
                toolService.runSparql("s1", "u@x.com", "SELECT ?s ?p WHERE { ?s ?p ?o }");

        assertFalse(result.isOk());
        assertEquals("BUDGET_EXHAUSTED", result.getErrorCode());
    }

    @Test
    void mapsTimeoutMessageToTimeoutErrorCode() {
        when(sessionService.getActiveSession("s1", "u@x.com")).thenReturn(Optional.of(activeSession()));
        when(sessionService.tryConsumeRetrievalAttempt("s1")).thenReturn(true);
        when(datasetService.execSelectCapped(eq("proj-1"), anyString(), anyInt(), anyInt(), anyLong()))
                .thenThrow(new RuntimeException("Query interrupted"));

        AssistantSparqlToolService.SparqlToolResult result =
                toolService.runSparql("s1", "u@x.com", "SELECT * WHERE { ?s ?p ?o }");

        assertFalse(result.isOk());
        assertEquals("TIMEOUT", result.getErrorCode());
    }

    @Test
    void mapsOtherFailuresToQueryError() {
        when(sessionService.getActiveSession("s1", "u@x.com")).thenReturn(Optional.of(activeSession()));
        when(sessionService.tryConsumeRetrievalAttempt("s1")).thenReturn(true);
        when(datasetService.execSelectCapped(eq("proj-1"), anyString(), anyInt(), anyInt(), anyLong()))
                .thenThrow(new RuntimeException("malformed query"));

        AssistantSparqlToolService.SparqlToolResult result =
                toolService.runSparql("s1", "u@x.com", "SELECT * WHERE { ?s ?p ?o }");

        assertFalse(result.isOk());
        assertEquals("QUERY_ERROR", result.getErrorCode());
    }

    @Test
    void projectCapacityRejectsWithRateLimitedAndNeverSpendsARetrievalAttempt() {
        when(sessionService.getActiveSession("s1", "u@x.com")).thenReturn(Optional.of(activeSession()));
        AssistantAdmissionLimiter.ToolAdmission a = limiter.tryAcquireTool("other1@x.com", "proj-1");
        AssistantAdmissionLimiter.ToolAdmission b = limiter.tryAcquireTool("other2@x.com", "proj-1");

        AssistantSparqlToolService.SparqlToolResult result =
                toolService.runSparql("s1", "u@x.com", "SELECT * WHERE { ?s ?p ?o }");

        assertFalse(result.isOk());
        assertEquals("RATE_LIMITED", result.getErrorCode());
        assertEquals(3, result.getRetryAfterSeconds());
        org.mockito.Mockito.verify(sessionService, org.mockito.Mockito.never()).tryConsumeRetrievalAttempt(anyString());
        assertEquals(0, limiter.inFlightForUser("u@x.com"));
        ((AssistantAdmissionLimiter.Admitted) a).close();
        ((AssistantAdmissionLimiter.Admitted) b).close();
    }

    @Test
    void slotIsReleasedWhenTheQueryThrows() {
        when(sessionService.getActiveSession("s1", "u@x.com")).thenReturn(Optional.of(activeSession()));
        when(sessionService.tryConsumeRetrievalAttempt("s1")).thenReturn(true);
        when(datasetService.execSelectCapped(eq("proj-1"), anyString(), anyInt(), anyInt(), anyLong()))
                .thenThrow(new RuntimeException("parse error"));

        for (int i = 0; i < 6; i++) {
            assertEquals("QUERY_ERROR",
                    toolService.runSparql("s1", "u@x.com", "SELECT * WHERE { ?s ?p ?o }").getErrorCode());
        }
        assertEquals(0, limiter.inFlightForProject("proj-1"));
        assertEquals(0, limiter.inFlightGlobal());
    }

    @Test
    void nonSelectQueriesAreRejectedWithoutTakingASlot() {
        when(sessionService.getActiveSession("s1", "u@x.com")).thenReturn(Optional.of(activeSession()));
        AssistantAdmissionLimiter.ToolAdmission a = limiter.tryAcquireTool("other1@x.com", "proj-1");
        AssistantAdmissionLimiter.ToolAdmission b = limiter.tryAcquireTool("other2@x.com", "proj-1");

        assertEquals("NOT_SELECT_ONLY",
                toolService.runSparql("s1", "u@x.com", "DELETE WHERE { ?s ?p ?o }").getErrorCode());
        ((AssistantAdmissionLimiter.Admitted) a).close();
        ((AssistantAdmissionLimiter.Admitted) b).close();
    }

    @Test
    void injectsUndeclaredPrefixesSoAPlainOwlClassQuerySucceeds() {
        when(sessionService.getActiveSession("s1", "u@x.com")).thenReturn(Optional.of(activeSession()));
        when(sessionService.tryConsumeRetrievalAttempt("s1")).thenReturn(true);
        when(ontologyMetadataService.getPrefixes("proj-1")).thenReturn(List.of(
                Map.of("prefix", "owl", "namespace", "http://www.w3.org/2002/07/owl#"),
                Map.of("prefix", "ex", "namespace", "http://example.org/")));
        org.mockito.ArgumentCaptor<String> sent = org.mockito.ArgumentCaptor.forClass(String.class);
        when(datasetService.execSelectCapped(eq("proj-1"), sent.capture(), anyInt(), anyInt(), anyLong()))
                .thenReturn(new CappedSparqlResult(List.of("class"), List.of(Map.of("class", "ex:Car")), false, null));

        AssistantSparqlToolService.SparqlToolResult result =
                toolService.runSparql("s1", "u@x.com", "SELECT ?class WHERE { ?class a owl:Class }");

        assertTrue(result.isOk());
        assertTrue(sent.getValue().contains("PREFIX owl: <http://www.w3.org/2002/07/owl#>"));
        assertTrue(sent.getValue().contains("PREFIX ex: <http://example.org/>"));
        assertTrue(sent.getValue().endsWith("SELECT ?class WHERE { ?class a owl:Class }"));
    }

    @Test
    void doesNotDuplicateAPrefixTheModelAlreadyDeclared() {
        when(sessionService.getActiveSession("s1", "u@x.com")).thenReturn(Optional.of(activeSession()));
        when(sessionService.tryConsumeRetrievalAttempt("s1")).thenReturn(true);
        when(ontologyMetadataService.getPrefixes("proj-1")).thenReturn(List.of(
                Map.of("prefix", "owl", "namespace", "http://www.w3.org/2002/07/owl#")));
        org.mockito.ArgumentCaptor<String> sent = org.mockito.ArgumentCaptor.forClass(String.class);
        when(datasetService.execSelectCapped(eq("proj-1"), sent.capture(), anyInt(), anyInt(), anyLong()))
                .thenReturn(new CappedSparqlResult(List.of("class"), List.of(), false, null));

        String query = "PREFIX owl: <http://www.w3.org/2002/07/owl#>\nSELECT ?class WHERE { ?class a owl:Class }";
        toolService.runSparql("s1", "u@x.com", query);

        assertEquals(1, sent.getValue().split("PREFIX owl:", -1).length - 1);
    }

    @Test
    void aDraftSessionQueriesTheDraftAndLeavesTheThreadAsItFoundIt() {
        AssistantSessionDocument session = activeSession();
        session.setDraft(true);
        session.setDraftUserId("user-7");
        when(sessionService.getActiveSession("s1", "u@x.com")).thenReturn(Optional.of(session));
        when(sessionService.tryConsumeRetrievalAttempt("s1")).thenReturn(true);
        java.util.List<String> seen = new java.util.ArrayList<>();
        when(datasetService.execSelectCapped(eq("proj-1"), anyString(), anyInt(), anyInt(), anyLong()))
                .thenAnswer(call -> {
                    seen.add(SparqlQueryContext.wantsDraft() + ":" + SparqlQueryContext.getUserId());
                    return new CappedSparqlResult(List.of("s"), List.of(), false, null);
                });
        SparqlQueryContext.setUserId("caller");
        try {
            assertTrue(toolService.runSparql("s1", "u@x.com", "SELECT ?s WHERE { ?s ?p ?o }").isOk());

            assertEquals(List.of("true:user-7"), seen);
            assertEquals("caller", SparqlQueryContext.getUserId());
            assertFalse(SparqlQueryContext.wantsDraft());
        } finally {
            SparqlQueryContext.clear();
        }
    }

    @Test
    void aPublicSessionQueriesThePublicGraph() {
        when(sessionService.getActiveSession("s1", "u@x.com")).thenReturn(Optional.of(activeSession()));
        when(sessionService.tryConsumeRetrievalAttempt("s1")).thenReturn(true);
        java.util.List<Boolean> seen = new java.util.ArrayList<>();
        when(datasetService.execSelectCapped(eq("proj-1"), anyString(), anyInt(), anyInt(), anyLong()))
                .thenAnswer(call -> {
                    seen.add(SparqlQueryContext.wantsDraft());
                    return new CappedSparqlResult(List.of("s"), List.of(), false, null);
                });

        assertTrue(toolService.runSparql("s1", "u@x.com", "SELECT ?s WHERE { ?s ?p ?o }").isOk());

        assertEquals(List.of(false), seen);
    }

    private AssistantSessionDocument activeSession() {
        return AssistantSessionDocument.builder()
                .id("s1")
                .projectId("proj-1")
                .pinnedRevision(42L)
                .status(AssistantSessionStatus.ACTIVE)
                .build();
    }
}
