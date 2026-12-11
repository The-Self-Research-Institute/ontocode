package self.research.ontology.owlEditor.controller;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.mock.web.MockHttpServletRequest;
import self.research.ontology.owlEditor.service.DraftNotReadyException;
import self.research.ontology.owlEditor.service.OntologyMetadataService;
import self.research.ontology.owlEditor.service.OntologyMutationService;
import self.research.ontology.owlEditor.service.OwlApiFastPathSupport;
import self.research.ontology.owlEditor.service.ProjectImportService;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;

class OntologyMetadataControllerDraftNotReadyTest {

    private final OntologyMetadataService metadata = mock(OntologyMetadataService.class);
    private OntologyMetadataController controller;

    @BeforeEach
    void setUp() {
        controller = new OntologyMetadataController(metadata, mock(SimpMessagingTemplate.class),
                mock(ProjectImportService.class), mock(OntologyMutationService.class), mock(OwlApiFastPathSupport.class), null);
    }

    @Test
    void addingAnAnnotationBeforeTheDraftCopyIsReadyLeavesItToTheConflictHandler() {
        doThrow(new DraftNotReadyException()).when(metadata)
                .addOntologyAnnotation(anyString(), anyString(), any(), any(), any(), anyBoolean(), any(), any());

        assertThrows(DraftNotReadyException.class, () -> controller.addAnnotation("p1",
                Map.of("propertyIri", "http://purl.org/dc/terms/title", "value", "New", "draft", "true"),
                new MockHttpServletRequest()));
    }

    @Test
    void updatingAnAnnotationBeforeTheDraftCopyIsReadyLeavesItToTheConflictHandler() {
        doThrow(new DraftNotReadyException()).when(metadata)
                .updateOntologyAnnotation(anyString(), anyString(), any(), any(), any(), any(), anyString(), anyBoolean(), any(), any());

        assertThrows(DraftNotReadyException.class, () -> controller.updateAnnotation("p1",
                Map.of("propertyIri", "http://purl.org/dc/terms/title", "oldValue", "Old", "newValue", "New", "draft", "true"),
                new MockHttpServletRequest()));
    }

    @Test
    void deletingAnAnnotationBeforeTheDraftCopyIsReadyLeavesItToTheConflictHandler() {
        doThrow(new DraftNotReadyException()).when(metadata)
                .deleteOntologyAnnotation(anyString(), anyString(), anyString(), any(), anyBoolean(), any(), any());

        assertThrows(DraftNotReadyException.class, () -> controller.deleteAnnotation("p1",
                "http://purl.org/dc/terms/title", "Old", null, true, null, null, new MockHttpServletRequest()));
    }
}
