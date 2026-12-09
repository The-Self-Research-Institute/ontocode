package self.research.ontology.owlEditor.service;

import org.apache.jena.rdf.model.Model;
import org.apache.jena.riot.Lang;
import org.apache.jena.riot.RDFParser;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import self.research.ontology.owlEditor.util.OWLFormatConverter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ProjectImportFormatSniffingTest {

    private static final String LONG_HASH_COMMENT = ("# " + "c".repeat(78) + "\n").repeat(39);

    private static final String XML_WITH_PREFIX_LITERAL = """
            <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"
                     xmlns:ex="http://example.org/onto#">
              <rdf:Description rdf:about="http://example.org/onto#A">
                <ex:shapes>@prefix sh: &lt;http://www.w3.org/ns/shacl#&gt; .
            &lt;http://example.org/onto#S&gt; a sh:NodeShape .</ex:shapes>
              </rdf:Description>
            </rdf:RDF>
            """;

    @TempDir
    Path dir;

    @Test
    void turtleBehindALongHashCommentIsDetectedRepairedAndParsedAsTurtle() throws IOException {
        assertTrue(LONG_HASH_COMMENT.length() > 3 * 1024);
        Path file = dir.resolve("onto.owl");
        Files.writeString(file, LONG_HASH_COMMENT
                + "@prefix ex: <http://example.org/onto#> .\n"
                + "ex:A ex:p <http://example.org/has space> .\n", StandardCharsets.UTF_8);

        RDFFormat format = ProjectImportService.detectFormat(file);
        OWLFormatConverter.sanitizeFileOnDisk(file, false, format);

        assertEquals(RDFFormat.TURTLE, format);
        assertEquals(RDFFormat.TURTLE, ProjectImportService.detectFormat(file));
        assertTrue(Files.readString(file, StandardCharsets.UTF_8).contains("<http://example.org/has%20space>"));
        assertEquals(1, parse(file, Lang.TURTLE).size());
    }

    @Test
    void xmlWithAnEmbeddedPrefixDirectiveStaysXml() throws IOException {
        Path file = write("<?xml version=\"1.0\"?>\n" + XML_WITH_PREFIX_LITERAL);

        assertXmlSurvivesImportPath(file);
    }

    @Test
    void xmlBehindALongXmlCommentWithAnEmbeddedPrefixDirectiveStaysXml() throws IOException {
        Path file = write("<!--" + "c".repeat(3000) + "-->\n" + XML_WITH_PREFIX_LITERAL);

        assertXmlSurvivesImportPath(file);
    }

    @Test
    void xmlWithoutADeclarationWithAnEmbeddedPrefixDirectiveStaysXml() throws IOException {
        Path file = write(XML_WITH_PREFIX_LITERAL);

        assertXmlSurvivesImportPath(file);
    }

    private void assertXmlSurvivesImportPath(Path file) throws IOException {
        String shapes = shapesLiteral(parse(file, Lang.RDFXML));

        RDFFormat format = ProjectImportService.detectFormat(file);
        OWLFormatConverter.sanitizeFileOnDisk(file, false, format);

        assertEquals(RDFFormat.RDFXML, format);
        assertTrue(shapes.contains("@prefix sh: <http://www.w3.org/ns/shacl#> ."));
        assertEquals(shapes, shapesLiteral(parse(file, Lang.RDFXML)));
    }

    private static String shapesLiteral(Model model) {
        var property = model.createProperty("http://example.org/onto#shapes");
        return model.listObjectsOfProperty(property).next().asLiteral().getString();
    }

    private Path write(String content) throws IOException {
        Path file = dir.resolve("onto.owl");
        Files.writeString(file, content, StandardCharsets.UTF_8);
        return file;
    }

    private static Model parse(Path file, Lang lang) {
        Model model = org.apache.jena.rdf.model.ModelFactory.createDefaultModel();
        RDFParser.source(file).lang(lang).parse(model);
        return model;
    }
}
