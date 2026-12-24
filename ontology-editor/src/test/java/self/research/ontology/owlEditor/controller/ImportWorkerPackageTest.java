package self.research.ontology.owlEditor.controller;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Optional;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import self.research.ontology.owlEditor.dto.ImportWorkerRequest;
import self.research.ontology.owlEditor.service.BlobFileService;
import self.research.ontology.owlEditor.service.BlobResource;
import self.research.ontology.owlEditor.service.ProjectImportService;
import self.research.ontology.owlEditor.service.ProjectMetadataService;
import self.research.ontology.owlEditor.service.StorageManager;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ImportWorkerPackageTest {
    @TempDir Path project;

    @ParameterizedTest
    @ValueSource(strings = {"sub/root.owl", "../ontology.original.owl"})
    void rejectedPackageKeepsOldFilesAndCleansTemporaryCopy(String root) throws Exception {
        Path previous = Files.writeString(project.resolve("ontology.original.owl"), "old");
        Path archive = Files.writeString(project.resolve("ontology-package.zip"), "old");
        var bytes = new ByteArrayOutputStream();
        try (var zip = new ZipOutputStream(bytes)) {
            zip.putNextEntry(new ZipEntry("sub/root.owl"));
            zip.write(new byte[] { 12, 34 });
        }
        var blobs = mock(BlobFileService.class);
        var resource = mock(BlobResource.class);
        when(resource.getInputStream()).thenReturn(new ByteArrayInputStream(bytes.toByteArray()));
        when(blobs.getFileById("id")).thenReturn(Optional.of(resource));
        var storage = mock(StorageManager.class);
        when(storage.prepareProjectDir("project")).thenReturn(project);
        var service = mock(ProjectImportService.class);
        when(service.trySubmitImport(eq("project"), any(), isNull(), any())).thenAnswer(call -> {
            assertArrayEquals(new byte[] { 12, 34 }, Files.readAllBytes(call.getArgument(1, Path.class)));
            return false;
        });
        var controller = new ImportWorkerController(blobs, storage, service, mock(ProjectMetadataService.class));
        var request = new ImportWorkerRequest();
        request.setProjectId("project");
        request.setGridfsFileId("id");
        request.setReplacement(true);
        request.setPackageRoot(root);
        var response = controller.submit(request);
        if (root.startsWith("..")) {
            assertTrue(response.getStatusCode().isError());
            verifyNoInteractions(service);
        } else {
            assertEquals(409, response.getStatusCode().value());
        }
        assertEquals("old", Files.readString(previous));
        assertEquals("old", Files.readString(archive));
        try (var paths = Files.list(project)) {
            assertEquals(2, paths.count());
        }
    }
}
