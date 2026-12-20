package self.research.ontology.owlEditor.util;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class NonRdfUploadRejectedTest {

    private static final String BROKEN_RDF_XML =
            "<rdf:RDF xmlns:rdf='http://www.w3.org/1999/02/22-rdf-syntax-ns#'><broken\n";

    @Test
    void truncatedRdfXmlIsRejectedInsteadOfBecomingOboJunk(@TempDir Path dir) throws Exception {
        Path file = dir.resolve("junk.owl");
        Files.writeString(file, BROKEN_RDF_XML);
        java.io.IOException e = assertThrows(java.io.IOException.class, () -> OWLFormatConverter.convertToRDFXML(file));
        assertTrue(e.getMessage().contains("not a readable ontology document"), e.getMessage());
        try (var files = Files.list(dir)) {
            assertEquals(1, files.count(), "no converted file may be left behind");
        }
    }

    @Test
    void plainTextIsRejected(@TempDir Path dir) throws Exception {
        Path file = dir.resolve("note.txt");
        Files.writeString(file, "this is not an ontology at all\n");
        assertThrows(Exception.class, () -> OWLFormatConverter.convertToRDFXML(file));
    }

    @Test
    void realOboFileStillConverts(@TempDir Path dir) throws Exception {
        Path file = dir.resolve("tiny.obo");
        Files.writeString(file, "format-version: 1.2\nontology: tiny\n\n[Term]\nid: TINY:0001\nname: thing\n");
        Path out = OWLFormatConverter.convertToRDFXML(file);
        assertTrue(Files.readString(out).contains("TINY_0001"));
    }

    @Test
    void realRdfXmlStillConverts(@TempDir Path dir) throws Exception {
        Path file = dir.resolve("ok.owl");
        Files.writeString(file, """
                <?xml version="1.0"?>
                <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"
                         xmlns:owl="http://www.w3.org/2002/07/owl#">
                  <owl:Ontology rdf:about="http://example.org/o"/>
                  <owl:Class rdf:about="http://example.org/o#A"/>
                </rdf:RDF>
                """);
        assertTrue(Files.size(OWLFormatConverter.convertToRDFXML(file)) > 0);
    }
}
