package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;
import static org.junit.jupiter.api.Assertions.assertTrue;

class CitationRegexSafetyTest {

    private final CitationRepositioner repositioner = new CitationRepositioner();

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "<urn:citation:abc> a <http://x/C> .|urn:citation:abc",
            "<rdf:Description rdf:about=\"urn:citation:abc\">|urn:citation:abc",
            "<NamedIndividual IRI=\"urn:citation:abc\"/>|urn:citation:abc",
            "<http://x/A> <http://x/p> <urn:citation:one> , <urn:citation:two> .|urn:citation:two"})
    void theCitationUrnIsStillFoundInEveryFormat(String line, String expected) {
        assertEquals(expected, repositioner.extractCitationUrn(line, "turtle"));
    }

    @Test
    void aLineWithoutACitationGivesNothing() {
        assertNull(repositioner.extractCitationUrn("<http://x/A> a <http://x/C> .", "turtle"));
    }

    @Test
    void aTrailingCarriageReturnStillFindsTheUrn() {
        assertEquals("urn:citation:abc", repositioner.extractCitationUrn("<urn:citation:abc> a <http://x/C> .\r", "turtle"));
    }

    @Test
    void hostileCitationLinesAreScannedInLinearTime() {
        String repeated = "urn:citation:" + "<urn:citation:".repeat(200_000);
        String about = "urn:citation:rdf:about=\"urn:citation:" + "\r".repeat(100_000);

        assertTimeoutPreemptively(Duration.ofMillis(1000), () -> {
            assertNull(repositioner.extractCitationUrn(repeated, "turtle"));
            repositioner.extractCitationUrn(about, "rdfxml");
        });
    }

    @Test
    void entityMappingKeepsTheLastIriOnTheLine(@TempDir Path dir) throws Exception {
        Path file = dir.resolve("a.ttl");
        Files.writeString(file, "<http://ex.org/A> rdfs:seeAlso <http://ex.org/B> .\n"
                + "<urn:citation:1> <http://purl.org/dc/terms/references> <http://ex.org/A> .\n");
        CitationPositions positions = new CitationPositions(p -> dir);

        positions.extractCitationMappingsFromFile(file, "p1");

        assertEquals(Map.of("urn:citation:1", "http://ex.org/B"), positions.getCitationEntityMappings("p1"));
    }

    @Test
    void windowsLineEndingsNowGetTheirMapping(@TempDir Path dir) throws Exception {
        Path file = dir.resolve("a.ttl");
        Files.writeString(file, "<http://ex.org/A> a owl:Class .\r\n"
                + "<urn:citation:1> <http://purl.org/dc/terms/references> <http://ex.org/A> .\r\n");
        CitationPositions positions = new CitationPositions(p -> dir);

        positions.extractCitationMappingsFromFile(file, "p1");

        assertEquals("http://ex.org/A", positions.getCitationEntityMappings("p1").get("urn:citation:1"));
    }

    @Test
    void manyHostileLinesBeforeACitationAreScannedQuickly(@TempDir Path dir) throws Exception {
        StringBuilder text = new StringBuilder();
        for (int i = 0; i < 25; i++) {
            text.append("a-".repeat(100_000)).append('\n').append("<urn:a".repeat(50_000)).append('\n');
        }
        text.append("<urn:citation:1> <http://purl.org/dc/terms/references> <http://ex.org/A> .\n");
        Path file = dir.resolve("a.ttl");
        Files.writeString(file, text);
        CitationPositions positions = new CitationPositions(p -> dir);

        assertTimeoutPreemptively(Duration.ofSeconds(3), () -> positions.extractCitationMappingsFromFile(file, "p1"));
    }

    private String reposition(String entity, String... lines) {
        String content = String.join("\n", lines) + "\n<urn:citation:1> a <http://x/Doc> .\n";
        return repositioner.repositionCitations(content, Map.of("urn:citation:1", entity), "turtle");
    }

    private static int indexOf(String text, String line) {
        List<String> lines = Arrays.asList(text.split("\n"));
        for (int i = 0; i < lines.size(); i++) {
            if (lines.get(i).contains(line)) {
                return i;
            }
        }
        return -1;
    }

    @Test
    void anEntityNameWithBracketsNoLongerBreaksTheExport() {
        String out = reposition("ex:Foo[1", "ex:Foo[1 a ex:C .", "ex:Other a ex:C .");

        assertTrue(indexOf(out, "<urn:citation:1>") < indexOf(out, "ex:Other"));
    }

    @Test
    void regexCharactersInAnEntityNameMatchOnlyLiterally() {
        String out = reposition("ex:a.b", "ex:aXb a ex:C .", "ex:Other a ex:C .");

        assertTrue(indexOf(out, "<urn:citation:1>") > indexOf(out, "ex:Other"));
    }

    @Test
    void aPrefixedNameStillDoesNotMatchALongerName() {
        String out = reposition("ex:Foo", "ex:FooBar a ex:C .", "ex:Other a ex:C .");

        assertTrue(indexOf(out, "<urn:citation:1>") > indexOf(out, "ex:Other"));
    }

    @Test
    void aPrefixedNameStillMatchesItsOwnLine() {
        String out = reposition("ex:Foo", "ex:Foo a ex:C .", "ex:Other a ex:C .");

        assertTrue(indexOf(out, "<urn:citation:1>") < indexOf(out, "ex:Other"));
    }

    @Test
    void injectedRegexInAnEntityNameCannotHangTheExport() {
        String attackLine = "a:" + "x".repeat(40) + "!";

        assertTimeoutPreemptively(Duration.ofMillis(500), () -> reposition("a:(.*x){12}$", attackLine));
        assertTimeoutPreemptively(Duration.ofMillis(500),
                () -> reposition("http://ex.org/(.*x){12}y", "#" + "x".repeat(40)));
    }

    @Test
    void onlyWellFormedMappingsAreAccepted() {
        assertTrue(CitationPositions.isAcceptableMapping("urn:citation:1", "http://ex.org/A"));
        assertTrue(CitationPositions.isAcceptableMapping("urn:citation:1", "ex:Foo"));
        assertFalse(CitationPositions.isAcceptableMapping("urn:other:1", "http://ex.org/A"));
        assertFalse(CitationPositions.isAcceptableMapping("urn:citation:1", ""));
        assertFalse(CitationPositions.isAcceptableMapping("urn:citation:1", "a".repeat(3_000)));
        assertFalse(CitationPositions.isAcceptableMapping("urn:citation:1", "ex:Foo bar"));
        assertFalse(CitationPositions.isAcceptableMapping("urn:citation:1", "ex:<Foo>"));
        assertFalse(CitationPositions.isAcceptableMapping("urn:citation:1", "ex:\"Foo"));
    }

    @Test
    void refusedMappingsAreNotWrittenToTheMetadataFile(@TempDir Path dir) throws Exception {
        CitationPositions positions = new CitationPositions(p -> dir);

        positions.storeCitationEntityMapping("p1", "urn:citation:1", "a".repeat(3_000));
        positions.storeCitationEntityMapping("p1", "http://not-a-citation", "ex:Foo");

        assertFalse(Files.exists(dir.resolve("citation-metadata.json")));
        positions.storeCitationEntityMapping("p1", "urn:citation:1", "ex:Foo");
        assertEquals(Map.of("urn:citation:1", "ex:Foo"), positions.getCitationEntityMappings("p1"));
    }
}
