package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.rio.RDFFormat;
import org.xml.sax.SAXException;
import org.xml.sax.SAXParseException;
import org.xml.sax.helpers.DefaultHandler;
import self.research.ontology.owlEditor.util.ImportFailureExplainer;
import self.research.ontology.owlEditor.util.RdfSourceDiagnostics;

import javax.xml.parsers.ParserConfigurationException;
import javax.xml.parsers.SAXParserFactory;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.Optional;

record SyntaxMistake(long line, String text) {

    private static final int HEAD_BYTES = 8_192;
    private static final Duration LONGEST_SEARCH = Duration.ofSeconds(20);
    private static final List<String> XML_STARTS = List.of("<?xml", "<!", "<rdf:RDF", "<Ontology");
    private static final List<String> BLOCKED_XML_FEATURES = List.of(
            "http://apache.org/xml/features/nonvalidating/load-external-dtd",
            "http://xml.org/sax/features/external-general-entities",
            "http://xml.org/sax/features/external-parameter-entities");

    static Optional<SyntaxMistake> find(Path file) {
        try {
            String head = head(file);
            boolean xml = XML_STARTS.stream().anyMatch(head::startsWith);
            if (!xml && !looksLikeTurtle(file, head)) return Optional.empty();
            if (xml && !head.contains("rdf:RDF")) return inOwlXml(file);
            return RdfSourceDiagnostics.firstRefusal(file, xml ? RDFFormat.RDFXML : RDFFormat.TURTLE, LONGEST_SEARCH)
                    .map(issue -> new SyntaxMistake(issue.line(), sentence(ImportFailureExplainer.advice(issue))));
        } catch (IOException | RuntimeException e) {
            return Optional.empty();
        }
    }

    static String firstLine(String text) {
        return text.split("\n", 2)[0];
    }

    private static String sentence(String text) {
        String line = firstLine(text);
        return line.isEmpty() ? line : Character.toUpperCase(line.charAt(0)) + line.substring(1);
    }

    private static String head(Path file) throws IOException {
        try (InputStream in = Files.newInputStream(file)) {
            String text = new String(in.readNBytes(HEAD_BYTES), StandardCharsets.UTF_8);
            return (text.startsWith("\uFEFF") ? text.substring(1) : text).stripLeading();
        }
    }

    private static boolean looksLikeTurtle(Path file, String head) {
        return file.toString().toLowerCase(Locale.ROOT).endsWith(".ttl")
                || head.contains("@prefix") || head.contains("PREFIX ");
    }

    private static Optional<SyntaxMistake> inOwlXml(Path file) throws IOException {
        try (InputStream in = Files.newInputStream(file)) {
            SAXParserFactory factory = SAXParserFactory.newInstance();
            for (String feature : BLOCKED_XML_FEATURES) factory.setFeature(feature, false);
            factory.newSAXParser().parse(in, new DefaultHandler());
            return Optional.empty();
        } catch (SAXParseException e) {
            return Optional.of(new SyntaxMistake(e.getLineNumber(), sentence(String.valueOf(e.getMessage()))));
        } catch (SAXException | ParserConfigurationException e) {
            return Optional.empty();
        }
    }
}
