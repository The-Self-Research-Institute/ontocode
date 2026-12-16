package self.research.ontology.owlEditor.util;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class NamespaceRedefinitionTest {

    private static final String GOOD = "http://www.geneontology.org/formats/oboInOwl#";
    private static final String BAD = "http://www.geneontology.org/formats/oboInOwl#%3rdf";

    private static boolean flagged(Path dir, String body) throws Exception {
        Path file = Files.createTempFile(dir, "r", ".ttl");
        Files.writeString(file, body);
        return NamespaceValidator.headDeclaresInvalidNamespace(file);
    }

    @Test
    void validThenInvalidRedefinitionOfSamePrefixIsFlagged(@TempDir Path dir) throws Exception {
        assertTrue(flagged(dir, "@prefix o: <" + GOOD + "> .\n<http://e/s> <http://e/p> <http://e/o> .\n@prefix o: <" + BAD + "> .\n"));
    }

    @Test
    void invalidThenValidRedefinitionOfSamePrefixIsFlagged(@TempDir Path dir) throws Exception {
        assertTrue(flagged(dir, "@prefix o: <" + BAD + "> .\n@prefix o: <" + GOOD + "> .\n"));
    }

    @Test
    void sparqlStyleValidThenInvalidRedefinitionIsFlagged(@TempDir Path dir) throws Exception {
        assertTrue(flagged(dir, "PREFIX o: <" + GOOD + ">\nPREFIX o: <" + BAD + ">\n"));
    }

    @Test
    void repeatedIdenticalValidDeclarationsAreNotFlagged(@TempDir Path dir) throws Exception {
        assertFalse(flagged(dir, "@prefix o: <" + GOOD + "> .\n@prefix o: <" + GOOD + "> .\n@prefix o: <http://other.org/> .\n"));
    }

    @Test
    void sameInvalidIriUnderTwoPrefixesIsFlagged(@TempDir Path dir) throws Exception {
        assertTrue(flagged(dir, "@prefix a: <" + BAD + "> .\n@prefix b: <" + BAD + "> .\n"));
    }

    @Test
    void validOnlyKeepsLastValidBindingWhenMapWasRedefinedToValid() {
        Map<String, String> in = new LinkedHashMap<>();
        in.put("o", GOOD);
        in.put("o", "http://other.org/");
        assertEquals(Map.of("o", "http://other.org/"), NamespaceValidator.validOnly(in));
    }

    @Test
    void validOnlyDropsPrefixWhoseFinalBindingIsInvalid() {
        Map<String, String> in = new LinkedHashMap<>();
        in.put("o", GOOD);
        in.put("o", BAD);
        in.put("keep", "http://example.org/");
        assertEquals(Map.of("keep", "http://example.org/"), NamespaceValidator.validOnly(in));
    }
}
