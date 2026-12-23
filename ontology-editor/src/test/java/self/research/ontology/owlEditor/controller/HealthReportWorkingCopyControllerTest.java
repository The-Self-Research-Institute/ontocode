package self.research.ontology.owlEditor.controller;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import self.research.ontology.owlEditor.config.EditorApiAuthInterceptor;
import self.research.ontology.owlEditor.service.HealthEditsScope;
import self.research.ontology.owlEditor.service.HealthLabelGuard;
import self.research.ontology.owlEditor.service.HealthReportService;
import self.research.ontology.owlEditor.service.ProjectAccessService;
import self.research.ontology.owlEditor.service.ProjectAuthorization;

import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class HealthReportWorkingCopyControllerTest {
    private static final String URL = "/api/ontology/sample/health-report/working-copy";
    private static final String VERIFIED = EditorApiAuthInterceptor.VERIFIED_USER_ID_ATTRIBUTE;
    private final ProjectAccessService access = mock(ProjectAccessService.class);
    private final HealthReportService service = mock(HealthReportService.class);
    private final MockMvc mvc = MockMvcBuilders.standaloneSetup(
                    new HealthReportController(service, new ProjectAuthorization(access, false), mock(HealthLabelGuard.class),
                            mock(self.research.ontology.owlEditor.service.HealthShaclReportService.class)))
            .setControllerAdvice(new GlobalExceptionHandler()).build();

    @BeforeEach
    void allowReader() {
        when(access.hasProjectAccess("sample", "reader", null)).thenReturn(true);
    }

    @Test
    void aReaderGetsTheAnswerUncachedAndTheRouteIsNotMistakenForAReportId() throws Exception {
        when(service.workingCopy("sample")).thenReturn(new HealthEditsScope.WorkingCopy(true, "rev-1"));

        mvc.perform(get(URL).requestAttr(VERIFIED, "reader"))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.unsavedEdits").value(true))
                .andExpect(jsonPath("$.editsRevision").value("rev-1"));
        verify(service, never()).read(anyString(), anyString(), any(), anyInt(), any(), any());
    }

    @Test
    void webReportsNoUnsavedEdits() throws Exception {
        when(service.workingCopy("sample")).thenReturn(new HealthEditsScope.WorkingCopy(false, null));

        mvc.perform(get(URL).requestAttr(VERIFIED, "reader"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unsavedEdits").value(false))
                .andExpect(jsonPath("$.editsRevision").doesNotExist());
    }

    @Test
    void signedOutAndOutsiderRequestsNeverReachTheService() throws Exception {
        mvc.perform(get(URL).header("X-User-Id", "reader")).andExpect(status().isUnauthorized());
        mvc.perform(get(URL).requestAttr(VERIFIED, "outsider")).andExpect(status().isForbidden());
        verifyNoInteractions(service);
    }
}
