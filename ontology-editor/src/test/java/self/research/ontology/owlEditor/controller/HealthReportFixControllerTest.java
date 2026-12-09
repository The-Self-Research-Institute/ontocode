package self.research.ontology.owlEditor.controller;

import org.junit.jupiter.api.Test;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletRequest;
import self.research.ontology.owlEditor.config.EditorApiAuthInterceptor;
import self.research.ontology.owlEditor.service.HealthLabelGuard;
import self.research.ontology.owlEditor.service.HealthReportService;
import self.research.ontology.owlEditor.service.ProjectAuthorization;
import self.research.ontology.owlEditor.service.ProjectWriteLockRegistry;
import self.research.ontology.owlEditor.service.WorkspaceOwnershipService;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class HealthReportFixControllerTest {
    private final HealthReportService reports = mock(HealthReportService.class);
    private final ProjectAuthorization authorization = mock(ProjectAuthorization.class);
    private final WorkspaceOwnershipService ownership = mock(WorkspaceOwnershipService.class);
    private final ProjectWriteLockRegistry locks = new ProjectWriteLockRegistry();
    private final HealthLabelGuard labels = mock(HealthLabelGuard.class);
    private final OntologyCrudController mutations = mock(OntologyCrudController.class);
    private final HealthReportFixController controller =
            new HealthReportFixController(reports, authorization, ownership, locks, labels, mutations);

    @Test
    void rejectsPresentLabelWithoutWriting() {
        when(reports.labelFix("project", "report", "issue", "viewer", false))
                .thenReturn(new HealthReportService.LabelFix("urn:example:Bird", "1"));

        var response = controller.fix("project", "report", "issue", label(), false, request());

        assertEquals(409, response.getStatusCode().value());
        assertEquals("STALE_REPORT", ((Map<?, ?>) response.getBody()).get("code"));
        verifyNoInteractions(mutations);
        verify(reports, never()).markFixed(anyString());
    }

    @Test
    void appliesOneNormalAnnotationAndReturnsItsUndoId() {
        when(reports.labelFix("project", "report", "issue", "viewer", false))
                .thenReturn(new HealthReportService.LabelFix("urn:example:Bird", "1"));
        when(reports.revisionAfterFix("project", "viewer", false, "1")).thenReturn("2");
        when(labels.canAdd("project", "urn:example:Bird", false, null)).thenReturn(true);
        doReturn(ResponseEntity.ok(Map.of("undoable", true, "changeSetId", "undo-one")))
                .when(mutations).mutate(eq("project"), any(), eq(false), any());

        var response = controller.fix("project", "report", "issue", label(), false, request());

        assertEquals(200, response.getStatusCode().value());
        assertEquals("undo-one", ((Map<?, ?>) response.getBody()).get("changeSetId"));
        verify(mutations).mutate(eq("project"), argThat(batch -> {
            var op = batch.ops().getFirst();
            return batch.ops().size() == 1 && op.type().equals("addAnnotation")
                    && op.property().equals(HealthLabelGuard.LABEL) && op.iri().equals("urn:example:Bird")
                    && op.value().equals("Bird") && op.language().equals("en");
        }), eq(false), any());
        verify(reports).markFixed("report");
    }

    @Test
    void viewerCannotLookUpOrApplyFix() {
        when(ownership.isViewerInProject("viewer", "project")).thenReturn(true);
        assertTrue(controller.fix("project", "report", "issue", label(), false, request())
                .getStatusCode().is4xxClientError());
        verifyNoInteractions(reports, labels, mutations);
    }

    private static HealthReportFixController.LabelInput label() {
        return new HealthReportFixController.LabelInput(" Bird ", "en");
    }

    private static MockHttpServletRequest request() {
        var request = new MockHttpServletRequest();
        request.setAttribute(EditorApiAuthInterceptor.VERIFIED_USER_ID_ATTRIBUTE, "viewer");
        return request;
    }
}
