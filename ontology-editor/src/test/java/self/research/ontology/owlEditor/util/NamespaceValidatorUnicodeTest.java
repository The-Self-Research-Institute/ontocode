package self.research.ontology.owlEditor.util;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.provider.ValueSource;

class NamespaceValidatorUnicodeTest {

    @ParameterizedTest
    @ValueSource(strings = {"é", "ontologíe", "名前", "имя", "α-β", "a·b", "ex_é.1"})
    void acceptsInternationalPrefixNames(String prefix) {
        assertTrue(NamespaceValidator.isValidPrefix(prefix), prefix);
    }

    @ParameterizedTest
    @ValueSource(strings = {"é ", "名 前", "é:", "é.", "1é", "é<", "é\u0000"})
    void rejectsMalformedInternationalPrefixNames(String prefix) {
        assertFalse(NamespaceValidator.isValidPrefix(prefix), prefix);
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "http://例え.jp/ns#",
            "http://xn--r8jz45g.jp/ns#",
            "http://example.org/%C3%BC#",
            "http://example.org/名前/",
            "http://münchen.example/ontologie#",
            "urn:例:x#"})
    void acceptsInternationalAndPercentEncodedNamespaces(String iri) {
        assertTrue(NamespaceValidator.isValidNamespaceIri(iri), iri);
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "http://例え.jp/%E3%81#%3",
            "http://example.org/%C3%B#",
            "http://example.org/名 前#",
            "http://例え .jp/",
            "http://example.org/名前<>#",
            "http://example.org/%",
            "名前#"})
    void rejectsInvalidInternationalNamespaces(String iri) {
        assertFalse(NamespaceValidator.isValidNamespaceIri(iri), iri);
    }

    @Test
    void validOnlyKeepsInternationalEntriesAndDropsBrokenOnes() {
        Map<String, String> in = new LinkedHashMap<>();
        in.put("é", "http://münchen.example/ns#");
        in.put("名前", "http://example.org/%C3%BC#");
        in.put("bad", "http://例え.jp/%E3%8#");
        in.put("bad é", "http://example.org/ok#");
        assertEquals(List.of("é", "名前"), List.copyOf(NamespaceValidator.validOnly(in).keySet()));
    }

    @Test
    void turtleHeadWithInternationalDeclarationsIsNotFlagged(@org.junit.jupiter.api.io.TempDir java.nio.file.Path dir)
            throws Exception {
        java.nio.file.Path ttl = dir.resolve("i.ttl");
        java.nio.file.Files.writeString(ttl,
                "@prefix é: <http://münchen.example/ns#> .\nPREFIX 名前: <http://example.org/%C3%BC#>\n");
        assertFalse(NamespaceValidator.headDeclaresInvalidNamespace(ttl));
        java.nio.file.Files.writeString(ttl, "@prefix é: <http://münchen.example/ns#> .\n@prefix 名前: <http://e.org/%E3%8#> .\n");
        assertTrue(NamespaceValidator.headDeclaresInvalidNamespace(ttl));
    }
}
