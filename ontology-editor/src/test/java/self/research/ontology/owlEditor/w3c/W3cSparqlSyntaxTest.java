package self.research.ontology.owlEditor.w3c;

import org.apache.jena.query.QueryFactory;
import org.apache.jena.query.QueryParseException;
import org.apache.jena.query.Syntax;
import org.eclipse.rdf4j.query.MalformedQueryException;
import org.eclipse.rdf4j.query.QueryLanguage;
import org.eclipse.rdf4j.query.parser.QueryParserUtil;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.DynamicContainer;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import self.research.ontology.owlEditor.service.SparqlQueryBase;
import self.research.ontology.owlEditor.service.SparqlQueryGuard;
import self.research.ontology.owlEditor.service.SparqlQueryRejectedException;
import self.research.ontology.owlEditor.service.SparqlUpdateLimits;
import self.research.ontology.owlEditor.service.SparqlUpdateScoper;

import java.io.IOException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

class W3cSparqlSyntaxTest {

    private static final String ROOT_IRI = "https://w3c.github.io/rdf-tests/sparql/";
    private static final Path ROOT = W3cFiles.directory("sparql");
    private static final String PROJECT_GRAPH = "urn:w3c:project";
    private static final String ONTOLOGY_IRI = "http://example.org/w3c/ontology";
    private static final List<String> SYNTAX_REFUSALS = List.of("The query could not be parsed",
            "The update could not be parsed", "The query contains nested unicode escapes");
    private static final List<String> FOLDERS = List.of(
            "sparql10/syntax-sparql1", "sparql10/syntax-sparql2", "sparql10/syntax-sparql3",
            "sparql10/syntax-sparql4", "sparql10/syntax-sparql5",
            "sparql11/aggregates", "sparql11/construct", "sparql11/delete-insert", "sparql11/grouping",
            "sparql11/syntax-fed", "sparql11/syntax-query", "sparql11/syntax-update-1", "sparql11/syntax-update-2");
    private static final Set<String> TYPES = Set.of(
            "PositiveSyntaxTest", "NegativeSyntaxTest", "PositiveSyntaxTest11", "NegativeSyntaxTest11",
            "PositiveUpdateSyntaxTest11", "NegativeUpdateSyntaxTest11");

    private static final W3cSuite SUITE = new W3cSuite("sparql", "sparql-syntax", 371);
    private static final List<DynamicContainer> TESTS = containers();

    @TestFactory
    List<DynamicContainer> syntax() {
        return TESTS;
    }

    @Test
    void everyTestIsPresentAndEveryListedNameExists() {
        SUITE.verifyLists();
    }

    @AfterAll
    static void writeCounts() throws IOException {
        SUITE.writeCounts();
    }

    private static List<DynamicContainer> containers() {
        List<DynamicContainer> containers = new ArrayList<>();
        for (String folder : FOLDERS) {
            containers.add(DynamicContainer.dynamicContainer(folder,
                    W3cManifest.read(ROOT, folder, ROOT_IRI, TYPES).stream()
                            .map(entry -> SUITE.test(entry.key(), entry.name(), entry.action(), () -> check(entry)))
                            .toList()));
        }
        return containers;
    }

    private static void check(W3cManifest.Entry entry) {
        boolean update = entry.action().toString().endsWith(".ru");
        String written = W3cFiles.text(entry.action());
        String text = update ? SparqlQueryBase.updateWithBase(written, ONTOLOGY_IRI)
                : SparqlQueryBase.queryWithBase(written, ONTOLOGY_IRI);
        String parseError = null;
        String refusal = refusal(text, update);
        if (refusal != null && SYNTAX_REFUSALS.stream().anyMatch(refusal::startsWith)) {
            parseError = refusal;
        } else if (refusal != null) {
            SUITE.refusedByPolicy(entry.key(), refusal);
            parseError = update ? null : queryParseError(SparqlQueryGuard.decodeUnicodeEscapes(text));
        }
        if (parseError != null || refusal == null) {
            SUITE.notRefusedByPolicy(entry.key());
        }
        if (entry.type().startsWith("Negative")) {
            if (parseError == null) {
                throw new W3cSuite.Mismatch("invalid text accepted by the parser");
            }
        } else if (parseError != null) {
            throw new W3cSuite.Mismatch("valid text refused: " + parseError);
        }
    }

    private static String refusal(String text, boolean update) {
        try {
            if (update) {
                SparqlUpdateScoper.scope(text, PROJECT_GRAPH, List.of(), List::of, SparqlUpdateLimits.defaults());
            } else {
                SparqlQueryGuard.check(text, Set.of(PROJECT_GRAPH));
            }
            return null;
        } catch (SparqlQueryRejectedException e) {
            return e.getMessage();
        }
    }

    private static String queryParseError(String text) {
        try {
            QueryParserUtil.parseOperation(QueryLanguage.SPARQL, text, null);
            QueryFactory.create(text, Syntax.syntaxSPARQL_11);
            return null;
        } catch (MalformedQueryException | QueryParseException e) {
            return e.getMessage();
        }
    }
}
