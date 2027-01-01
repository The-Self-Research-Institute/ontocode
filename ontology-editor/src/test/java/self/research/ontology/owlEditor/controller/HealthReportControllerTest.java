package self.research.ontology.owlEditor.controller;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import self.research.ontology.owlEditor.config.EditorApiAuthInterceptor;
import self.research.ontology.owlEditor.service.HealthReportService;
import self.research.ontology.owlEditor.service.HealthShaclReportService;
import self.research.ontology.owlEditor.service.ProjectAccessService;
import self.research.ontology.owlEditor.service.ProjectAuthorization;

import java.util.List;
import java.util.Map;

import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class HealthReportControllerTest {
    private static final String BASE = "/api/ontology/sample/health-report";
    private static final String VERIFIED = EditorApiAuthInterceptor.VERIFIED_USER_ID_ATTRIBUTE;
    private final ProjectAccessService access = mock(ProjectAccessService.class);
    private final HealthReportService service = mock(HealthReportService.class);
    private final HealthShaclReportService shacl = mock(HealthShaclReportService.class);
    private final MockMvc mvc = MockMvcBuilders.standaloneSetup(
            new HealthReportController(service, new ProjectAuthorization(access, false),
                    mock(self.research.ontology.owlEditor.service.HealthLabelGuard.class), shacl))
            .setControllerAdvice(new GlobalExceptionHandler()).build();

    @BeforeEach
    void allowReader() {
        when(access.hasProjectAccess("sample", "reader", null)).thenReturn(true);
    }

    @Test
    void unauthenticatedAndCrossProjectRequestsDoNotReachService() throws Exception {
        mvc.perform(get(BASE + "/latest").header("X-User-Id", "reader"))
                .andExpect(status().isUnauthorized());
        mvc.perform(get(BASE + "/latest").requestAttr(VERIFIED, "outsider")).andExpect(status().isForbidden());
        mvc.perform(get(BASE + "/report-id").requestAttr(VERIFIED, "outsider")).andExpect(status().isForbidden());
        mvc.perform(post(BASE).requestAttr(VERIFIED, "outsider")).andExpect(status().isForbidden());
        verifyNoInteractions(service);
    }

    @Test
    void inFlightLookupIs200WhileStartAndPollingAre202() throws Exception {
        var pending = new HealthReportService.Page("report-id", "SAVED", "7", HealthReportService.Status.PENDING,
                List.of(), null, null, Map.of(), List.of(), null, List.of(), 3);
        when(service.start("sample", "reader", true, null)).thenReturn(pending);
        when(service.start("sample", "reader", false, null)).thenReturn(pending);
        when(service.latest("sample")).thenReturn(pending);
        when(service.read("sample", "report-id", null, 50, null, null)).thenReturn(pending);

        mvc.perform(post(BASE).requestAttr(VERIFIED, "reader").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"retryFailed\":true}"))
                .andExpect(status().isAccepted()).andExpect(jsonPath("$.status").value("PENDING"))
                .andExpect(jsonPath("$.retryAfterSeconds").value(3));
        mvc.perform(post(BASE).requestAttr(VERIFIED, "reader")
                        .contentType(MediaType.APPLICATION_FORM_URLENCODED))
                .andExpect(status().isAccepted()).andExpect(jsonPath("$.status").value("PENDING"));
        mvc.perform(get(BASE + "/latest").requestAttr(VERIFIED, "reader"))
                .andExpect(status().isOk()).andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.reportId").value("report-id"));
        mvc.perform(get(BASE + "/report-id").requestAttr(VERIFIED, "reader"))
                .andExpect(status().isAccepted()).andExpect(header().string("Retry-After", "3"));
    }

    @Test
    void scopedReportRequestsBindVerifiedIdentityAndPrId() throws Exception {
        var ids = new HealthReportService.IssueIds("draft-id", HealthReportService.Scope.DRAFT,
                "draft-version", List.of(), true);
        when(service.ids("sample", "reader", HealthReportService.Scope.DRAFT, null, "draft-id")).thenReturn(ids);
        mvc.perform(get(BASE + "/draft-id/ids").param("scope", "DRAFT").param("userId", "someone-else")
                        .requestAttr(VERIFIED, "reader"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.scope").value("DRAFT"))
                .andExpect(jsonPath("$.complete").value(true));

        mvc.perform(post(BASE).param("scope", "PR").param("prId", "pr-one").requestAttr(VERIFIED, "outsider"))
                .andExpect(status().isForbidden());
        verify(service).ids("sample", "reader", HealthReportService.Scope.DRAFT, null, "draft-id");
        verifyNoMoreInteractions(service);
    }

    @Test
    void picksChecksAndStopsARunningReport() throws Exception {
        var pending = new HealthReportService.Page("report-id", "SAVED", "7", HealthReportService.Status.RUNNING,
                List.of(), null, null, Map.of(), List.of(), null, List.of(), 3);
        when(service.start("sample", "reader", true, List.of("SUBCLASS_CYCLE", "MISSING_LABEL"))).thenReturn(pending);
        when(service.stop("sample", "reader", HealthReportService.Scope.SAVED, null, "report-id")).thenReturn(pending);

        mvc.perform(post(BASE).requestAttr(VERIFIED, "reader").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"retryFailed\":true,\"checks\":[\"SUBCLASS_CYCLE\",\"MISSING_LABEL\"]}"))
                .andExpect(status().isAccepted());
        mvc.perform(post(BASE + "/report-id/stop").requestAttr(VERIFIED, "reader"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("RUNNING"));
        mvc.perform(post(BASE + "/report-id/stop").requestAttr(VERIFIED, "outsider")).andExpect(status().isForbidden());
        verify(service).stop("sample", "reader", HealthReportService.Scope.SAVED, null, "report-id");
    }

    @Test
    void shaclReportNeedsProjectAccessAndUsesTheVerifiedCaller() throws Exception {
        mvc.perform(get(BASE + "/report-id/shacl").header("X-User-Id", "reader")).andExpect(status().isUnauthorized());
        mvc.perform(get(BASE + "/report-id/shacl").requestAttr(VERIFIED, "outsider")).andExpect(status().isForbidden());
        verifyNoInteractions(shacl);

        when(shacl.turtle("sample", "reader", HealthReportService.Scope.DRAFT, null, "report-id"))
                .thenReturn("[] a <urn:report> .");
        mvc.perform(get(BASE + "/report-id/shacl").param("scope", "DRAFT").param("userId", "someone-else").requestAttr(VERIFIED, "reader"))
                .andExpect(status().isOk()).andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.filename").value("shacl-report-report-id.ttl"))
                .andExpect(jsonPath("$.turtle").value("[] a <urn:report> ."));

        var refusal = mock(HealthReportService.ReportError.class);
        when(refusal.httpStatus()).thenReturn(422);
        when(refusal.getMessage()).thenReturn("No rules.");
        when(shacl.turtle("sample", "reader", HealthReportService.Scope.SAVED, null, "saved-id")).thenThrow(refusal);
        mvc.perform(get(BASE + "/saved-id/shacl").requestAttr(VERIFIED, "reader"))
                .andExpect(status().isUnprocessableEntity()).andExpect(jsonPath("$.message").value("No rules."));
    }

    @Test
    void theReportCanBeSavedAsASpreadsheetAndOtherFormatsAreRefused() throws Exception {
        when(shacl.csv("sample", "reader", HealthReportService.Scope.SAVED, null, "report-id")).thenReturn("\uFEFFSeverity\r\n");
        mvc.perform(get(BASE + "/report-id/shacl").param("format", "csv").requestAttr(VERIFIED, "reader"))
                .andExpect(status().isOk()).andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.filename").value("health-report-report-id.csv"))
                .andExpect(jsonPath("$.csv").value("\uFEFFSeverity\r\n"));
        mvc.perform(get(BASE + "/report-id/shacl").param("format", "xml").requestAttr(VERIFIED, "reader"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("BAD_FORMAT"));
    }
}
