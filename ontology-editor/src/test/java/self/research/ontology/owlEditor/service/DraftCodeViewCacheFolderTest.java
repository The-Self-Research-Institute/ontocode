package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class DraftCodeViewCacheFolderTest {

    private static final String PROJECT = "proj-1";

    @TempDir
    Path root;

    private SparqlDatasetService datasetService;
    private StorageManager storage;
    private Path projectDir;

    @BeforeEach
    void setUp() throws Exception {
        datasetService = mock(SparqlDatasetService.class);
        storage = new StorageManager(root.toString(), datasetService);
        projectDir = storage.prepareProjectDir(PROJECT);
        when(datasetService.exportDraftGraphContent(eq(PROJECT), anyString(), any())).thenReturn("<rdf:RDF/>");
    }

    @Test
    void clearingANormalUsersCacheDeletesOnlyThatUsersFiles() throws Exception {
        Path mine = storage.ensureDraftCodeViewFile(PROJECT, "user-1", "turtle");
        Path other = storage.ensureDraftCodeViewFile(PROJECT, "user-2", "turtle");

        storage.bumpDraftGraphVersion(PROJECT, "user-1");

        assertTrue(Files.notExists(mine));
        assertTrue(Files.exists(other));
    }

    @ParameterizedTest
    @ValueSource(strings = {".", "..", "...", "....", "./", "../"})
    void aUserIdMadeOfDotsNeverEmptiesTheProjectFolder(String userId) throws Exception {
        Path original = projectDir.resolve("ontology.original.owl");
        Files.writeString(original, "project data");
        Path cacheRoot = projectDir.resolve("codeview-cache-draft");
        Files.createDirectories(cacheRoot);

        storage.bumpDraftGraphVersion(PROJECT, userId);
        Path file = storage.ensureDraftCodeViewFile(PROJECT, userId, "turtle");
        storage.bumpDraftGraphVersion(PROJECT, userId);

        assertTrue(Files.exists(original));
        assertEquals("project data", Files.readString(original));
        assertTrue(file.normalize().startsWith(cacheRoot));
        assertTrue(!file.getParent().equals(cacheRoot));
    }

    @Test
    void emailStyleIdsKeepTheirFolderName() throws Exception {
        Path file = storage.ensureDraftCodeViewFile(PROJECT, "a.b@c.d", "turtle");

        assertEquals("a.b@c.d", file.getParent().getFileName().toString());
    }

    @Test
    void blankIdsStillUseTheAnonymousFolder() throws Exception {
        Path file = storage.ensureDraftCodeViewFile(PROJECT, " ", "turtle");

        assertEquals("anonymous", file.getParent().getFileName().toString());
    }
}
