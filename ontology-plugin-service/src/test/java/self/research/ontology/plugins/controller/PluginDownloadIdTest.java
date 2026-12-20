package self.research.ontology.plugins.controller;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.springframework.core.io.InputStreamResource;
import org.springframework.http.ResponseEntity;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.assertEquals;

class PluginDownloadIdTest {

    @TempDir
    Path plugins;

    private PluginController controller() {
        PluginController controller = Mockito.mock(PluginController.class, Mockito.CALLS_REAL_METHODS);
        ReflectionTestUtils.setField(controller, "desktopPluginsDir", plugins.toString());
        return controller;
    }

    @ParameterizedTest
    @ValueSource(strings = {"..", ".", "../secret", "a/b", "a\\b", ".hidden", "", "x\u0000"})
    void unusualPluginIdsAreRefusedBeforeAnyFileIsLooked_at(String id) {
        ResponseEntity<InputStreamResource> response = controller().downloadPlugin(id, null);

        assertEquals(400, response.getStatusCode().value());
    }

    @ParameterizedTest
    @ValueSource(strings = {"graph-view-plugin", "swrl-editor-plugin", "swrlEditor", "my_plugin-2", "plugin.v2"})
    void realPluginIdsStillServeTheirLocalBundle(String id) throws Exception {
        Files.createDirectories(plugins.resolve(id));
        Files.writeString(plugins.resolve(id).resolve("index.js"), "console.log(1)");

        ResponseEntity<InputStreamResource> response = controller().downloadPlugin(id, null);
        response.getBody().getInputStream().close();

        assertEquals(200, response.getStatusCode().value());
    }

    @Test
    void aSiblingFileOutsideThePluginsFolderIsNeverServed() throws Exception {
        Path outside = plugins.getParent().resolve("outside-" + System.nanoTime());
        Files.createDirectories(outside);
        Files.writeString(outside.resolve("index.js"), "secret");

        ResponseEntity<InputStreamResource> response =
                controller().downloadPlugin("../" + outside.getFileName(), null);

        assertEquals(400, response.getStatusCode().value());
    }
}
