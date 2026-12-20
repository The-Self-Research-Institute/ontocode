package self.research.ontology.plugins.controller;

import self.research.ontology.common.profile.TripleBudgetInputStream;
import self.research.ontology.plugins.service.LocalProfileLoader;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.semanticweb.owlapi.io.StringDocumentSource;
import org.semanticweb.owlapi.model.OWLOntology;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import self.research.ontology.common.owl.OntologyImports;
import self.research.ontology.plugins.config.JwtAuthenticationFilter;
import self.research.ontology.plugins.service.EditorSizeProbe;
import self.research.ontology.plugins.service.ReasonerWorkerClient;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class OwlProfileControllerTest {

    private static final String HEAD = "Prefix(:=<http://example.org/p#>)\nOntology(<http://example.org/p>\n";

    private final LocalProfileLoader loader = mock(LocalProfileLoader.class);
    private final ReasonerWorkerClient worker = mock(ReasonerWorkerClient.class);
    private final EditorSizeProbe probe = mock(EditorSizeProbe.class);

    @AfterEach
    void clearRequest() {
        RequestContextHolder.resetRequestAttributes();
    }

    @SuppressWarnings("unchecked")
    private OwlProfileController controller(boolean workerEnabled, boolean workerPresent) {
        return controller(workerEnabled, workerPresent, 0.15);
    }

    @SuppressWarnings("unchecked")
    private OwlProfileController controller(boolean workerEnabled, boolean workerPresent, double minFreeHeap) {
        ObjectProvider<ReasonerWorkerClient> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(workerPresent ? worker : null);
        return new OwlProfileController(loader, provider, workerEnabled, 500_000L, 200, minFreeHeap, probe, 5_000_000L);
    }

    private static OWLOntology ontology(String axioms) throws Exception {
        return OntologyImports.manager().loadOntologyFromOntologyDocument(new StringDocumentSource(HEAD + axioms + "\n)"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void lowFreeMemoryRefusesALocalCheckBeforeTheOntologyIsLoaded() throws Exception {
        ResponseEntity<Map<String, Object>> response = controller(false, false, 1.01).check("P1", null);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        Map<String, Object> result = (Map<String, Object>) response.getBody().get("result");
        assertEquals(Boolean.FALSE, result.get("inputComplete"));
        assertTrue(result.get("incompleteReasons").toString().contains("free memory"));
        verify(loader, never()).load(any(), any());
    }

    @Test
    @SuppressWarnings("unchecked")
    void aLocalCheckOverTheTripleLimitIsRefusedBeforeLoading() throws Exception {
        when(probe.tripleCount("P1")).thenReturn(5_000_001L);

        Map<String, Object> result = (Map<String, Object>) controller(false, false).check("P1", null).getBody().get("result");

        assertEquals(Boolean.FALSE, result.get("inputComplete"));
        assertTrue(result.get("incompleteReasons").toString().contains("triples"));
        verify(loader, never()).load(any(), any());
    }

    @Test
    @SuppressWarnings("unchecked")
    void aLocalCheckWithAnUnreadableSizeIsRefusedBeforeLoading() throws Exception {
        when(probe.tripleCount("P1")).thenReturn(-1L);

        Map<String, Object> result = (Map<String, Object>) controller(false, false).check("P1", null).getBody().get("result");

        assertTrue(result.get("incompleteReasons").toString().contains("size"));
        verify(loader, never()).load(any(), any());
    }

    @Test
    void aMalformedProfileListIsRefusedInsteadOfRunningAllFourChecks() {
        for (Object bad : new Object[] {List.of(), "DL", 5, Map.of()}) {
            assertEquals(HttpStatus.BAD_REQUEST, controller(true, true).check("P1", Map.of("profiles", bad)).getStatusCode());
        }
        verify(worker, never()).submitProfileCheck(any(), any(), any());
        verify(loader, never()).load(any(), any());
    }

    @Test
    void aDraftThatTurnsOutTooLargeWhileStreamingIsRefusedAsNotLoaded() {
        when(loader.load("P1", "owner-1")).thenThrow(new TripleBudgetInputStream.Exceeded(5_000_000L));

        ResponseEntity<Map<String, Object>> response = controller(false, false).check("P1", Map.of("userId", "owner-1"));

        Map<String, Object> result = (Map<String, Object>) response.getBody().get("result");
        assertEquals(true, result.get("refused"));
        assertEquals("draft", result.get("scope"));
        assertTrue(result.get("incompleteReasons").toString().contains("5000000"));
    }

    @Test
    void unknownProfileIsRefusedBeforeAnyWork() {
        ResponseEntity<Map<String, Object>> response = controller(true, true)
                .check("P1", Map.of("profiles", List.of("DL", "FULL")));

        assertEquals(HttpStatus.BAD_REQUEST, response.getStatusCode());
        verify(worker, never()).submitProfileCheck(any(), any(), any());
    }

    @Test
    void tooManyProfileEntriesAreRefused() {
        List<String> many = java.util.Collections.nCopies(17, "DL");

        assertEquals(HttpStatus.BAD_REQUEST, controller(true, true).check("P1", Map.of("profiles", many)).getStatusCode());
    }

    @Test
    void workerPathReturnsTheAcceptedContractAndSendsOrderedProfiles() {
        when(worker.submitProfileCheck(eq("P1"), eq(null), any())).thenReturn(Map.of("success", true, "jobId", "j-9", "status", "QUEUED"));

        ResponseEntity<Map<String, Object>> response = controller(true, true).check("P1", Map.of("profiles", List.of("rl", "EL")));

        assertEquals(HttpStatus.ACCEPTED, response.getStatusCode());
        assertEquals("j-9", response.getBody().get("jobId"));
        assertEquals("/api/dl-query/jobs/j-9", response.getBody().get("pollUrl"));
        verify(worker).submitProfileCheck("P1", null, List.of("EL", "RL"));
    }

    @Test
    void workerBusyBecomesTooManyRequests() {
        when(worker.submitProfileCheck(any(), any(), any())).thenReturn(Map.of("success", false, "rateLimited", true, "error", "queue full"));

        assertEquals(HttpStatus.TOO_MANY_REQUESTS, controller(true, true).check("P1", null).getStatusCode());
    }

    @Test
    void workerFailureBecomesBadGateway() {
        when(worker.submitProfileCheck(any(), any(), any())).thenReturn(Map.of("success", false, "error", "down"));

        assertEquals(HttpStatus.BAD_GATEWAY, controller(true, true).check("P1", null).getStatusCode());
    }

    @Test
    void theAuthenticatedUserReplacesAClientSuppliedDraftOwner() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setAttribute(JwtAuthenticationFilter.AUTHENTICATED_USER_ID_ATTRIBUTE, "real-user");
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));
        when(worker.submitProfileCheck(any(), any(), any())).thenReturn(Map.of("success", true, "jobId", "j-1"));

        controller(true, true).check("P1", Map.of("userId", "someone-else"));

        verify(worker).submitProfileCheck("P1", "real-user", List.of("DL", "EL", "QL", "RL"));
    }

    @Test
    void aSmallDraftIsNotRefusedBecauseTheSavedVersionIsHuge() throws Exception {
        when(probe.tripleCount("P1")).thenReturn(9_000_000L);
        when(loader.load("P1", "owner-1")).thenReturn(ontology("Declaration(Class(:A))"));

        ResponseEntity<Map<String, Object>> response = controller(false, false).check("P1", Map.of("userId", "owner-1"));

        assertEquals(HttpStatus.OK, response.getStatusCode());
        verify(probe, never()).tripleCount(any());
        verify(loader).load("P1", "owner-1");
    }

    @Test
    @SuppressWarnings("unchecked")
    void localPathChecksTheLoadedOntologyAndReturnsItInline() throws Exception {
        when(loader.load("P1", null)).thenReturn(ontology("Declaration(Class(:A))"));

        ResponseEntity<Map<String, Object>> response = controller(false, false).check("P1", Map.of("profiles", List.of("EL")));

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(Boolean.FALSE, response.getBody().get("async"));
        Map<String, Object> result = (Map<String, Object>) response.getBody().get("result");
        assertEquals("saved", result.get("scope"));
        assertEquals(1, ((List<Object>) result.get("profiles")).size());
        verify(loader).release(any());
    }

    @Test
    void localDraftPassesTheDraftOwnerToTheLoader() throws Exception {
        when(loader.load("P1", "owner-1")).thenReturn(ontology(""));

        ResponseEntity<Map<String, Object>> response = controller(false, false).check("P1", Map.of("userId", "owner-1"));

        assertEquals(HttpStatus.OK, response.getStatusCode());
        verify(loader).load("P1", "owner-1");
    }

    @Test
    void aSecondLocalCheckForTheSameProjectIsRefusedWhileOneRuns() throws Exception {
        OwlProfileController controller = controller(false, false);
        ResponseEntity<?>[] inner = new ResponseEntity<?>[1];
        when(loader.load("P1", null)).thenAnswer(call -> {
            inner[0] = controller.check("P1", null);
            return ontology("");
        });

        ResponseEntity<Map<String, Object>> outer = controller.check("P1", null);

        assertEquals(HttpStatus.OK, outer.getStatusCode());
        assertEquals(HttpStatus.TOO_MANY_REQUESTS, inner[0].getStatusCode());
        assertEquals(HttpStatus.OK, controller.check("P1", null).getStatusCode());
    }

    @Test
    void missingOntologyIsNotFound() throws Exception {
        when(loader.load(any(), any())).thenThrow(new LocalProfileLoader.NotFound("not here"));

        ResponseEntity<Map<String, Object>> response = controller(false, false).check("P1", null);

        assertEquals(HttpStatus.NOT_FOUND, response.getStatusCode());
        assertFalse(response.getBody().containsKey("result"));
    }

    @Test
    void unexpectedFailureDoesNotLeakTheMessage() throws Exception {
        when(loader.load(any(), any())).thenThrow(new IllegalStateException("secret path C:/x"));

        ResponseEntity<Map<String, Object>> response = controller(false, false).check("P1", null);

        assertEquals(HttpStatus.INTERNAL_SERVER_ERROR, response.getStatusCode());
        assertTrue(!response.getBody().toString().contains("secret"));
    }
}
