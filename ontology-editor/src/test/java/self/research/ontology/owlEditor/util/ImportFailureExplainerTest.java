package self.research.ontology.owlEditor.util;

import org.eclipse.rdf4j.rio.RDFFormat;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ImportFailureExplainerTest {

    private static final String ORIGINAL = "Failed to convert OWL format: boom";

    @TempDir
    Path dir;

    private Path write(String name, String content) throws IOException {
        Path file = dir.resolve(name);
        Files.writeString(file, content, StandardCharsets.UTF_8);
        return file;
    }

    @Test
    void anUndeclaredKnownPrefixIsNamedWithItsLineAndTheLineToAdd() throws IOException {
        Path file = write("a.ttl", String.join("\n",
                "@prefix owl: <http://www.w3.org/2002/07/owl#> .",
                "@prefix dc: <http://purl.org/dc/elements/1.1/> .",
                "<urn:x> a owl:NamedIndividual ;",
                "    bibo:doi \"10.1/x\" .",
                ""));

        String message = ImportFailureExplainer.explain(file, RDFFormat.TURTLE, ORIGINAL);

        assertTrue(message.contains("Line 4"), message);
        assertTrue(message.contains("bibo:"), message);
        assertTrue(message.contains("@prefix bibo: <http://purl.org/ontology/bibo/> ."), message);
        assertFalse(message.contains("boom"), message);
    }

    @Test
    void anUndeclaredUnknownPrefixIsNamedButItsNamespaceIsNotGuessed() throws IOException {
        Path file = write("b.ttl", "<urn:x> zzz:p \"v\" .\n");

        String message = ImportFailureExplainer.explain(file, RDFFormat.TURTLE, ORIGINAL);

        assertTrue(message.contains("Line 1"), message);
        assertTrue(message.contains("zzz:"), message);
        assertFalse(message.contains("http://"), message);
        assertTrue(message.contains("<namespace IRI>"), message);
    }

    @Test
    void anotherSyntaxErrorIsReportedWithItsLine() throws IOException {
        Path file = write("c.ttl", "@prefix ex: <http://ex.org/> .\nex:A a ex:B .\nex:C a ex:D ;\n    ex:p ex:q ex:r .\n");

        String message = ImportFailureExplainer.explain(file, RDFFormat.TURTLE, ORIGINAL);

        assertTrue(message.startsWith("Line 4"), message);
        assertFalse(message.contains("boom"), message);
    }

    @Test
    void aFileWithNoProblemKeepsTheOriginalMessage() throws IOException {
        Path file = write("d.ttl", "@prefix ex: <http://ex.org/> .\nex:A a ex:B .\n");

        assertEquals(ORIGINAL, ImportFailureExplainer.explain(file, RDFFormat.TURTLE, ORIGINAL));
    }

    @Test
    void aFormatOtherThanTheTextFormatsKeepsTheOriginalMessage() throws IOException {
        Path file = write("e.owl", "not xml at all");

        assertEquals(ORIGINAL, ImportFailureExplainer.explain(file, RDFFormat.RDFXML, ORIGINAL));
    }

    @Test
    void aMissingFileKeepsTheOriginalMessage() {
        assertEquals(ORIGINAL, ImportFailureExplainer.explain(dir.resolve("gone.ttl"), RDFFormat.TURTLE, ORIGINAL));
    }

    @Test
    void aMissingOriginalMessageStaysMissingWhenThereIsNothingToAdd() throws IOException {
        Path file = write("f.ttl", "@prefix ex: <http://ex.org/> .\nex:A a ex:B .\n");

        assertNull(ImportFailureExplainer.explain(file, RDFFormat.TURTLE, null));
    }
}
