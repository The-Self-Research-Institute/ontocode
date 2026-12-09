package self.research.ontology.owlEditor.controller;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import self.research.ontology.owlEditor.config.EditorApiAuthInterceptor;
import self.research.ontology.owlEditor.service.HealthBatchQueue;
import self.research.ontology.owlEditor.service.HealthReportService;
import self.research.ontology.owlEditor.service.HealthSavedSummaries;
import self.research.ontology.owlEditor.service.HealthSummaryCache;
import self.research.ontology.owlEditor.service.ProjectAccessService;
import self.research.ontology.owlEditor.service.ProjectAuthorization;

import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class HealthBatchControllerTest {
    private static final String ROUTE = "/api/ontology/health-report/batch";
    private static final String VERIFIED = EditorApiAuthInterceptor.VERIFIED_USER_ID_ATTRIBUTE;
    private final HealthReportService reports = mock(HealthReportService.class);
    private final ProjectAccessService access = mock(ProjectAccessService.class);
    private final HealthBatchQueue queue = new HealthBatchQueue(reports, new HealthSavedSummaries(reports, new HealthSummaryCache()));
    private final MockMvc mvc = MockMvcBuilders.standaloneSetup(
            new HealthBatchController(queue, new ProjectAuthorization(access, false))).build();

    @Test
    void startsAQueueForTheCallerAndMarksFilesTheyCannotRead() throws Exception {
        when(access.hasProjectAccess("mine", "reader", null)).thenReturn(true);

        mvc.perform(post(ROUTE).requestAttr(VERIFIED, "reader").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"projectIds\":[\"mine\",\"other\",\"mine\"]}"))
                .andExpect(status().isAccepted()).andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.state").value("WAITING"))
                .andExpect(jsonPath("$.items.length()").value(2))
                .andExpect(jsonPath("$.items[0].state").value("WAITING"))
                .andExpect(jsonPath("$.items[1].reason").value("NO_ACCESS"));

        mvc.perform(post(ROUTE).requestAttr(VERIFIED, "reader").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"projectIds\":[\"mine\"]}"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("HEALTH_BATCH_RUNNING"));
        mvc.perform(get(ROUTE).requestAttr(VERIFIED, "reader")).andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].projectId").value("mine"));
        mvc.perform(delete(ROUTE).requestAttr(VERIFIED, "reader")).andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("STOPPED"));
        verifyNoInteractions(reports);
    }

    @Test
    void answersNothingForOthersAndRefusesSignedOutCallersOrBadLists() throws Exception {
        mvc.perform(get(ROUTE).requestAttr(VERIFIED, "someoneElse")).andExpect(status().isNoContent());
        mvc.perform(delete(ROUTE).requestAttr(VERIFIED, "someoneElse")).andExpect(status().isNoContent());
        mvc.perform(get(ROUTE)).andExpect(status().isUnauthorized());
        mvc.perform(post(ROUTE).contentType(MediaType.APPLICATION_JSON).content("{\"projectIds\":[\"a\"]}"))
                .andExpect(status().isUnauthorized());
        mvc.perform(post(ROUTE).requestAttr(VERIFIED, "reader").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("NO_PROJECTS"));
    }
}
