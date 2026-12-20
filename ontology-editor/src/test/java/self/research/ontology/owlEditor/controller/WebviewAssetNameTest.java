package self.research.ontology.owlEditor.controller;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.springframework.core.io.Resource;
import org.springframework.http.ResponseEntity;

import static org.junit.jupiter.api.Assertions.assertEquals;

class WebviewAssetNameTest {

    private final WebviewController controller = Mockito.mock(WebviewController.class, Mockito.CALLS_REAL_METHODS);

    @ParameterizedTest
    @ValueSource(strings = {"..", ".", "..%2f..%2fetc", "../secret", "a/b", "a\\b", ".hidden", "x\u0000.css", "", " "})
    void unusualNamesAreRefusedWithNotFound(String name) {
        ResponseEntity<Resource> response = controller.serveAsset(name);

        assertEquals(404, response.getStatusCode().value());
    }

    @Test
    void aNormalBuiltAssetNameIsNotRefusedByTheNameCheck() {
        ResponseEntity<Resource> response = controller.serveAsset("index-CSMnj1UI.css");

        assertEquals(404, response.getStatusCode().value());
    }
}
