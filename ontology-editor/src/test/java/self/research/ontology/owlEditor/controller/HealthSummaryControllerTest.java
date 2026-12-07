package self.research.ontology.owlEditor.controller;

import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import self.research.ontology.owlEditor.config.EditorApiAuthInterceptor;
import self.research.ontology.owlEditor.service.HealthReportService;
import self.research.ontology.owlEditor.service.HealthSavedSummaries;
import self.research.ontology.owlEditor.service.HealthSummaryCache;
import self.research.ontology.owlEditor.service.ProjectAccessService;
import self.research.ontology.owlEditor.service.ProjectAuthorization;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class HealthSummaryControllerTest {
    private static final String ROUTE = "/api/ontology/health-report/summaries";
    private static final String VERIFIED = EditorApiAuthInterceptor.VERIFIED_USER_ID_ATTRIBUTE;
    private final HealthReportService reports = mock(HealthReportService.class);
    private final ProjectAccessService access = mock(ProjectAccessService.class);
    private final MockMvc mvc = MockMvcBuilders.standaloneSetup(
            new HealthSummaryController(new HealthSavedSummaries(reports, new HealthSummaryCache()),
                    new ProjectAuthorization(access, false))).build();

    @Test
    void onlyAuthorizedRetainedHitsAreRead() throws Exception {
        when(reports.retainedSavedProjects(Set.of("mine", "other", "absent"))).thenReturn(List.of("mine", "other"));
        when(access.hasProjectAccess("mine", "reader", null)).thenReturn(true);
        var total = new HealthReportService.Total(2, true);
        when(reports.latest("mine")).thenReturn(new HealthReportService.Page("retained", "SAVED", "7",
                HealthReportService.Status.COMPLETE, List.of(), null, 2,
                Map.of(HealthReportService.Severity.WARNING, total), List.of(), null, List.of(), null));

        mvc.perform(get(ROUTE).param("projectIds", "mine,other,absent,mine").requestAttr(VERIFIED, "reader"))
                .andExpect(status().isOk()).andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.summaries.length()").value(1))
                .andExpect(jsonPath("$.summaries[0].projectId").value("mine"))
                .andExpect(jsonPath("$.summaries[0].warnings").value(2));
        verify(reports).latest("mine");
        verify(reports).retainedSavedProjects(Set.of("mine", "other", "absent"));
        verifyNoMoreInteractions(reports);
    }

    @Test
    void unauthorizedOrOversizedRequestsNeverConsultCache() throws Exception {
        mvc.perform(get(ROUTE).param("projectIds", "mine")).andExpect(status().isUnauthorized());
        String ids = IntStream.range(0, 51).mapToObj(i -> "p" + i).collect(Collectors.joining(","));
        mvc.perform(get(ROUTE).param("projectIds", ids).requestAttr(VERIFIED, "reader"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("TOO_MANY_PROJECTS"));
        verifyNoInteractions(reports);
    }
}
