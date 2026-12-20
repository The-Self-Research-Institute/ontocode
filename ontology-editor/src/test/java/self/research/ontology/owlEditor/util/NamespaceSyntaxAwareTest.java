package self.research.ontology.owlEditor.util;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class NamespaceSyntaxAwareTest {

    @TempDir
    Path dir;

    private boolean invalid(String content, Charset charset) throws Exception {
        Path file = dir.resolve("f-" + System.nanoTime() + ".ttl");
        Files.write(file, content.getBytes(charset));
        return NamespaceValidator.headDeclaresInvalidNamespace(file);
    }

    private boolean invalid(String content) throws Exception {
        return invalid(content, StandardCharsets.UTF_8);
    }

    private static final String GOOD = "@prefix ex: <http://ex/> .\nex:a ex:p ex:b .\n";

    @Test
    void prefixLookingTextInsideACommentIsIgnored() throws Exception {
        assertFalse(invalid("# @prefix bad: <not a valid iri>\n" + GOOD));
        assertFalse(invalid(GOOD + "# PREFIX x: <ht tp://bad>\n"));
    }

    @Test
    void prefixLookingTextInsideLiteralsIsIgnored() throws Exception {
        assertFalse(invalid(GOOD + "ex:a ex:p \"PREFIX bad: <a b>\" .\n"));
        assertFalse(invalid(GOOD + "ex:a ex:p \"\"\"line one\n@prefix bad: <a b> .\nline three\"\"\" .\n"));
        assertFalse(invalid(GOOD + "ex:a ex:p 'PREFIX q: <%3>' .\n"));
        assertFalse(invalid(GOOD + "ex:a ex:p \"escaped \\\" PREFIX bad: <a b> \" .\n"));
    }

    @Test
    void aRealInvalidDeclarationIsStillFound() throws Exception {
        assertTrue(invalid("@prefix bad: <http://ex/a b> .\n" + GOOD));
        assertTrue(invalid("PREFIX bad: <http://ex/#%3>\n" + GOOD));
        assertTrue(invalid(GOOD + "@prefix late: <http://ex/%zz> .\nex:c ex:p ex:d .\n"));
    }

    @Test
    void aValidPercentEscapeIsNotAProblem() throws Exception {
        assertFalse(invalid("@prefix ok: <http://ex/#%3Crdf> .\n" + GOOD));
    }

    @Test
    void aRelativeNamespaceIsFound() throws Exception {
        assertTrue(invalid("@prefix rel: <relative/path#> .\n" + GOOD));
    }

    @Test
    void repeatedDeclarationsAreAllChecked() throws Exception {
        assertTrue(invalid("@prefix a: <http://ex/1#> .\n@prefix a: <http://ex/ 2#> .\n" + GOOD));
        assertTrue(invalid("@prefix a: <http://ex/ 1#> .\n@prefix a: <http://ex/2#> .\n" + GOOD));
        assertFalse(invalid("@prefix a: <http://ex/1#> .\n@prefix a: <http://ex/2#> .\n" + GOOD));
    }

    @Test
    void internationalPrefixNamesWithCombiningMarksAreValid() throws Exception {
        assertFalse(invalid("@prefix e\u0301t\u00e9: <http://ex/i#> .\n" + GOOD));
        assertFalse(invalid("@prefix \u65e5\u672c: <http://ex/j#> .\n" + GOOD));
        assertTrue(NamespaceValidator.isValidPrefix("e\u0301x"));
    }

    @Test
    void utf16FilesWithAByteOrderMarkAreReadCorrectly() throws Exception {
        assertFalse(invalid("\uFEFF" + GOOD, StandardCharsets.UTF_16BE));
        assertTrue(invalid("\uFEFF@prefix bad: <http://ex/a b> .\n" + GOOD, StandardCharsets.UTF_16LE));
    }

    @Test
    void aDeclarationFarBeyondTheFirstChunkIsFound() throws Exception {
        StringBuilder text = new StringBuilder(GOOD);
        for (int i = 0; i < 40_000; i++) {
            text.append("ex:s").append(i).append(" ex:p \"value ").append(i).append("\" .\n");
        }
        assertFalse(invalid(text.toString()));
        text.append("@prefix late: <http://ex/%3> .\n");
        assertTrue(invalid(text.toString()));
    }

    private static String xml(String root, String body) {
        return "<?xml version=\"1.0\"?>\n<rdf:RDF xmlns:rdf=\"http://www.w3.org/1999/02/22-rdf-syntax-ns#\" " + root + ">\n"
                + body + "\n</rdf:RDF>\n";
    }

    @Test
    void anInvalidNamespaceOnTheRootElementOfRdfXmlIsFound() throws Exception {
        assertTrue(invalid(xml("xmlns:bad=\"http://ex/a b\"", "")));
        assertFalse(invalid(xml("xmlns:ok=\"http://ex/ok#\"", "")));
    }

    @Test
    void anInvalidNamespaceDeclaredLateInRdfXmlIsFound() throws Exception {
        StringBuilder body = new StringBuilder();
        for (int i = 0; i < 3_000; i++) {
            body.append("<rdf:Description rdf:about=\"http://ex/s").append(i).append("\"/>\n");
        }
        assertFalse(invalid(xml("", body.toString())));
        body.append("<rdf:Description xmlns:late=\"http://ex/%3\" rdf:about=\"http://ex/z\"/>\n");
        assertTrue(invalid(xml("", body.toString())));
    }

    @Test
    void anUndeclaredDefaultNamespaceIsNotAProblem() throws Exception {
        assertFalse(invalid(xml("xmlns=\"\"", "")));
    }

    @Test
    void externalEntitiesAreNeverFetched() throws Exception {
        String hostile = "<?xml version=\"1.0\"?>\n<!DOCTYPE rdf:RDF [<!ENTITY x SYSTEM \"http://127.0.0.1:9/never\">]>\n"
                + "<rdf:RDF xmlns:rdf=\"http://www.w3.org/1999/02/22-rdf-syntax-ns#\">&x;</rdf:RDF>\n";
        assertFalse(invalid(hostile));
    }

    @Test
    void garbageAndEmptyFilesGiveNoVerdictAndNoCrash() throws Exception {
        assertFalse(invalid(""));
        assertFalse(invalid("this is not rdf at all \u0000\u0001"));
        assertFalse(invalid("<?xml version=\"1.0\"?><unclosed"));
    }

    @Test
    void rdfXmlWithAnotherPrefixAndNoXmlDeclarationIsStillRead() throws Exception {
        String root = "<r:RDF xmlns:r=\"http://www.w3.org/1999/02/22-rdf-syntax-ns#\" xmlns:bad=\"http://ex/%3\">\n</r:RDF>\n";
        assertTrue(invalid(root));
        assertFalse(invalid(root.replace("http://ex/%3", "http://ex/ok#")));
    }

    @Test
    void rdfXmlInUtf16WithAByteOrderMarkIsStillRead() throws Exception {
        assertTrue(invalid("\uFEFF" + xml("xmlns:bad=\"http://ex/a b\"", ""), StandardCharsets.UTF_16BE));
        assertFalse(invalid("\uFEFF" + xml("xmlns:ok=\"http://ex/ok#\"", ""), StandardCharsets.UTF_16LE));
    }

    @Test
    void anInvalidNestedNamespaceIsFoundAfterACommentAProcessingInstructionOrLongPadding() throws Exception {
        String root = "<r:RDF xmlns:r=\"http://www.w3.org/1999/02/22-rdf-syntax-ns#\"><r:Description xmlns:bad=\"http://ex/%3\"/></r:RDF>\n";
        assertTrue(invalid("<!-- a comment before the root -->\n" + root));
        assertTrue(invalid("<?xml-stylesheet href=\"x.css\"?>\n" + root));
        assertTrue(invalid(" ".repeat(2000) + root));
        assertFalse(invalid("<!-- a comment -->\n" + root.replace("http://ex/%3", "http://ex/ok#")));
    }

    @Test
    void aTurtleFileStartingWithAnIriIsNotTakenForXml() throws Exception {
        assertFalse(invalid("<http://ex/a> <http://ex/p> <http://ex/b> .\n"));
        assertTrue(invalid("<http://ex/a> <http://ex/p> <http://ex/b> .\n@prefix bad: <http://ex/a b> .\n"));
    }
}
