package self.research.ontology.owlEditor.config;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import self.research.ontology.owlEditor.repository.AssistantEditGroupRepository;
import self.research.ontology.owlEditor.repository.AssistantSessionRepository;
import self.research.ontology.owlEditor.service.ProjectRecoveryLockService;
import self.research.ontology.owlEditor.service.WorkspaceOwnershipService;

import java.util.Base64;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

class FreeViewOnlyInterceptorReplaceDataTest {

    @Mock private WorkspaceOwnershipService ownership;
    @Mock private AssistantSessionRepository sessions;
    @Mock private AssistantEditGroupRepository groups;
    @Mock private ProjectRecoveryLockService recoveryLock;

    private FreeViewOnlyInterceptor interceptor;

    @BeforeEach
    void setUp() {
        MockitoAnnotations.openMocks(this);
        interceptor = new FreeViewOnlyInterceptor(ownership, sessions, groups, recoveryLock);
        when(recoveryLock.isLocked(anyString())).thenReturn(false);
        when(ownership.resolveProjectIdFromRequestPath(anyString())).thenReturn(Optional.of("proj-9"));
        when(ownership.isViewerInProject("u-viewer", "proj-9")).thenReturn(true);
        when(ownership.isDraftEditorInProject("u-draft", "proj-9")).thenReturn(true);
        when(ownership.isFreePlanUserOwner(anyString(), anyString(), any())).thenReturn(false);
        when(sessions.findById(anyString())).thenReturn(Optional.empty());
        when(groups.findById(anyString())).thenReturn(Optional.empty());
    }

    private MockHttpServletRequest post(String path, String userId) {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", path);
        String payload = Base64.getUrlEncoder().withoutPadding()
                .encodeToString(("{\"plan\":\"PRO\",\"userId\":\"" + userId + "\"}").getBytes());
        request.addHeader("Authorization", "Bearer header." + payload + ".sig");
        return request;
    }

    @Test
    void aViewerCannotReloadProjectDataFromTheOriginalFile() throws Exception {
        MockHttpServletResponse response = new MockHttpServletResponse();

        assertFalse(interceptor.preHandle(post("/api/ontology/reload/proj-9", "u-viewer"), response, new Object()));
        assertEquals(403, response.getStatus());
    }

    @Test
    void aViewerCannotReplaceProjectDataThroughUploadByFileRef() throws Exception {
        MockHttpServletRequest request = post("/api/ontology/upload-by-file-ref/proj-9--x", "u-viewer");
        request.setParameter("action", "replace");
        MockHttpServletResponse response = new MockHttpServletResponse();

        assertFalse(interceptor.preHandle(request, response, new Object()));
        assertEquals(403, response.getStatus());
    }

    @Test
    void aDraftEditorCannotReplaceProjectData() throws Exception {
        MockHttpServletResponse response = new MockHttpServletResponse();

        assertFalse(interceptor.preHandle(post("/api/ontology/reload/proj-9", "u-draft"), response, new Object()));
        assertEquals(403, response.getStatus());
    }

    @Test
    void aViewerCanStillOpenAProjectThroughUploadByFileRef() throws Exception {
        MockHttpServletResponse response = new MockHttpServletResponse();

        assertTrue(interceptor.preHandle(post("/api/ontology/upload-by-file-ref/proj-9--x", "u-viewer"),
                response, new Object()));
        assertEquals(200, response.getStatus());
    }

    @Test
    void anEditorCanStillReloadAndReplace() throws Exception {
        assertTrue(interceptor.preHandle(post("/api/ontology/reload/proj-9", "u-editor"),
                new MockHttpServletResponse(), new Object()));
        MockHttpServletRequest replace = post("/api/ontology/upload-by-file-ref/proj-9--x", "u-editor");
        replace.setParameter("action", "replace");
        assertTrue(interceptor.preHandle(replace, new MockHttpServletResponse(), new Object()));
    }

    @Test
    void reloadIsRefusedWhileTheProjectIsRecoveryLocked() throws Exception {
        when(recoveryLock.isLocked("proj-9")).thenReturn(true);
        MockHttpServletResponse response = new MockHttpServletResponse();

        assertFalse(interceptor.preHandle(post("/api/ontology/reload/proj-9", "u-editor"), response, new Object()));
        assertEquals(423, response.getStatus());
    }

    @Test
    void theProjectInTheRouteDecidesNotAParameterTheCallerSupplies() throws Exception {
        when(ownership.resolveProjectIdFromRequestPath(anyString())).thenReturn(Optional.empty());
        when(ownership.isViewerInProject("u-viewer", "legacy-id")).thenReturn(true);
        MockHttpServletRequest request = post("/api/ontology/reload/legacy-id", "u-viewer");
        request.setAttribute(org.springframework.web.servlet.HandlerMapping.URI_TEMPLATE_VARIABLES_ATTRIBUTE,
                java.util.Map.of("projectId", "legacy-id"));
        request.setParameter("projectId", "some-project-the-caller-owns");
        MockHttpServletResponse response = new MockHttpServletResponse();

        assertFalse(interceptor.preHandle(request, response, new Object()));
        assertEquals(403, response.getStatus());
    }

    @Test
    void aLockRecordedOnTheParentProjectAlsoBlocksACompositeProjectId() throws Exception {
        when(recoveryLock.isLocked("proj-9")).thenReturn(true);
        MockHttpServletResponse response = new MockHttpServletResponse();

        assertFalse(interceptor.preHandle(post("/api/ontology/reload/proj-9--file1", "u-editor"),
                response, new Object()));
        assertEquals(423, response.getStatus());
    }
}
