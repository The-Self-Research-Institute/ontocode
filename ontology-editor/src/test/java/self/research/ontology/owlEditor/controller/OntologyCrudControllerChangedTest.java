package self.research.ontology.owlEditor.controller;

import org.junit.jupiter.api.Test;
import org.springframework.http.ResponseEntity;
import self.research.ontology.owlEditor.service.DraftTrackingService;
import self.research.ontology.owlEditor.service.ExactChangeRecorder;
import self.research.ontology.owlEditor.service.OntologyMutationService;
import self.research.ontology.owlEditor.service.ProjectMetadataService;
import self.research.ontology.owlEditor.service.ProjectWriteLockRegistry;
import self.research.ontology.owlEditor.service.collaboration.CollaborativeEditService;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class OntologyCrudControllerChangedTest {

    private static final OntologyMutationService.MutationOp EDIT = new OntologyMutationService.MutationOp(
            "updateAnnotation", "http://x/A", null, null, "http://www.w3.org/2000/01/rdf-schema#label", "New", null,
            null, null, null, null, "Old", null, null, null);

    private ResponseEntity<?> mutateAnswering(java.util.function.Supplier<String> recorderAnswer, boolean draft) {
        ExactChangeRecorder recorder = mock(ExactChangeRecorder.class);
        when(recorder.recordGrouped(anyString(), anyBoolean(), anyString(), anyString(), any(), any()))
                .thenAnswer(invocation -> recorderAnswer.get());
        OntologyCrudController controller = new OntologyCrudController(mock(OntologyMutationService.class),
                mock(DraftTrackingService.class), mock(CollaborativeEditService.class), mock(ProjectMetadataService.class),
                new ProjectWriteLockRegistry(), recorder);
        return controller.mutate("proj--file", new OntologyCrudController.MutationRequest(List.of(EDIT), "u1", "User", "s1"),
                draft, null);
    }

    @Test
    @SuppressWarnings("unchecked")
    void aPublicEditThatMatchedNothingAnswersChangedFalse() {
        ExactChangeRecorder.consumeNothingChanged();

        Map<String, Object> body = (Map<String, Object>) mutateAnswering(() -> {
            ExactChangeRecorder.noteNothingChanged();
            return null;
        }, false).getBody();

        assertEquals(true, body.get("success"));
        assertEquals(false, body.get("changed"));
        assertEquals(false, body.get("undoable"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void aPublicEditThatChangedSomethingAnswersChangedTrue() {
        ExactChangeRecorder.consumeNothingChanged();

        Map<String, Object> body = (Map<String, Object>) mutateAnswering(() -> "cs-1", false).getBody();

        assertEquals(true, body.get("changed"));
        assertEquals(true, body.get("undoable"));
        assertEquals("cs-1", body.get("changeSetId"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void aPrivateDraftEditThatMatchedNothingAnswersChangedFalseToo() {
        ExactChangeRecorder.consumeNothingChanged();

        Map<String, Object> body = (Map<String, Object>) mutateAnswering(() -> {
            ExactChangeRecorder.noteNothingChanged();
            return null;
        }, true).getBody();

        assertEquals(false, body.get("changed"));
        assertEquals(true, body.get("draft"));
    }
}
