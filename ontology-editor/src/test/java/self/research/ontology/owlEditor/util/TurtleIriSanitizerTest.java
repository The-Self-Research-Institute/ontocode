package self.research.ontology.owlEditor.util;

import org.apache.jena.rdf.model.Model;
import org.apache.jena.riot.Lang;
import org.apache.jena.riot.RDFParser;
import org.junit.jupiter.api.Test;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class TurtleIriSanitizerTest {

    private static final String PREFIXES = """
            @prefix ex: <http://example.org/onto#> .
            @prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .
            @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
            @prefix dcterms: <http://purl.org/dc/terms/> .
            """;

    @TempDir
    Path dir;

    @Test
    void htmlInTextWithEscapedQuotesIsLeftAlone() throws IOException {
        String doc = PREFIXES + """
                ex:Modulus dcterms:description "<p><b>Specific modulus</b> is a <a href=\\"/wiki/Materials_property\\" class=\\"mw-redirect\\">materials property</a> on C:\\\\data</p>"^^rdf:HTML .
                ex:Guide ex:guidance "<p>See <a href=\\"http://example.org/sec04.html#4.2\\">section 4.2</a>"^^rdf:HTML,
                    "<p>See <a href=\\"http://example.org/sec06.html#6.2\\">section 6.2</a>"^^rdf:HTML .
                """;

        assertUnchangedAndLoadable(doc, Lang.TURTLE);
    }

    @Test
    void longStringsAcrossLinesAreLeftAlone() throws IOException {
        String doc = PREFIXES + """
                ex:Reflectivity rdfs:comment \"""<p>For layered media,
                <em>reflectivity</em> is "distinct" <span style="color: red">from</span>
                reflectance.</p>\""" .
                ex:Apostrophe rdfs:comment '''It's <i>one</i> 'quoted'
                <b class="x y">word</b>''' .
                ex:EndsWithQuote rdfs:label \"""ends with a <q a="b c">quote</q>\\\"\""" .
                ex:After rdfs:seeAlso <http://example.org/after> .
                """;

        assertUnchangedAndLoadable(doc, Lang.TURTLE);
    }

    @Test
    void lessThanInTextDoesNotSwallowTheDatatype() throws IOException {
        String doc = PREFIXES + """
                ex:Ratio rdfs:comment "a < b and c > d"^^<http://www.w3.org/2001/XMLSchema#string> .
                ex:Range rdfs:comment "<= 5 ppm (typical)"@en .
                """;

        assertUnchangedAndLoadable(doc, Lang.TURTLE);
    }

    @Test
    void realIriWithSpaceIsStillRepairedWhileTextStaysAsItIs() throws IOException {
        String doc = PREFIXES + """
                ex:Room rdfs:comment "a <b c>" ; rdfs:seeAlso <http://example.org/has space> .
                """;
        Path file = write(doc);

        OWLFormatConverter.sanitizeNTriplesIRIs(file);

        String result = Files.readString(file, StandardCharsets.UTF_8);
        assertTrue(result.contains("rdfs:comment \"a <b c>\""), result);
        assertTrue(result.contains("<http://example.org/has%20space>"), result);
        assertEquals(2, load(file, Lang.TURTLE).size());
    }

    @Test
    void forbiddenCharactersInIrisAreEncoded() {
        assertEquals("http://example.org/a%20b%7Bc%7D%7Cd%5Ee%60f%5Cg%5B1%5D%09",
                TurtleIriSanitizer.encode("http://example.org/a b{c}|d^e`f\\g[1]\t"));
    }

    @Test
    void bracketsAccentsAndUnicodeEscapesInIrisAreKept() {
        assertEquals("https://en.wikipedia.org/wiki/Atrium_(architecture)",
                TurtleIriSanitizer.encode("https://en.wikipedia.org/wiki/Atrium_(architecture)"));
        assertEquals("http://example.org/café", TurtleIriSanitizer.encode("http://example.org/café"));
        assertEquals("http://example.org/caf\\u00E9", TurtleIriSanitizer.encode("http://example.org/caf\\u00E9"));
        assertEquals("http://example.org/x\\U0001F600", TurtleIriSanitizer.encode("http://example.org/x\\U0001F600"));
    }

    @Test
    void hashInsideIriIsNotACommentAndCommentsAreLeftAlone() throws IOException {
        String doc = PREFIXES + """
                <http://example.org/onto#A> rdfs:label "A #1" . # see <http://example.org/x y>
                # <http://example.org/commented out>
                ex:B rdfs:label "B" .
                """;

        assertUnchangedAndLoadable(doc, Lang.TURTLE);
    }

    @Test
    void nTriplesTextIsLeftAloneAndBadIrisAreRepaired() throws IOException {
        String doc = """
                <http://example.org/s> <http://example.org/p> "say \\"<b class=\\"x y\\">hi</b>\\"" .
                <http://example.org/s t> <http://example.org/p> <http://example.org/o> .
                """;
        Path file = write(doc);

        OWLFormatConverter.sanitizeNTriplesIRIs(file);

        String result = Files.readString(file, StandardCharsets.UTF_8);
        assertTrue(result.contains("\"say \\\"<b class=\\\"x y\\\">hi</b>\\\"\""), result);
        assertTrue(result.contains("<http://example.org/s%20t>"), result);
        assertEquals(2, load(file, Lang.NTRIPLES).size());
    }

    @Test
    void fileWithNothingToRepairIsNotRewritten() throws IOException {
        Path file = write(PREFIXES + "ex:A rdfs:label \"<b>A</b>\" .\n");
        byte[] before = Files.readAllBytes(file);

        OWLFormatConverter.sanitizeNTriplesIRIs(file);

        assertEquals(new String(before, StandardCharsets.UTF_8), Files.readString(file, StandardCharsets.UTF_8));
        try (Stream<Path> files = Files.list(dir)) {
            assertFalse(files.anyMatch(p -> p.getFileName().toString().startsWith("sanitized-")));
        }
    }

    @Test
    void fullSanitizeKeepsHtmlTextLoadable() throws IOException {
        String doc = PREFIXES + """
                ex:Modulus dcterms:description "<a href=\\"/wiki/Elastic_modulus\\" title=\\"Elastic modulus\\">modulus</a>"^^rdf:HTML .
                """;
        Path file = write(doc);
        Model before = load(file, Lang.TURTLE);

        OWLFormatConverter.sanitizeFileOnDisk(file);

        assertTrue(before.isIsomorphicWith(load(file, Lang.TURTLE)));
    }

    private static final String RDF_XML_WITH_SHAPES = """
            <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"
                     xmlns:owl="http://www.w3.org/2002/07/owl#"
                     xmlns:health="urn:ontocode:health:">
              <owl:Ontology rdf:about="http://example.org/onto">
                <health:shacl-shapes rdf:datatype="http://www.w3.org/2001/XMLSchema#string"><![CDATA[
            @prefix sh: <http://www.w3.org/ns/shacl#> .
            @base <http://example.org/> .
            ]]></health:shacl-shapes>
              </owl:Ontology>
            </rdf:RDF>
            """;

    @Test
    void rdfXmlThatCarriesTurtleTextIsLeftAlone() throws IOException {
        assertXmlUnchanged("<?xml version=\"1.0\"?>\n" + RDF_XML_WITH_SHAPES);
    }

    @Test
    void rdfXmlWithByteOrderMarkAndLeadingCommentIsLeftAlone() throws IOException {
        assertXmlUnchanged("﻿<!-- exported -->\n<?xml version=\"1.0\"?>\n" + RDF_XML_WITH_SHAPES);
    }

    @Test
    void rdfXmlWithoutDeclarationIsLeftAlone() throws IOException {
        assertXmlUnchanged(RDF_XML_WITH_SHAPES);
    }

    @Test
    void turtleThatMentionsXmlInACommentIsStillRepaired() throws IOException {
        Path file = write("# <?xml not really\n" + PREFIXES + "<http://example.org/s t> rdfs:label \"A\" .\n");

        OWLFormatConverter.sanitizeNTriplesIRIs(file);

        assertTrue(Files.readString(file, StandardCharsets.UTF_8).contains("<http://example.org/s%20t>"));
    }

    @Test
    void declaredRdfXmlIsNeverRepairedEvenIfTheTextLooksLikeTurtle() throws IOException {
        String doc = "junk\n" + PREFIXES + "<http://example.org/s t> rdfs:label \"A\" .\n";
        Path file = write(doc);

        OWLFormatConverter.sanitizeNTriplesIRIs(file, RDFFormat.RDFXML);

        assertEquals(doc, Files.readString(file, StandardCharsets.UTF_8));
    }

    @Test
    void declaredJsonLdIsNeverRepaired() throws IOException {
        String doc = "{\"@context\": {}, \"x\": \"@prefix <http://example.org/s t>\"}\n";
        Path file = write(doc);

        OWLFormatConverter.sanitizeNTriplesIRIs(file, RDFFormat.JSONLD);

        assertEquals(doc, Files.readString(file, StandardCharsets.UTF_8));
    }

    @Test
    void declaredTurtleIsRepairedEvenWithoutAtPrefixInTheHeader() throws IOException {
        Path file = write("PREFIX ex: <http://example.org/onto#>\n<http://example.org/s t> ex:p \"A\" .\n");

        OWLFormatConverter.sanitizeNTriplesIRIs(file, RDFFormat.TURTLE);

        assertTrue(Files.readString(file, StandardCharsets.UTF_8).contains("<http://example.org/s%20t>"));
    }

    @Test
    void declaredNTriplesIsRepaired() throws IOException {
        Path file = write("<http://example.org/s t> <http://example.org/p> <http://example.org/o> .\n");

        OWLFormatConverter.sanitizeNTriplesIRIs(file, RDFFormat.NTRIPLES);

        assertTrue(Files.readString(file, StandardCharsets.UTF_8).contains("<http://example.org/s%20t>"));
    }

    @Test
    void declaredTurtleThatIsReallyXmlIsStillLeftAlone() throws IOException {
        assertXmlUnchanged("<?xml version=\"1.0\"?>\n" + RDF_XML_WITH_SHAPES, RDFFormat.TURTLE);
    }

    private static final String LONG_COMMENT = ("# " + "c".repeat(78) + "\n").repeat(26);

    @Test
    void turtleGuessedAsRdfXmlAfterALongCommentIsStillRepaired() throws IOException {
        assertTrue(LONG_COMMENT.length() > 2048);
        Path file = dir.resolve("input.owl");
        Files.writeString(file, LONG_COMMENT + PREFIXES + "<http://example.org/s t> rdfs:label \"A\" .\n", StandardCharsets.UTF_8);

        OWLFormatConverter.sanitizeNTriplesIRIs(file, RDFFormat.RDFXML);

        assertTrue(Files.readString(file, StandardCharsets.UTF_8).contains("<http://example.org/s%20t>"));
    }

    @Test
    void turtleWithLongCommentGoesThroughTheImportSanitizePath() throws IOException {
        Path file = dir.resolve("long-comment.owl");
        Files.writeString(file, LONG_COMMENT + PREFIXES + "ex:A rdfs:seeAlso <http://example.org/has space> .\n", StandardCharsets.UTF_8);

        OWLFormatConverter.sanitizeFileOnDisk(file, false, RDFFormat.RDFXML);

        assertTrue(Files.readString(file, StandardCharsets.UTF_8).contains("has%20space"));
        assertEquals(1, load(file, Lang.TURTLE).size());
    }

    @Test
    void xmlAfterALongCommentIsNotTreatedAsTurtle() throws IOException {
        String doc = "<!--" + "c".repeat(3000) + "-->\n" + RDF_XML_WITH_SHAPES;
        assertXmlUnchanged(doc, RDFFormat.RDFXML);
    }

    @Test
    void declaredTurtleWithRelativeOntologySubjectIsRepaired() throws IOException {
        Path file = write("<ontology> <http://example.org/p> <http://example.org/has space> .\n");

        OWLFormatConverter.sanitizeNTriplesIRIs(file, RDFFormat.TURTLE);

        assertTrue(Files.readString(file, StandardCharsets.UTF_8).contains("<http://example.org/has%20space>"));
    }

    @Test
    void declaredTurtleStartingWithAnOntologyElementIsLeftAlone() throws IOException {
        assertXmlUnchanged("<Ontology xmlns=\"http://www.w3.org/2002/07/owl#\">\n</Ontology>\n", RDFFormat.TURTLE);
    }

    @Test
    void fullSanitizeOfRdfXmlKeepsTheShapesAnnotationIntact() throws IOException {
        String owl;
        try (var in = TurtleIriSanitizerTest.class.getResourceAsStream("/shacl/vitals-unit-rules.owl")) {
            owl = new String(in.readAllBytes(), StandardCharsets.UTF_8)
                    .replaceAll("PREFIX (\\w+): <([^>]+)>", "@prefix $1: <$2> .");
        }
        Path file = dir.resolve("vitals.owl");
        Files.writeString(file, owl, StandardCharsets.UTF_8);
        Model before = load(file, Lang.RDFXML);

        OWLFormatConverter.sanitizeFileOnDisk(file, false, RDFFormat.RDFXML);

        Model after = load(file, Lang.RDFXML);
        var shapes = after.createProperty("urn:ontocode:health:shacl-shapes");
        assertEquals(before.listObjectsOfProperty(before.createProperty("urn:ontocode:health:shacl-shapes")).next().asLiteral().getString(),
                after.listObjectsOfProperty(shapes).next().asLiteral().getString());
        var hasUnit = after.createProperty("http://example.org/vitals#hasUnit");
        assertEquals(before.listStatements(null, before.createProperty("http://example.org/vitals#hasUnit"), (org.apache.jena.rdf.model.RDFNode) null).toList().size(),
                after.listStatements(null, hasUnit, (org.apache.jena.rdf.model.RDFNode) null).toList().size());
    }

    private void assertXmlUnchanged(String doc, RDFFormat format) throws IOException {
        Path file = dir.resolve("input.owl");
        Files.writeString(file, doc, StandardCharsets.UTF_8);

        OWLFormatConverter.sanitizeNTriplesIRIs(file, format);

        assertEquals(doc, Files.readString(file, StandardCharsets.UTF_8));
    }

    private void assertXmlUnchanged(String doc) throws IOException {
        Path file = dir.resolve("input.owl");
        Files.writeString(file, doc, StandardCharsets.UTF_8);

        OWLFormatConverter.sanitizeNTriplesIRIs(file);

        assertEquals(doc, Files.readString(file, StandardCharsets.UTF_8));
        try (Stream<Path> files = Files.list(dir)) {
            assertFalse(files.anyMatch(p -> p.getFileName().toString().startsWith("sanitized-")));
        }
    }

    private void assertUnchangedAndLoadable(String doc, Lang lang) throws IOException {
        Path file = write(doc);
        Model before = load(file, lang);

        OWLFormatConverter.sanitizeNTriplesIRIs(file);

        assertEquals(doc, Files.readString(file, StandardCharsets.UTF_8));
        assertTrue(before.isIsomorphicWith(load(file, lang)));
    }

    private Path write(String doc) throws IOException {
        Path file = dir.resolve("input.ttl");
        Files.writeString(file, doc, StandardCharsets.UTF_8);
        return file;
    }

    private static Model load(Path file, Lang lang) {
        return RDFParser.source(file).lang(lang).toModel();
    }
}
