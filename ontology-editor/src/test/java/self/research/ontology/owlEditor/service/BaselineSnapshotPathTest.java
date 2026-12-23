package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;
import org.springframework.test.util.ReflectionTestUtils;
import self.research.ontology.owlEditor.repository.DraftSessionRepository;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.when;

class BaselineSnapshotPathTest {

    @Mock
    private SparqlDatasetService datasetService;
    @Mock
    private StorageManager storageManager;
    @Mock
    private DraftSessionRepository sessionRepository;
    @Mock
    private MainGraphRevisionService revisionService;
    @Mock
    private DraftBaselineStore baselineStore;
    @Mock
    private OntologyMergeService mergeService;

    @TempDir
    Path root;

    private Path projectOne;
    private Path projectTwo;
    private DraftPublishMergeService service;

    @BeforeEach
    void setUp() throws IOException {
        MockitoAnnotations.openMocks(this);
        projectOne = Files.createDirectories(root.resolve("projects").resolve("p1"));
        projectTwo = Files.createDirectories(root.resolve("projects").resolve("p2"));
        when(storageManager.projectDir("p1")).thenReturn(projectOne);
        when(storageManager.projectDir("p2")).thenReturn(projectTwo);
        service = new DraftPublishMergeService(datasetService, storageManager, mergeService, sessionRepository,
                revisionService);
        ReflectionTestUtils.setField(service, "baselineStore", baselineStore);
    }

    private List<Path> filesUnder(Path dir) throws IOException {
        try (Stream<Path> walk = Files.walk(dir)) {
            return walk.filter(Files::isRegularFile).toList();
        }
    }

    @Test
    void oddUserIdsStayInsideTheBaselinesFolder() throws IOException {
        String[] ids = {"../../outside", "a/b\\c", "..", ".", "pr-snapshot-../../x", "..\\..\\x", "x\u0000y",
                "C:\\Windows\\win.ini", "/etc/passwd", " ", ""};
        for (String id : ids) {
            String relative = service.writeBaselineFor("p1", id, "<rdf/>");
            Path written = projectOne.resolve(relative).normalize();
            assertTrue(written.startsWith(projectOne.resolve("baselines")), id + " escaped: " + written);
            assertTrue(Files.isRegularFile(written), id);
        }
        for (Path file : filesUnder(root)) {
            assertTrue(file.startsWith(projectOne.resolve("baselines")), "stray file " + file);
        }
    }

    @Test
    void nullUserIdIsStoredUnderAFixedName() throws IOException {
        String relative = service.writeBaselineFor("p1", null, "<rdf/>");
        assertEquals("baselines/anonymous.owl", relative);
    }

    @Test
    void twoProjectsNeverShareAFolder() throws IOException {
        service.writeBaselineFor("p1", "../p2/u", "<rdf/>");
        service.writeBaselineFor("p2", "../p1/u", "<rdf/>");
        assertEquals(1, filesUnder(projectOne).size());
        assertEquals(1, filesUnder(projectTwo).size());
        assertTrue(filesUnder(projectOne).get(0).startsWith(projectOne.resolve("baselines")));
        assertTrue(filesUnder(projectTwo).get(0).startsWith(projectTwo.resolve("baselines")));
    }

    @Test
    void projectPathsRejectsAnythingOutsideTheFolder() {
        assertThrows(IllegalArgumentException.class, () -> ProjectPaths.within(projectOne, "baselines/../../x.owl"));
        assertThrows(IllegalArgumentException.class, () -> ProjectPaths.within(projectOne, "../p2/x.owl"));
        assertThrows(IllegalArgumentException.class, () -> ProjectPaths.within(projectOne, ".."));
        assertThrows(IllegalArgumentException.class, () -> ProjectPaths.within(projectOne, "a\0b"));
        assertEquals(projectOne.resolve("baselines").resolve("ok.owl"),
                ProjectPaths.within(projectOne, "baselines/ok.owl"));
    }
}
