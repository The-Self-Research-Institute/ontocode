package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class DirtyMarkerPathTest {

    @TempDir
    Path data;

    private SparqlDatasetService service() {
        SparqlDatasetService service = Mockito.mock(SparqlDatasetService.class, Mockito.CALLS_REAL_METHODS);
        ReflectionTestUtils.setField(service, "dataDir", data.toString());
        return service;
    }

    @Test
    void aNormalProjectGetsItsMarkerAndCanClearIt() throws Exception {
        Files.createDirectories(data.resolve("projects/p1"));
        SparqlDatasetService service = service();

        service.markProjectDirty("p1");
        assertTrue(Files.exists(data.resolve("projects/p1/ontology.dirty")));

        ReflectionTestUtils.invokeMethod(service, "clearProjectDirty", "p1");
        assertFalse(Files.exists(data.resolve("projects/p1/ontology.dirty")));
    }

    @Test
    void aProjectIdThatClimbsOutOfProjectsNeverTouchesOtherFolders() throws Exception {
        Files.createDirectories(data.resolve("projects/p1"));
        Files.createDirectories(data.resolve("elsewhere"));
        Files.writeString(data.resolve("elsewhere/ontology.dirty"), "keep");
        SparqlDatasetService service = service();

        service.markProjectDirty("../elsewhere");
        service.markProjectDirty("..");
        service.markProjectDirty("p1/../../elsewhere");
        ReflectionTestUtils.invokeMethod(service, "clearProjectDirty", "../elsewhere");

        assertTrue(Files.exists(data.resolve("elsewhere/ontology.dirty")));
        assertTrue(Files.readString(data.resolve("elsewhere/ontology.dirty")).equals("keep"));
        assertFalse(Files.exists(data.resolve("ontology.dirty")));
        assertFalse(Files.exists(data.resolve("projects/ontology.dirty")));
    }
}
