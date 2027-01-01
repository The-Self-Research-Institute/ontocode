package self.research.ontology.owlEditor.service;

import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import org.mockito.Mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import org.mockito.MockitoAnnotations;
import org.springframework.mock.web.MockMultipartFile;

import self.research.ontology.owlEditor.dto.Sci2CodeSubmissionList;
import self.research.ontology.owlEditor.dto.Sci2CodeSubmissionRequest;
import self.research.ontology.owlEditor.dto.Sci2CodeSubmissionResponse;
import self.research.ontology.owlEditor.dto.Sci2CodeSubmissionResponse.Outcome;

class Sci2CodeSubmissionServiceTest {

    private static final byte[] PDF = "%PDF-1.7 evidence".getBytes(StandardCharsets.US_ASCII);

    @Mock
    private OpenProjectService openProjectService;

    private Sci2CodeSubmissionService service;

    @BeforeEach
    void setUp() {
        MockitoAnnotations.openMocks(this);
        service = new Sci2CodeSubmissionService(openProjectService);
        service.projectId = "SHW";
        service.workPackageType = "Feature";
        service.parentWorkPackage = "SCI2CODE-11";
        service.zoteroUserField = "customField12";
        when(openProjectService.isConnectionConfigured()).thenReturn(true);
    }

    private static Sci2CodeSubmissionRequest request() {
        return new Sci2CodeSubmissionRequest("1234567", "kavi_bs", " Quick Log recurrence ",
                "Let a Quick Log entry repeat on a schedule.", "Child Development", "10.1111/cdev.13890", "Quick Log");
    }

    private static MockMultipartFile pdf(String name, byte[] bytes) {
        return new MockMultipartFile("evidencePdf", name, "application/pdf", bytes);
    }

    private void openProjectCreates(String id) {
        when(openProjectService.createWorkPackage(anyString(), anyString(), anyString(), anyString(), any(), any())).thenReturn(
                OpenProjectService.OpenProjectIssueResult.builder()
                        .success(true)
                        .issueKey(id)
                        .issueUrl("https://openproject.test/work_packages/" + id)
                        .build());
    }

    @Test
    void createsWorkPackageInTheConfiguredProjectWithMappedFields() {
        openProjectCreates("4821");

        Sci2CodeSubmissionResponse response = service.submit(request(), null);

        assertEquals(Outcome.CREATED, response.outcome());
        assertTrue(response.success());
        assertEquals("4821", response.workPackageId());
        assertNull(response.attachmentUploaded(), "no PDF was sent");
        ArgumentCaptor<String> description = ArgumentCaptor.forClass(String.class);
        verify(openProjectService).createWorkPackage(eq("SHW"), eq("Quick Log recurrence"), description.capture(), eq("Feature"),
                eq("SCI2CODE-11"), any());
        String text = description.getValue();
        assertTrue(text.startsWith("Let a Quick Log entry repeat on a schedule."));
        assertTrue(text.contains("- **Research paper title:** Child Development"));
        assertTrue(text.contains("- **DOI:** [10.1111/cdev.13890](https://doi.org/10.1111/cdev.13890)"));
        assertTrue(text.contains("- **SHW feature area:** Quick Log"));
        assertTrue(text.contains("- **Zotero user ID:** 1234567"));
        assertTrue(text.contains("- **Zotero username:** kavi_bs"));
    }

    @Test
    void attachesThePdfWithASafeFileName() {
        openProjectCreates("4821");
        when(openProjectService.uploadAttachment(eq("4821"), anyString(), any())).thenReturn(true);

        Sci2CodeSubmissionResponse response = service.submit(request(), pdf("../../Recurrence study (2024).pdf", PDF));

        assertEquals(Boolean.TRUE, response.attachmentUploaded());
        verify(openProjectService).uploadAttachment("4821", "Recurrence study _2024_.pdf", PDF);
    }

    @Test
    void reportsCreatedButNotAttachedWhenUploadFails() {
        openProjectCreates("4821");
        when(openProjectService.uploadAttachment(anyString(), anyString(), any())).thenReturn(false);

        Sci2CodeSubmissionResponse response = service.submit(request(), pdf("evidence.pdf", PDF));

        assertTrue(response.success());
        assertEquals(Boolean.FALSE, response.attachmentUploaded());
    }

    @Test
    void rejectsInvalidFieldsWithoutCallingOpenProject() {
        Sci2CodeSubmissionRequest bad = new Sci2CodeSubmissionRequest("abc", "", "", "", "", "not-a-doi", "Sleep");

        Sci2CodeSubmissionResponse response = service.submit(bad, null);

        assertEquals(Outcome.REJECTED, response.outcome());
        assertFalse(response.success());
        assertEquals(java.util.Set.of("zoteroUserId", "zoteroUsername", "requirementTitle", "requirementDescription",
                "doi", "featureArea"), response.fieldErrors().keySet());
        verify(openProjectService, never()).createWorkPackage(anyString(), anyString(), anyString(), anyString(), any(), any());
    }

