package self.research.ontology.owlEditor.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class ReplacementUploadTest {
    @TempDir Path project;

    @Test
    void discardPreservesThePreviousFileAndOtherCandidates() throws Exception {
        Path original = Files.writeString(project.resolve("ontology.original.owl"), "old");
        Path first = Files.writeString(ReplacementUpload.target(project, true), "bad");
        Path second = Files.writeString(ReplacementUpload.target(project, true), "new");
        ReplacementUpload.bind(first, "candidate");
        ReplacementUpload.discard(first);
        assertFalse(Files.exists(first.getParent()));
        assertEquals("old", Files.readString(original));
        assertEquals("new", Files.readString(second));
    }

    @Test
    void onlyPublishChangesTheReferenceAndWorkingCopy() throws Exception {
        var metadata = mock(ProjectMetadataService.class);
        var storage = mock(StorageManager.class);
        when(storage.projectDir("p")).thenReturn(project);
        Path current = Files.writeString(project.resolve("ontology.current.owl"), "old");
        Path candidate = Files.writeString(ReplacementUpload.target(project, true), "new");
        ReplacementUpload.bind(candidate, "new-id");
        assertEquals("old", Files.readString(current));
        ReplacementUpload.publish(candidate, current, storage, metadata, "p");
        ReplacementUpload.discard(candidate);
        verify(metadata).setGridfsFileId("p", "new-id");
        assertEquals("new", Files.readString(current));
        assertEquals("new", Files.readString(project.resolve("ontology.original.owl")));
        assertFalse(Files.exists(candidate.getParent()));
    }

    @Test
    void partialStagingIsRejected() {
        assertThrows(IllegalStateException.class, () -> new ImportGraphSwap("urn:live").checkCount(2, 3));
    }

    @Test
    void cleanupNeverDeletesThePublishedFileEvenWhenItsTimestampIsOlder() throws Exception {
        Path current = Files.writeString(project.resolve("ontology.current.owl"), "new");
        Path stale = Files.writeString(project.resolve("ontology.current.ttl"), "old");
        self.research.ontology.owlEditor.upload.ReplacedFileCleanup.deleteStale(project, java.time.Instant.MAX, current);
        assertEquals("new", Files.readString(current));
        assertFalse(Files.exists(stale));
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(booleans = {true, false})
    void nestedPackageIsPublishedOnlyOnSuccess(boolean success) throws Exception {
        var metadata = mock(ProjectMetadataService.class);
        var storage = mock(StorageManager.class);
        when(storage.projectDir("p")).thenReturn(project);
        Path current = Files.writeString(project.resolve("ontology.current.owl"), "old");
        Path original = Files.writeString(project.resolve("ontology.original.owl"), "old");
        Path archive = Files.writeString(project.resolve("ontology-package.zip"), "old");
        Path library = Files.createDirectory(project.resolve("ontology-library"));
        Files.writeString(library.resolve("old.owl"), "old");
        Path source = Files.writeString(ReplacementUpload.target(project, true), "new");
        Files.writeString(source.resolveSibling("ontology-package.zip"), "new");
        Files.createDirectories(source.resolveSibling("ontology-library/sub"));
        Files.writeString(source.resolveSibling("ontology-library/sub/test.owl"), "new");
        assertThrows(java.io.IOException.class, () -> ReplacementUpload.recordRoot(source, Path.of("../ontology.original.owl")));
        ReplacementUpload.recordRoot(source, Path.of("sub/test.owl"));
        ReplacementUpload.bind(source, "id");
        assertEquals("old", Files.readString(archive));
        if (success) {
            ReplacementUpload.publish(source, current, storage, metadata, "p");
            assertEquals(library.resolve("sub"), ReplacementUpload.baseDirectory(source, current));
        } else {
            doThrow(new IllegalStateException()).when(metadata).setGridfsFileId("p", "id");
            assertThrows(IllegalStateException.class,
                    () -> ReplacementUpload.publish(source, current, storage, metadata, "p"));
        }
        ReplacementUpload.discard(source);
        for (Path path : java.util.List.of(current, original, archive)) {
            assertEquals(success ? "new" : "old", Files.readString(path));
        }
        assertEquals(success, Files.exists(library.resolve("sub/test.owl")));
        assertEquals(!success, Files.exists(library.resolve("old.owl")));
        assertFalse(Files.exists(source.getParent()));
    }
}
