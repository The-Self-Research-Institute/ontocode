package self.research.ontology.owlEditor.controller;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import org.mockito.Mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import org.mockito.MockitoAnnotations;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import self.research.ontology.owlEditor.dto.Sci2CodeSubmissionList;
import self.research.ontology.owlEditor.dto.Sci2CodeSubmissionRequest;
import self.research.ontology.owlEditor.dto.Sci2CodeSubmissionResponse;
import self.research.ontology.owlEditor.service.Sci2CodeSubmissionService;

class Sci2CodeSubmissionControllerTest {

    @Mock
    private Sci2CodeSubmissionService submissionService;

    private Sci2CodeSubmissionController controller;

    private final Sci2CodeSubmissionRequest request = new Sci2CodeSubmissionRequest(
            "1234567", "kavi_bs", "Title", "Description", "", "", "");

    @BeforeEach
    void setUp() {
        MockitoAnnotations.openMocks(this);
        controller = new Sci2CodeSubmissionController(submissionService);
    }

    @Test
    void createdWorkPackageAnswers201WithTheServiceResponse() {
        Sci2CodeSubmissionResponse created = Sci2CodeSubmissionResponse.created(
                "4821", "https://openproject.test/work_packages/4821", true);
        when(submissionService.submit(any(), any())).thenReturn(created);

        ResponseEntity<Sci2CodeSubmissionResponse> response = controller.submit(request, null);

        assertEquals(HttpStatus.CREATED, response.getStatusCode());
        assertSame(created, response.getBody());
    }

    @Test
    void eachOutcomeMapsToItsHttpStatus() {
        assertEquals(HttpStatus.BAD_REQUEST, statusOf(Sci2CodeSubmissionResponse.rejected(Map.of("doi", "Bad DOI"))));
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, statusOf(Sci2CodeSubmissionResponse.notConfigured()));
        assertEquals(HttpStatus.BAD_GATEWAY, statusOf(Sci2CodeSubmissionResponse.failed("OpenProject returned 500")));
    }

    private HttpStatus statusOf(Sci2CodeSubmissionResponse serviceResponse) {
        when(submissionService.submit(any(), any())).thenReturn(serviceResponse);
        return HttpStatus.valueOf(controller.submit(request, null).getStatusCode().value());
    }


    @Test
    void listAnswers200WithTheUsersSubmissions() {
        Sci2CodeSubmissionList list = Sci2CodeSubmissionList.loaded(List.of());
        when(submissionService.listSubmissions("1234567")).thenReturn(list);

        ResponseEntity<?> response = controller.listSubmissions("1234567");

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertSame(list, response.getBody());
    }

    @Test
    void listAnswers400ForAMissingOrNonNumericZoteroId() {
        assertEquals(HttpStatus.BAD_REQUEST, controller.listSubmissions(null).getStatusCode());
        assertEquals(HttpStatus.BAD_REQUEST, controller.listSubmissions("abc").getStatusCode());
        verify(submissionService, never()).listSubmissions(anyString());
    }


    @Test
    void listAnswers503WhenNotConfiguredAnd502WhenOpenProjectFails() {
        when(submissionService.listSubmissions("1234567")).thenReturn(Sci2CodeSubmissionList.notConfigured());
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, controller.listSubmissions("1234567").getStatusCode());

        when(submissionService.listSubmissions("1234567")).thenReturn(Sci2CodeSubmissionList.failed());
        assertEquals(HttpStatus.BAD_GATEWAY, controller.listSubmissions("1234567").getStatusCode());
    }

}