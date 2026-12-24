package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class DesktopSavedShapesTest {
    @TempDir Path dir;

    private static String rdfXml(String annotations, String body) {
        return "<?xml version=\"1.0\"?>\n<rdf:RDF xmlns:rdf=\"http://www.w3.org/1999/02/22-rdf-syntax-ns#\""
                + " xmlns:owl=\"http://www.w3.org/2002/07/owl#\" xmlns:rdfs=\"http://www.w3.org/2000/01/rdf-schema#\""
                + " xmlns:h=\"urn:ontocode:health:\" xml:base=\"http://example.org/o\">\n"
                + "<owl:Ontology rdf:about=\"http://example.org/o\">" + annotations + "</owl:Ontology>\n" + body
                + "\n</rdf:RDF>\n";
    }

    private Path write(String name, String text) throws Exception {
        Path file = dir.resolve(name);
        Files.writeString(file, text, StandardCharsets.UTF_8);
        return file;
    }

    @Test
    void readsTheRulesStoredOnTheOntologyHeader() throws Exception {
        Path file = write("a.owl", rdfXml("<h:shacl-shapes>:S a sh:NodeShape .</h:shacl-shapes>", "<owl:Class rdf:about=\"http://example.org/o#A\"/>"));

        var rules = DesktopSavedShapes.read(file);

        assertTrue(rules.known());
        assertEquals(":S a sh:NodeShape .", rules.text());
    }

    @Test
    void aFileWithNoRulesIsKnownToHaveNone() throws Exception {
        var rules = DesktopSavedShapes.read(write("b.owl", rdfXml("", "<owl:Class rdf:about=\"http://example.org/o#A\"/>")));

        assertTrue(rules.known());
        assertNull(rules.text());
    }

    @Test
    void readsTurtleToo() throws Exception {
        Path file = write("c.ttl", "@prefix owl: <http://www.w3.org/2002/07/owl#> .\n<http://example.org/o> a owl:Ontology ;\n"
                + " <urn:ontocode:health:shacl-shapes> \"rules here\" .\n");

        assertEquals("rules here", DesktopSavedShapes.read(file).text());
    }

    @Test
    void rulesOnAnotherSubjectAreNotTheOntologysRules() throws Exception {
        Path file = write("d.ttl", "@prefix owl: <http://www.w3.org/2002/07/owl#> .\n<http://example.org/o> a owl:Ontology .\n"
                + "<http://example.org/x> <urn:ontocode:health:shacl-shapes> \"other\" .\n");

        var rules = DesktopSavedShapes.read(file);

        assertTrue(rules.known());
        assertNull(rules.text());
    }

    @Test
    void twoDifferentRuleTextsAreNotGuessedAt() throws Exception {
        Path file = write("e.ttl", "@prefix owl: <http://www.w3.org/2002/07/owl#> .\n<http://example.org/o> a owl:Ontology ;\n"
                + " <urn:ontocode:health:shacl-shapes> \"one\", \"two\" .\n");

        assertFalse(DesktopSavedShapes.read(file).known());
    }

    @Test
    void anUnreadableOrMissingFileIsUnknownNotAnError() throws Exception {
        assertFalse(DesktopSavedShapes.read(dir.resolve("missing.owl")).known());
        assertFalse(DesktopSavedShapes.read(write("broken.owl", "<rdf:RDF")).known());
        assertFalse(DesktopSavedShapes.read(write("f.owx", rdfXml("", ""))).known());
    }

    @Test
    void rulesThatOnlyAppearAfterTheScanLimitAreUnknownNotMissing() throws Exception {
        var big = new StringBuilder("@prefix owl: <http://www.w3.org/2002/07/owl#> .\n<http://example.org/o> a owl:Ontology .\n");
        for (int i = 0; big.length() < DesktopSavedShapes.SCAN_BYTES + 1024 * 1024; i++) {
            big.append("<http://example.org/o#C").append(i).append("> a owl:Class .\n");
        }
        big.append("<http://example.org/o> <urn:ontocode:health:shacl-shapes> \"late\" .\n");
        Path file = write("g.ttl", big.toString());
        assertTrue(Files.size(file) > DesktopSavedShapes.SCAN_BYTES);

        assertFalse(DesktopSavedShapes.read(file).known());
    }

    @Test
    void rulesFoundEarlyAreReadEvenInAFileLargerThanTheLimit() throws Exception {
        var big = new StringBuilder();
        long target = DesktopSavedShapes.SCAN_BYTES + 1024 * 1024;
        for (int i = 0; big.length() < target; i++) big.append("<owl:Class rdf:about=\"http://example.org/o#C").append(i).append("\"/>\n");
        Path file = write("h.owl", rdfXml("<h:shacl-shapes>early rules</h:shacl-shapes>", big.toString()));
        assertTrue(Files.size(file) > DesktopSavedShapes.SCAN_BYTES);

        var rules = DesktopSavedShapes.read(file);

        assertTrue(rules.known());
        assertEquals("early rules", rules.text());
    }

    @Test
    void sameRulesWithOnlyWhitespaceDifferencesDoNotCountAsDifferent() {
        assertFalse(DesktopSavedShapes.differ(":S a sh:NodeShape .\r\n", "  :S a sh:NodeShape .\n"));
        assertFalse(DesktopSavedShapes.differ(null, "  \n"));
        assertFalse(DesktopSavedShapes.differ(null, null));
    }

    @Test
    void realChangesAddedRulesAndRemovedRulesAllCountAsDifferent() {
        assertTrue(DesktopSavedShapes.differ(":S a sh:NodeShape .", ":S a sh:NodeShape ; sh:closed true ."));
        assertTrue(DesktopSavedShapes.differ(null, ":S a sh:NodeShape ."));
        assertTrue(DesktopSavedShapes.differ(":S a sh:NodeShape .", null));
        assertTrue(DesktopSavedShapes.differ("a  b", "a b"));
    }
}
