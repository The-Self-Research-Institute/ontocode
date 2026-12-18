package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;
import org.springframework.mock.web.MockMultipartFile;
import self.research.ontology.owlEditor.dto.Sci2CodeSubmissionList;
import self.research.ontology.owlEditor.dto.Sci2CodeSubmissionRequest;
import self.research.ontology.owlEditor.dto.Sci2CodeSubmissionResponse;
import self.research.ontology.owlEditor.dto.Sci2CodeSubmissionResponse.Outcome;
import self.research.ontology.owlEditor.model.Sci2CodeSubmission;
import self.research.ontology.owlEditor.repository.Sci2CodeSubmissionRepository;

import java.nio.charset.StandardCharsets;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class Sci2CodeSubmissionServiceTest {

    private static final byte[] PDF = "%PDF-1.7 evidence".getBytes(StandardCharsets.US_ASCII);

    @Mock
    private OpenProjectService openProjectService;


    @Mock
    private Sci2CodeSubmissionRepository submissionRepository;

    private Sci2CodeSubmissionService service;

    @BeforeEach
    void setUp() {
        MockitoAnnotations.openMocks(this);
        service = new Sci2CodeSubmissionService(openProjectService, submissionRepository);
        service.projectId = "SHW";
        service.workPackageType = "Feature";
        service.parentWorkPackage = "SCI2CODE-11";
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
        when(openProjectService.createWorkPackage(anyString(), anyString(), anyString(), anyString(),any())).thenReturn(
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
        verify(openProjectService).createWorkPackage(eq("SHW"), eq("Quick Log recurrence"), description.capture(), eq("Feature"), eq("SCI2CODE-11"));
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
        verify(openProjectService, never()).createWorkPackage(anyString(), anyString(), anyString(), anyString(), any());
    }

    @Test
    void rejectsAFileThatIsNotReallyAPdf() {
        Sci2CodeSubmissionResponse response = service.submit(request(), pdf("evidence.pdf",
                "<html>not a pdf</html>".getBytes(StandardCharsets.UTF_8)));

        assertEquals(Outcome.REJECTED, response.outcome());
        assertEquals("This file is not a PDF.", response.fieldErrors().get("evidencePdf"));
        verify(openProjectService, never()).createWorkPackage(anyString(), anyString(), anyString(), anyString(), any());
    }

    @Test
    void refusesWhenNoSci2CodeProjectIsConfigured() {
        service.projectId = "";

        Sci2CodeSubmissionResponse response = service.submit(request(), null);

        assertEquals(Outcome.NOT_CONFIGURED, response.outcome());
        verify(openProjectService, never()).createWorkPackage(anyString(), anyString(), anyString(), anyString(), any());
    }

    @Test
    void reportsFailureWhenOpenProjectDoesNotCreateTheWorkPackage() {
        when(openProjectService.createWorkPackage(anyString(), anyString(), anyString(), anyString(), any())).thenReturn(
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




    @Test
    void recordsWhoSubmittedTheCreatedWorkPackage() {
        openProjectCreates("4821");
        when(openProjectService.uploadAttachment(anyString(), anyString(), any())).thenReturn(true);

        service.submit(request(), pdf("evidence.pdf", PDF));

        ArgumentCaptor<Sci2CodeSubmission> saved = ArgumentCaptor.forClass(Sci2CodeSubmission.class);
        verify(submissionRepository).save(saved.capture());
        Sci2CodeSubmission row = saved.getValue();
        assertEquals("1234567", row.getZoteroUserId());
        assertEquals("kavi_bs", row.getZoteroUsername());
        assertEquals("4821", row.getWorkPackageId());
        assertEquals("https://openproject.test/work_packages/4821", row.getWorkPackageUrl());
        assertEquals("Quick Log recurrence", row.getTitle());
        assertEquals("Quick Log", row.getFeatureArea());
        assertEquals("10.1111/cdev.13890", row.getDoi());
        assertEquals(Boolean.TRUE, row.getAttachmentUploaded());
    }

    @Test
    void aFailedSaveStillAnswersCreated() {
        openProjectCreates("4821");
        when(submissionRepository.save(any())).thenThrow(new IllegalStateException("database down"));

        Sci2CodeSubmissionResponse response = service.submit(request(), null);

        assertEquals(Outcome.CREATED, response.outcome());
        assertEquals("4821", response.workPackageId());
    }

    @Test
    void nothingIsRecordedWhenNoWorkPackageWasCreated() {
        when(openProjectService.createWorkPackage(anyString(), anyString(), anyString(), anyString(), any())).thenReturn(
                OpenProjectService.OpenProjectIssueResult.builder().success(false).errorMessage("500").build());

        service.submit(request(), null);
        service.submit(new Sci2CodeSubmissionRequest("abc", "", "", "", "", "", ""), null);

        verifyNoInteractions(submissionRepository);
    }

 

    private static Sci2CodeSubmission saved(String workPackageId, String title) {
        return Sci2CodeSubmission.builder()
                .zoteroUserId("1234567")
                .workPackageId(workPackageId)
                .workPackageUrl("https://openproject.test/work_packages/" + workPackageId)
                .title(title)
                .featureArea("Quick Log")
                .createdAt(Instant.parse("2026-12-18T05:12:00Z"))
                .build();
    }

    @Test
    void listShowsCurrentTitleAndStatusAndMarksMissingWorkPackages() {
        when(submissionRepository.findByZoteroUserId("1234567", Sci2CodeSubmissionService.MAX_LISTED_SUBMISSIONS))
                .thenReturn(List.of(saved("6906", "Old title"), saved("6905", "Deleted one")));
        when(openProjectService.findWorkPackages(List.of("6906", "6905"))).thenReturn(
                Map.of("6906", new OpenProjectService.WorkPackageSummary("6906", "New title", "In progress")));

        Sci2CodeSubmissionList list = service.listSubmissions(" 1234567 ");

        assertTrue(list.liveStatus());
        Sci2CodeSubmissionList.Item current = list.submissions().get(0);
        assertEquals("6906", current.workPackageId());
        assertEquals("New title", current.title());
        assertEquals("In progress", current.status());
        assertEquals("2026-12-18T05:12:00Z", current.createdAt());
        assertEquals("Quick Log", current.featureArea());
        assertTrue(current.available());
        Sci2CodeSubmissionList.Item deleted = list.submissions().get(1);
        assertEquals("Deleted one", deleted.title());
        assertEquals("", deleted.status());
        assertFalse(deleted.available());
    }

    @Test
    void listFallsBackToSavedTitlesWhenOpenProjectFails() {
        when(submissionRepository.findByZoteroUserId(anyString(), anyInt()))
                .thenReturn(List.of(saved("6906", "Saved title")));
        when(openProjectService.findWorkPackages(anyCollection())).thenThrow(new IllegalStateException("timeout"));

        Sci2CodeSubmissionList list = service.listSubmissions("1234567");

        assertFalse(list.liveStatus());
        Sci2CodeSubmissionList.Item item = list.submissions().getFirst();
        assertEquals("Saved title", item.title());
        assertEquals("", item.status());
        assertTrue(item.available(), "not asked is not the same as deleted");
    }

    @Test
    void emptyListDoesNotAskOpenProject() {
        when(submissionRepository.findByZoteroUserId(anyString(), anyInt())).thenReturn(List.of());

        Sci2CodeSubmissionList list = service.listSubmissions("1234567");

        assertTrue(list.liveStatus());
        assertTrue(list.submissions().isEmpty());
        verify(openProjectService, never()).findWorkPackages(anyCollection());
    }

    @Test
    void listRejectsAMissingOrNonNumericZoteroId() {
        assertThrows(IllegalArgumentException.class, () -> service.listSubmissions(null));
        assertThrows(IllegalArgumentException.class, () -> service.listSubmissions("abc"));
        verifyNoInteractions(submissionRepository);
    }

}