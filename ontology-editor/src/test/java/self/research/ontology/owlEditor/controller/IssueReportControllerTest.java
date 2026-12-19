package self.research.ontology.owlEditor.controller;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletRequest;
import self.research.ontology.owlEditor.model.IssueReport;
import self.research.ontology.owlEditor.service.IssueReportService;
import self.research.ontology.owlEditor.service.OpenProjectService;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class IssueReportControllerTest {

    @Mock
    private IssueReportService issueReportService;

    private IssueReportController controller;

    @BeforeEach
    void setUp() {
        MockitoAnnotations.openMocks(this);
        controller = new IssueReportController(issueReportService);
    }

    @Test
    void reportIssueReturnsIssueKeyAndUrlOnSuccess() {
        when(issueReportService.submitIssueReport(any(), any())).thenReturn(
                IssueReportService.IssueReportResult.builder()
                        .success(true)
                        .message("Bug reported successfully")
                        .issueReportId("issue-1")
                        .issueKey("42")
                        .issueUrl("https://openproject.test/work_packages/42")
                        .build());

        ResponseEntity<Map<String, Object>> response = controller.reportIssue(
                new MockHttpServletRequest(), "title", "description", null, "person@example.com", null, null,
                null, null, null, null, null, null, "Bug", null, null);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        Map<String, Object> body = response.getBody();
        assertEquals("42", body.get("issueKey"));
        assertEquals("https://openproject.test/work_packages/42", body.get("issueUrl"));
        assertFalse(body.containsKey("jiraIssueKey"));
        assertFalse(body.containsKey("jiraIssueUrl"));
    }

    @Test
    void reportIssueReturnsTrackerFailureReasonWhenTrackerFailedButSavedLocally() {
        when(issueReportService.submitIssueReport(any(), any())).thenReturn(
                IssueReportService.IssueReportResult.builder()
                        .success(true)
                        .message("Issue saved locally but failed to create OpenProject ticket. Our team has been notified.")
                        .issueReportId("issue-1")
                        .trackerFailureReason("OpenProject rejected the API token (401)")
                        .build());

        ResponseEntity<Map<String, Object>> response = controller.reportIssue(
                new MockHttpServletRequest(), "title", "description", null, "person@example.com", null, null,
                null, null, null, null, null, null, "Bug", null, null);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals("OpenProject rejected the API token (401)", response.getBody().get("trackerFailureReason"));
        assertFalse(response.getBody().containsKey("jiraFailureReason"));
    }

    @Test
    void reportIssueReturnsBadRequestWhenValidationFails() {
        when(issueReportService.submitIssueReport(any(), any())).thenReturn(
                IssueReportService.IssueReportResult.builder()
                        .success(false)
                        .message("Title is required")
                        .build());

        ResponseEntity<Map<String, Object>> response = controller.reportIssue(
                new MockHttpServletRequest(), "", "description", null, "person@example.com", null, null,
                null, null, null, null, null, null, "Bug", null, null);

        assertEquals(HttpStatus.BAD_REQUEST, response.getStatusCode());
    }

    @Test
    void reportIssueRejectsMissingEmailWhenNotSignedIn() {
        ResponseEntity<Map<String, Object>> response = controller.reportIssue(
                new MockHttpServletRequest(), "title", "description", null, null, null, null,
                null, null, null, null, null, null, "Bug", null, null);

        assertEquals(HttpStatus.BAD_REQUEST, response.getStatusCode());
        assertFalse((Boolean) response.getBody().get("success"));
        verify(issueReportService, never()).submitIssueReport(any(), any());
    }

    @Test
    void reportIssueRejectsInvalidEmailWhenNotSignedIn() {
        ResponseEntity<Map<String, Object>> response = controller.reportIssue(
                new MockHttpServletRequest(), "title", "description", null, "not-an-email", null, null,
                null, null, null, null, null, null, "Task", null, null);

        assertEquals(HttpStatus.BAD_REQUEST, response.getStatusCode());
        verify(issueReportService, never()).submitIssueReport(any(), any());
    }

    @Test
    void reportIssueAcceptsSignedInUserWithoutContactEmail() {
        when(issueReportService.submitIssueReport(any(), any())).thenReturn(
                IssueReportService.IssueReportResult.builder().success(true).message("ok").build());
        MockHttpServletRequest request = new MockHttpServletRequest();
        String payload = Base64.getUrlEncoder().withoutPadding()
                .encodeToString("{\"sub\":\"alice\",\"email\":\"alice@example.com\"}".getBytes(StandardCharsets.UTF_8));
        request.addHeader("Authorization", "Bearer header." + payload + ".signature");

        ResponseEntity<Map<String, Object>> response = controller.reportIssue(
                request, "title", "description", null, null, null, null,
                null, null, null, null, null, null, "Bug", null, null);

        assertEquals(HttpStatus.OK, response.getStatusCode());
    }

    @Test
    void reportIssueAcceptsNormalAndTrimmedContactEmails() {
        when(issueReportService.submitIssueReport(any(), any())).thenReturn(
                IssueReportService.IssueReportResult.builder().success(true).message("ok").build());

        for (String email : List.of("first.last+tag@mail.example.co.uk", "  person@example.com  ")) {
            ResponseEntity<Map<String, Object>> response = controller.reportIssue(
                    new MockHttpServletRequest(), "title", "description", null, email, null, null,
                    null, null, null, null, null, null, "Bug", null, null);
            assertEquals(HttpStatus.OK, response.getStatusCode(), email);
        }
    }

    @Test
    void reportIssueRefusesOverlongAndCraftedEmailsQuickly() {
        String tooLong = "a".repeat(250) + "@b.co";
        String crafted = "a@" + ".".repeat(200_000) + "@";

        long started = System.nanoTime();
        for (String email : List.of(tooLong, crafted, "a@b")) {
            ResponseEntity<Map<String, Object>> response = controller.reportIssue(
                    new MockHttpServletRequest(), "title", "description", null, email, null, null,
                    null, null, null, null, null, null, "Bug", null, null);
            assertEquals(HttpStatus.BAD_REQUEST, response.getStatusCode());
        }

        assertTrue((System.nanoTime() - started) / 1_000_000 < 500);
        verify(issueReportService, never()).submitIssueReport(any(), any());
    }

    @Test
    void reportIssueCutsAnOverlongTitle() {
        when(issueReportService.submitIssueReport(any(), any())).thenReturn(
                IssueReportService.IssueReportResult.builder().success(true).message("ok").build());

        controller.reportIssue(new MockHttpServletRequest(), "t".repeat(5_000), "description", null,
                "person@example.com", null, null, null, null, null, null, null, null, "Bug", null, null);

        org.mockito.ArgumentCaptor<IssueReport> captor = org.mockito.ArgumentCaptor.forClass(IssueReport.class);
        verify(issueReportService).submitIssueReport(captor.capture(), any());
        assertEquals(300, captor.getValue().getTitle().length());
    }

    @Test
    void getUserIssueReportsReturnsRepositoryResults() {
        when(issueReportService.getUserIssueReports("a@b.com"))
                .thenReturn(List.of(IssueReport.builder().id("issue-1").build()));

        ResponseEntity<List<IssueReport>> response = controller.getUserIssueReports("a@b.com", "A@b.com");

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(1, response.getBody().size());
    }

    @Test
    void getUserIssueReportsRefusesAnotherUsersReports() {
        ResponseEntity<List<IssueReport>> response = controller.getUserIssueReports("victim@b.com", "mallory@b.com");

        assertEquals(HttpStatus.FORBIDDEN, response.getStatusCode());
        verify(issueReportService, never()).getUserIssueReports(any());
    }

    @Test
    void reportIssueCutsVeryLongTextBeforeStoringIt() {
        when(issueReportService.submitIssueReport(any(), any())).thenReturn(
                IssueReportService.IssueReportResult.builder().success(true).message("ok").build());

        controller.reportIssue(new MockHttpServletRequest(), "title", "d".repeat(500_000), "s".repeat(500_000),
                "person@example.com", null, null, null, "e".repeat(900_000), null, null, null, null, "Bug", null, null);

        org.mockito.ArgumentCaptor<IssueReport> stored = org.mockito.ArgumentCaptor.forClass(IssueReport.class);
        verify(issueReportService).submitIssueReport(stored.capture(), any());
        assertEquals(20_000, stored.getValue().getDescription().length());
        assertEquals(20_000, stored.getValue().getStepsToReproduce().length());
        assertEquals(200_000, stored.getValue().getErrorLogs().length());
    }

    @Test
    void theReporterIsRecordedByUserIdNotByEmailName() {
        when(issueReportService.submitIssueReport(any(), any())).thenReturn(
                IssueReportService.IssueReportResult.builder().success(true).message("ok").build());
        MockHttpServletRequest request = new MockHttpServletRequest();
        String payload = Base64.getUrlEncoder().withoutPadding().encodeToString(
                "{\"sub\":\"alice@example.com\",\"email\":\"alice@example.com\",\"userId\":\"u-1\"}".getBytes(StandardCharsets.UTF_8));
        request.addHeader("Authorization", "Bearer header." + payload + ".signature");

        controller.reportIssue(request, "title", "description", null, null, null, null, null, null, null, null, null,
                null, "Bug", null, null);

        org.mockito.ArgumentCaptor<IssueReport> stored = org.mockito.ArgumentCaptor.forClass(IssueReport.class);
        verify(issueReportService).submitIssueReport(stored.capture(), any());
        assertEquals("u-1", stored.getValue().getReporterUsername());
        assertEquals("alice@example.com", stored.getValue().getReporterEmail());
    }

    @Test
    void validateOpenProjectConnectionReturnsProjectName() {
        when(issueReportService.validateOpenProjectConnection()).thenReturn(
                OpenProjectService.OpenProjectValidationResult.builder()
                        .success(true)
                        .message("Successfully connected to OpenProject project: Demo")
                        .projectName("Demo")
                        .build());

        ResponseEntity<Map<String, Object>> response = controller.validateOpenProjectConnection();

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertTrue((Boolean) response.getBody().get("success"));
        assertEquals("Demo", response.getBody().get("projectName"));
    }

    @Test
    void listingReportsWithoutAnIdentityIsRefusedInsteadOfFailing() {
        ResponseEntity<List<IssueReport>> response = controller.getUserIssueReports("alice@example.com", null);

        assertEquals(HttpStatus.FORBIDDEN, response.getStatusCode());
        verify(issueReportService, never()).getUserIssueReports(any());
    }
}
