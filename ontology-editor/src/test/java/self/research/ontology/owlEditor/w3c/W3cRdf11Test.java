package self.research.ontology.owlEditor.w3c;

import org.eclipse.rdf4j.model.Model;
import org.eclipse.rdf4j.model.impl.LinkedHashModel;
import org.eclipse.rdf4j.model.util.Models;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.rio.RDFParser;
import org.eclipse.rdf4j.rio.Rio;
import org.eclipse.rdf4j.rio.helpers.BasicParserSettings;
import org.eclipse.rdf4j.rio.helpers.StatementCollector;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.DynamicContainer;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import self.research.ontology.common.owl.SafeRdfParsing;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;

class W3cRdf11Test {

    private static final String ROOT_IRI = "https://w3c.github.io/rdf-tests/rdf/rdf11/";
    private static final Path ROOT = W3cFiles.directory("rdf11");
    private static final int TESTS = 993;
    private static final Map<String, RDFFormat> FOLDERS = Map.of(
            "rdf-n-triples", RDFFormat.NTRIPLES,
            "rdf-n-quads", RDFFormat.NQUADS,
            "rdf-turtle", RDFFormat.TURTLE,
            "rdf-trig", RDFFormat.TRIG,
            "rdf-xml", RDFFormat.RDFXML);
    private static final Set<String> TYPES = Set.of(
            "TestNTriplesPositiveSyntax", "TestNTriplesNegativeSyntax",
            "TestNQuadsPositiveSyntax", "TestNQuadsNegativeSyntax",
            "TestTurtlePositiveSyntax", "TestTurtleNegativeSyntax", "TestTurtleEval",
            "TestTrigPositiveSyntax", "TestTrigNegativeSyntax", "TestTrigEval",
            "TestXMLNegativeSyntax", "TestXMLEval");

    private static final W3cSuite CHECKED = new W3cSuite("rdf11", "rdf11-checked", TESTS);
    private static final W3cSuite BULK_LOAD = new W3cSuite("rdf11", "rdf11-bulk-load", TESTS);
    private static final List<DynamicContainer> CHECKED_TESTS =
            containers(CHECKED, format -> SafeRdfParsing.secure(Rio.createParser(format)));
    private static final List<DynamicContainer> BULK_LOAD_TESTS =
            containers(BULK_LOAD, W3cRdf11Test::bulkLoadParser);

    @TestFactory
    List<DynamicContainer> checkedParser() {
        return CHECKED_TESTS;
    }

    @TestFactory
    List<DynamicContainer> bulkLoadParser() {
        return BULK_LOAD_TESTS;
    }

    @Test
    void everyTestIsPresentAndEveryListedNameExists() {
        CHECKED.verifyLists();
        BULK_LOAD.verifyLists();
    }

    @AfterAll
    static void writeCounts() throws IOException {
        CHECKED.writeCounts();
        BULK_LOAD.writeCounts();
    }

    private static List<DynamicContainer> containers(W3cSuite suite, Function<RDFFormat, RDFParser> parsers) {
        List<DynamicContainer> containers = new ArrayList<>();
        FOLDERS.keySet().stream().sorted().forEach(folder -> containers.add(DynamicContainer.dynamicContainer(folder,
                W3cManifest.read(ROOT, folder, ROOT_IRI, TYPES).stream().map(entry -> suite.test(entry.key(),
                        entry.name(), entry.action(), () -> check(entry, parsers.apply(FOLDERS.get(folder))))).toList())));
        return containers;
    }

    private static RDFParser bulkLoadParser(RDFFormat format) {
        RDFParser parser = Rio.createParser(format);
        var config = parser.getParserConfig();
        config.set(BasicParserSettings.VERIFY_URI_SYNTAX, false);
        config.set(BasicParserSettings.VERIFY_DATATYPE_VALUES, false);
        config.set(BasicParserSettings.NORMALIZE_DATATYPE_VALUES, false);
        config.set(BasicParserSettings.FAIL_ON_UNKNOWN_DATATYPES, false);
        config.set(BasicParserSettings.FAIL_ON_UNKNOWN_LANGUAGES, false);
        config.addNonFatalError(BasicParserSettings.VERIFY_URI_SYNTAX);
        config.addNonFatalError(BasicParserSettings.VERIFY_DATATYPE_VALUES);
        config.addNonFatalError(BasicParserSettings.VERIFY_LANGUAGE_TAGS);
        return parser;
    }

    private static void check(W3cManifest.Entry entry, RDFParser parser) throws IOException {
        Model actual = new LinkedHashModel();
        parser.setRDFHandler(new StatementCollector(actual));
        RuntimeException refusal = null;
        try (InputStream in = Files.newInputStream(entry.action())) {
            parser.parse(in, entry.actionIri());
        } catch (RuntimeException e) {
            refusal = e;
        }
        if (entry.type().endsWith("NegativeSyntax")) {
            if (refusal == null) {
                throw new W3cSuite.Mismatch("invalid document accepted");
            }
            return;
        }
        if (refusal != null) {
            throw new W3cSuite.Mismatch("valid document refused: " + refusal.getMessage(), refusal);
        }
        if (entry.type().endsWith("Eval")) {
            Model expected = expected(entry.result());
            if (!Models.isomorphic(expected, actual)) {
                throw new W3cSuite.Mismatch("graphs differ, expected " + expected + " but got " + actual);
            }
        }
    }

    private static Model expected(Path file) throws IOException {
        RDFFormat format = file.toString().endsWith(".nq") ? RDFFormat.NQUADS : RDFFormat.NTRIPLES;
        try (InputStream in = Files.newInputStream(file)) {
            return Rio.parse(in, "", format);
        }
    }
}
