package self.research.ontology.owlEditor.controller;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.http.ResponseEntity;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.mock.web.MockMultipartFile;
import self.research.ontology.owlEditor.config.CallerIdentity;
import self.research.ontology.owlEditor.repository.DraftChangeRepository;
import self.research.ontology.owlEditor.repository.FileMetadataRepository;
import self.research.ontology.owlEditor.repository.ProjectRepository;
import self.research.ontology.owlEditor.service.BlobFileService;
import self.research.ontology.owlEditor.service.CodeViewReimportPipeline;
import self.research.ontology.owlEditor.service.DraftCopyService;
import self.research.ontology.owlEditor.service.DraftTrackingService;
import self.research.ontology.owlEditor.service.ImportWorkerDispatcher;
import self.research.ontology.owlEditor.service.OntologyExportJobService;
import self.research.ontology.owlEditor.service.OntologyHistoryService;
import self.research.ontology.owlEditor.service.OntologyPreparseService;
import self.research.ontology.owlEditor.service.ProjectAuthorization;
import self.research.ontology.owlEditor.service.ProjectImportService;
import self.research.ontology.owlEditor.service.ProjectMetadataService;
import self.research.ontology.owlEditor.service.ProjectShareService;
import self.research.ontology.owlEditor.service.ProjectWriteLockRegistry;
import self.research.ontology.owlEditor.service.SparqlDatasetService;
import self.research.ontology.owlEditor.service.StorageManager;

import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.time.Instant;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ProjectLoadControllerReplaceTest {

    private static final String OWNER = "me@x.org";

    @TempDir
    Path projectDir;

    private SparqlDatasetService datasets;
    private ImportWorkerDispatcher dispatcher;
    private ProjectLoadController controller;
    private Path saved;
    private ProjectMetadataService metadata;

    @BeforeEach
    void setUp() throws Exception {
        StorageManager storage = mock(StorageManager.class);
        BlobFileService blobs = mock(BlobFileService.class);
        metadata = mock(ProjectMetadataService.class);
        datasets = mock(SparqlDatasetService.class);
        dispatcher = mock(ImportWorkerDispatcher.class);
        when(storage.prepareProjectDir(any())).thenReturn(projectDir);
        when(storage.projectDir(any())).thenReturn(projectDir);
        when(blobs.storeFile(any(), any(), any(), any())).thenAnswer(call -> {
            try (InputStream in = call.getArgument(3)) {
                in.transferTo(java.io.OutputStream.nullOutputStream());
            }
            return "blob-1";
        });
        when(metadata.getExistingProjectId("pizza.ttl", OWNER)).thenReturn(Optional.of("proj-1"));
        controller = new ProjectLoadController(storage, metadata, mock(ProjectImportService.class), blobs,
                mock(ProjectShareService.class), mock(DraftTrackingService.class), mock(DraftCopyService.class),
                mock(OntologyHistoryService.class), mock(DraftChangeRepository.class), mock(SimpMessagingTemplate.class),
                datasets, mock(ProjectRepository.class), mock(OntologyPreparseService.class), dispatcher,
                mock(FileMetadataRepository.class), mock(OntologyExportJobService.class), mock(CodeViewReimportPipeline.class),
                new ProjectWriteLockRegistry(), mock(ProjectAuthorization.class));
        saved = projectDir.resolve("ontology.current.owl");
        Files.writeString(saved, "saved ontology");
        Files.setLastModifiedTime(saved, FileTime.from(Instant.now().minusSeconds(3600)));
    }

    private ResponseEntity<Map<String, Object>> replace() {
        return controller.upload("proj-1", new MockMultipartFile("file", "pizza.ttl", "text/turtle",
                        "<urn:a> <urn:p> <urn:b> .".getBytes()), OWNER, new CallerIdentity(null, OWNER), "replace",
                null, null, null, null, false);
    }

    @Test
    void aReplacementNeverClearsTheLiveGraphBeforeTheImportHasSucceeded() {
        replace();

        verify(datasets, never()).clearDataset(anyString());
    }

    @Test
    void theSavedFileSurvivesWhenTheReplacementCannotBeScheduled() {
        doThrow(new IllegalStateException("queue full")).when(dispatcher).dispatch(any(), any(), any(), any(), any(), any());

        try {
            replace();
        } catch (RuntimeException expected) {
            assertTrue(expected.getMessage().contains("queue full"));
        }

        assertTrue(Files.exists(saved));
        verify(datasets, never()).clearDataset(anyString());
    }

    @Test
    void acceptedDoesNotPublishAnUnvalidatedReplacement() throws Exception {
        Path original = projectDir.resolve("ontology.original.owl");
        Files.writeString(original, "previous source");
        ResponseEntity<Map<String, Object>> response = replace();

        assertTrue(response.getStatusCode().is2xxSuccessful());
        assertTrue(Files.exists(saved));
        org.junit.jupiter.api.Assertions.assertEquals("previous source", Files.readString(original));
        verify(metadata, never()).updateProjectMetadata(any(), any(), any(), any(), any(), any(), any());
    }

    @Test
    void existingProjectWithAnotherFilenameIsStillAReplacement() throws Exception {
        when(metadata.getExistingProjectId("pizza.ttl", OWNER)).thenReturn(Optional.empty());
        Path original = Files.writeString(projectDir.resolve("ontology.original.owl"), "previous");
        var response = replace();
        assertTrue(response.getStatusCode().is2xxSuccessful());
        assertTrue(Boolean.TRUE.equals(response.getBody().get("isReplacement")));
        org.junit.jupiter.api.Assertions.assertEquals("previous", Files.readString(original));
        verify(metadata, never()).updateProjectMetadata(any(), any(), any(), any(), any(), any(), any());
    }
}