    @Test
    void rejectsAFileThatIsNotReallyAPdf() {
        Sci2CodeSubmissionResponse response = service.submit(request(), pdf("evidence.pdf",
                "<html>not a pdf</html>".getBytes(StandardCharsets.UTF_8)));

        assertEquals(Outcome.REJECTED, response.outcome());
        assertEquals("This file is not a PDF.", response.fieldErrors().get("evidencePdf"));
        verify(openProjectService, never()).createWorkPackage(anyString(), anyString(), anyString(), anyString(), any(), any());
    }

    @Test
    void refusesWhenNoSci2CodeProjectIsConfigured() {
        service.projectId = "";

        Sci2CodeSubmissionResponse response = service.submit(request(), null);

        assertEquals(Outcome.NOT_CONFIGURED, response.outcome());
        verify(openProjectService, never()).createWorkPackage(anyString(), anyString(), anyString(), anyString(), any(), any());
    }

    @Test
    void reportsFailureWhenOpenProjectDoesNotCreateTheWorkPackage() {
        when(openProjectService.createWorkPackage(anyString(), anyString(), anyString(), anyString(), any(), any())).thenReturn(
                OpenProjectService.OpenProjectIssueResult.builder()
                        .success(false)
                        .errorMessage("OpenProject rejected the API token (401)")
                        .build());

        Sci2CodeSubmissionResponse response = service.submit(request(), pdf("evidence.pdf", PDF));

        assertEquals(Outcome.FAILED, response.outcome());
        assertFalse(response.success());
        assertNull(response.workPackageId());
        verify(openProjectService, never()).uploadAttachment(anyString(), anyString(), any());
    }

    @Test
    void safePdfNameKeepsOnlyTheFileNameAndForcesPdfExtension() {
        assertEquals("evidence.pdf", Sci2CodeSubmissionService.safePdfName(null));
        assertEquals("report.pdf", Sci2CodeSubmissionService.safePdfName("C:\\Users\\me\\report"));
        assertEquals("evidence.pdf", Sci2CodeSubmissionService.safePdfName(".hidden"));
    }

    // ---- My submissions ---------------------------------------------------------

    @Test
    void savesTheZoteroIdInTheConfiguredCustomFieldAsANumber() {
        openProjectCreates("4821");

        service.submit(request(), null);

        verify(openProjectService).createWorkPackage(anyString(), anyString(), anyString(), anyString(), any(),
                eq(Map.of("customField12", new BigInteger("1234567"))));
    }

    @Test
    void submitsWithoutTheCustomFieldWhenNoneIsConfigured() {
        service.zoteroUserField = "";
        openProjectCreates("4821");

        Sci2CodeSubmissionResponse response = service.submit(request(), null);

        assertEquals(Outcome.CREATED, response.outcome());
        verify(openProjectService).createWorkPackage(anyString(), anyString(), anyString(), anyString(), any(),
                eq(Map.of()));
    }

    @Test
    void listReadsTheUsersWorkPackagesFromOpenProject() {
        when(openProjectService.findWorkPackagesByCustomField("SHW", "customField12", "1234567",
                Sci2CodeSubmissionService.MAX_LISTED_SUBMISSIONS)).thenReturn(List.of(
                new OpenProjectService.WorkPackageSummary("6906", "Quick Log recurrence", "In progress",
                        "https://openproject.test/work_packages/6906", "2026-12-18T05:12:00Z")));

        Sci2CodeSubmissionList list = service.listSubmissions(" 1234567 ");

        assertEquals(Sci2CodeSubmissionList.Outcome.LOADED, list.outcome());
        assertTrue(list.liveStatus());
        assertEquals(List.of(new Sci2CodeSubmissionList.Item("6906", "Quick Log recurrence", "In progress",
                "https://openproject.test/work_packages/6906", "2026-12-18T05:12:00Z")), list.submissions());
    }

    @Test
    void listReportsFailureWhenOpenProjectDoesNotAnswer() {
        when(openProjectService.findWorkPackagesByCustomField(anyString(), anyString(), anyString(), anyInt()))
                .thenThrow(new IllegalStateException("timeout"));

        Sci2CodeSubmissionList list = service.listSubmissions("1234567");

        assertEquals(Sci2CodeSubmissionList.Outcome.FAILED, list.outcome());
        assertFalse(list.liveStatus());
        assertTrue(list.submissions().isEmpty());
    }

    @Test
    void listIsNotConfiguredWithoutAValidZoteroField() {
        service.zoteroUserField = "Zotero user ID";

        assertEquals(Sci2CodeSubmissionList.Outcome.NOT_CONFIGURED, service.listSubmissions("1234567").outcome());
        verify(openProjectService, never()).findWorkPackagesByCustomField(anyString(), anyString(), anyString(), anyInt());
    }

    @Test
    void listRejectsAMissingOrNonNumericZoteroId() {
        assertThrows(IllegalArgumentException.class, () -> service.listSubmissions(null));
        assertThrows(IllegalArgumentException.class, () -> service.listSubmissions("abc"));
    }
}