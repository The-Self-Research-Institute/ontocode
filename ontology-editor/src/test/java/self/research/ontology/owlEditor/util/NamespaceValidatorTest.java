package self.research.ontology.owlEditor.util;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class NamespaceValidatorTest {

    @ParameterizedTest
    @ValueSource(strings = {
            "http://www.geneontology.org/formats/oboInOwl#",
            "http://purl.obolibrary.org/obo/",
            "urn:example:onto#",
            "http://example.org/a%20b#",
            "http://example.org/ü#"})
    void acceptsValidNamespaceIris(String iri) {
        assertTrue(NamespaceValidator.isValidNamespaceIri(iri), iri);
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "http://www.geneontology.org/formats/oboInOwl#%3",
            "http://example.org/%zz#",
            "http://example.org/a b#",
            "http://example.org/<x>#",
            "relative/path#",
            "",
            "   ",
            "http://example.org/\"q\"#",
            "http://example.org/a{b}#"})
    void rejectsInvalidNamespaceIris(String iri) {
        assertFalse(NamespaceValidator.isValidNamespaceIri(iri), iri);
    }

    @Test
    void rejectsNullIri() {
        assertFalse(NamespaceValidator.isValidNamespaceIri(null));
    }

    @Test
    void prefixNames() {
        assertTrue(NamespaceValidator.isValidPrefix(""));
        assertTrue(NamespaceValidator.isValidPrefix("oboInOwl"));
        assertTrue(NamespaceValidator.isValidPrefix("a-b.c_d"));
        assertFalse(NamespaceValidator.isValidPrefix("1abc"));
        assertFalse(NamespaceValidator.isValidPrefix("a b"));
        assertFalse(NamespaceValidator.isValidPrefix("a:b"));
        assertFalse(NamespaceValidator.isValidPrefix("a."));
        assertFalse(NamespaceValidator.isValidPrefix(null));
    }

    @Test
    void validOnlyKeepsGoodEntriesInOrder() {
        Map<String, String> in = new LinkedHashMap<>();
        in.put("owl", "http://www.w3.org/2002/07/owl#");
        in.put("oboInOwl", "http://www.geneontology.org/formats/oboInOwl#%3");
        in.put("", "http://example.org/base#");
        in.put("bad prefix", "http://example.org/x#");
        assertEquals(java.util.List.of("owl", ""), java.util.List.copyOf(NamespaceValidator.validOnly(in).keySet()));
    }

    @Test
    void headScanFindsInvalidTurtleAndXmlnsDeclarations(@TempDir Path dir) throws Exception {
        Path ttl = dir.resolve("a.ttl");
        Files.writeString(ttl, "@prefix ok: <http://example.org/ok#> .\n@prefix bad: <http://example.org/%3> .\n");
        assertTrue(NamespaceValidator.headDeclaresInvalidNamespace(ttl));

        Path sparqlStyle = dir.resolve("b.ttl");
        Files.writeString(sparqlStyle, "PREFIX bad: <http://example.org/a b#>\n");
        assertTrue(NamespaceValidator.headDeclaresInvalidNamespace(sparqlStyle));

        Path xml = dir.resolve("c.owl");
        Files.writeString(xml, "<rdf:RDF xmlns:rdf=\"http://www.w3.org/1999/02/22-rdf-syntax-ns#\" xmlns:x=\"http://e.org/%3\">");
        assertTrue(NamespaceValidator.headDeclaresInvalidNamespace(xml));
    }

    @Test
    void headScanLeavesCleanFilesAlone(@TempDir Path dir) throws Exception {
        Path ttl = dir.resolve("ok.ttl");
        Files.writeString(ttl, "@prefix owl: <http://www.w3.org/2002/07/owl#> .\n@prefix : <http://example.org/#> .\n");
        assertFalse(NamespaceValidator.headDeclaresInvalidNamespace(ttl));
        Path xml = dir.resolve("ok.owl");
        Files.writeString(xml, "<rdf:RDF xmlns:rdf=\"http://www.w3.org/1999/02/22-rdf-syntax-ns#\" xmlns=\"http://e.org/\">");
        assertFalse(NamespaceValidator.headDeclaresInvalidNamespace(xml));
    }
}
