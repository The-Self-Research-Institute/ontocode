package self.research.ontology.owlEditor.controller;

import org.junit.jupiter.api.Test;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import self.research.ontology.owlEditor.config.FreeViewOnlyInterceptor;
import self.research.ontology.owlEditor.repository.AssistantEditGroupRepository;
import self.research.ontology.owlEditor.repository.AssistantSessionRepository;
import self.research.ontology.owlEditor.service.AssistantProviderRateLimiter;
import self.research.ontology.owlEditor.service.ImportAddressCheck;
import self.research.ontology.owlEditor.service.ProjectRecoveryLockService;
import self.research.ontology.owlEditor.service.WorkspaceOwnershipService;

import java.util.Base64;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class OntologyImportCheckControllerTest {

    private static final String PATH = "/api/ontology/metadata/proj-9/imports/check";

    private static MockHttpServletRequest post(String query) {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", PATH);
        if (query != null) {
            request.setQueryString(query);
            request.addParameter("draft", "true");
        }
        String payload = Base64.getUrlEncoder().withoutPadding()
                .encodeToString("{\"plan\":\"PRO\",\"userId\":\"u1\"}".getBytes());
        request.addHeader("Authorization", "Bearer header." + payload + ".sig");
        return request;
    }

    private static FreeViewOnlyInterceptor interceptor(boolean viewer, boolean draftEditor) {
        WorkspaceOwnershipService ownership = mock(WorkspaceOwnershipService.class);
        ProjectRecoveryLockService locks = mock(ProjectRecoveryLockService.class);
        when(locks.isLocked(anyString())).thenReturn(false);
        when(ownership.resolveProjectIdFromRequestPath(anyString())).thenCallRealMethod();
        when(ownership.isViewerInProject("u1", "proj-9")).thenReturn(viewer);
        when(ownership.isDraftEditorInProject("u1", "proj-9")).thenReturn(draftEditor);
        when(ownership.isFreePlanUserOwner(anyString(), anyString(), any())).thenReturn(false);
        AssistantSessionRepository sessions = mock(AssistantSessionRepository.class);
        AssistantEditGroupRepository groups = mock(AssistantEditGroupRepository.class);
        when(sessions.findById(anyString())).thenReturn(Optional.empty());
        when(groups.findById(anyString())).thenReturn(Optional.empty());
        return new FreeViewOnlyInterceptor(ownership, sessions, groups, locks);
    }

    @Test
    void aViewerCannotCheckImportAddresses() throws Exception {
        MockHttpServletResponse response = new MockHttpServletResponse();

        assertThat(interceptor(true, false).preHandle(post(null), response, null)).isFalse();
        assertThat(response.getStatus()).isEqualTo(403);
    }

    @Test
    void aDraftEditorCanCheckOnlyInDraftMode() throws Exception {
        assertThat(interceptor(false, true).preHandle(post(null), new MockHttpServletResponse(), null)).isFalse();
        assertThat(interceptor(false, true).preHandle(post("draft=true"), new MockHttpServletResponse(), null)).isTrue();
    }

    @Test
    void anEditorCanCheck() throws Exception {
        assertThat(interceptor(false, false).preHandle(post(null), new MockHttpServletResponse(), null)).isTrue();
    }

    @Test
    void tooManyChecksAreRefusedWithRetryAfter() {
        ImportAddressCheck checks = mock(ImportAddressCheck.class);
        when(checks.admit(anyString())).thenReturn(new AssistantProviderRateLimiter.Decision(false, 42));
        OntologyImportCheckController controller = new OntologyImportCheckController(checks);

        ResponseEntity<Map<String, Object>> response = controller.check("proj-9", Map.of("importIri", "x"), post(null));

        assertThat(response.getStatusCode().value()).isEqualTo(429);
        assertThat(response.getHeaders().getFirst("Retry-After")).isEqualTo("42");
        assertThat(response.getBody()).containsEntry("status", "rate_limited");
    }

    @Test
    void anAllowedCheckReturnsTheAnswerOnly() {
        ImportAddressCheck checks = mock(ImportAddressCheck.class);
        when(checks.admit(anyString())).thenReturn(new AssistantProviderRateLimiter.Decision(true, 0));
        when(checks.check("http://ex.org/o")).thenReturn(Map.of("status", "found", "tone", "ok", "message", "Found"));
        OntologyImportCheckController controller = new OntologyImportCheckController(checks);

        ResponseEntity<Map<String, Object>> response = controller.check("proj-9",
                Map.of("importIri", "http://ex.org/o"), post(null));

        assertThat(response.getStatusCode().value()).isEqualTo(200);
        assertThat(response.getBody()).containsOnlyKeys("status", "tone", "message");
    }
}
