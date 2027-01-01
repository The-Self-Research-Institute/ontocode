package self.research.ontology.reasoner.service;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import org.junit.jupiter.api.io.TempDir;
import org.semanticweb.owlapi.model.OWLAxiom;
import org.semanticweb.owlapi.model.OWLOntology;
import self.research.ontology.common.profile.OwlLoadGaps;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

import static org.junit.jupiter.api.Assertions.assertEquals;

class W3cOwl2ReasoningTest {

    private static final String KNOWN_FAILURES = "known-failures-reasoning.txt";
    private static final long LIMIT_MS = 60_000;
    private static final long EXPECTED_TIMEOUT_LIMIT_MS = 5_000;

    private static final List<String> CHECKS =
            List.of("ConsistencyTest", "InconsistencyTest", "PositiveEntailmentTest", "NegativeEntailmentTest");

    private static final Set<String> CONCLUSIONS_WITHOUT_LOGICAL_AXIOMS = Set.of(
            "WebOnt-I4.6-005-Direct", "WebOnt-I5.26-010", "WebOnt-I5.5-005", "WebOnt-I5.8-011",
            "WebOnt-equivalentClass-008-Direct", "WebOnt-sameAs-001");

    private static final Set<String> UNREAD_TRIPLES_WITHOUT_LOGICAL_MEANING = Set.of(
            "New-Feature-AnnotationAnnotations-001", "WebOnt-I5.26-001", "WebOnt-I5.5-005");

    @TempDir
    static Path directory;

    private static W3cOwlSuite suite;
    private static W3cOwlLoader loader;
    private static W3cResults results;

    @BeforeAll
    static void readSuite() throws Exception {
        suite = W3cOwlSuite.read();
        loader = new W3cOwlLoader(suite, directory);
        results = new W3cResults(KNOWN_FAILURES);
    }

    @AfterAll
    static void writeCounts() throws Exception {
        results.write("owl2-reasoning.json", "W3C OWL 2 test cases: consistency and entailment");
    }

    @Test
    void theSuiteIsReadCompletely() {
        Map<String, Integer> statuses = new TreeMap<>();
        Map<String, Integer> direct = new TreeMap<>();
        Map<String, Integer> full = new TreeMap<>();
        for (W3cOwlSuite.Case test : suite.cases()) {
            statuses.merge(test.status(), 1, Integer::sum);
            if (test.approved()) {
                test.types().stream().filter(CHECKS::contains)
                        .forEach(type -> (test.directDl() ? direct : full).merge(type, 1, Integer::sum));
            }
        }
        assertEquals(Map.of("Approved", 355, "Proposed", 86, "Extracredit", 19, "None", 29), statuses);
        assertEquals(Map.of("ConsistencyTest", 169, "InconsistencyTest", 97, "PositiveEntailmentTest", 75,
                "NegativeEntailmentTest", 9), direct);
        assertEquals(Map.of("ConsistencyTest", 68, "InconsistencyTest", 21, "PositiveEntailmentTest", 68), full);
    }

    @Test
    void everyKnownFailureNamesACheck() throws Exception {
        W3cResults listed = new W3cResults(KNOWN_FAILURES);
        assertEquals(605, checks(listed).size());
        listed.assertListedNamesExist();
    }

    @TestFactory
    List<DynamicTest> reasoning() {
        return checks(results);
    }

    private static List<DynamicTest> checks(W3cResults results) {
        List<DynamicTest> checks = new ArrayList<>();
        for (W3cOwlSuite.Case test : suite.cases()) {
            for (String type : CHECKS) {
                if (!test.approved() || !test.types().contains(type)) {
                    continue;
                }
                String name = test.identifier() + " " + type;
                if (!test.directDl()) {
                    checks.add(results.skipped(name, "the ontology is OWL 2 Full, which a DL reasoner does not accept"));
                    continue;
                }
                checks.add(check(results, name, test, type, ReasonerType.HERMIT));
                if (test.profiles().contains("EL")) {
                    checks.add(check(results, name + " ELK", test, type, ReasonerType.ELK));
                }
            }
        }
        return checks;
    }

    private static DynamicTest check(W3cResults results, String name, W3cOwlSuite.Case test, String type,
                                     ReasonerType reasoner) {
        long limitMs = results.timeoutExpected(name) ? EXPECTED_TIMEOUT_LIMIT_MS : LIMIT_MS;
        return results.check(name, () -> switch (type) {
            case "ConsistencyTest" -> consistency(test, reasoner, limitMs, true);
            case "InconsistencyTest" -> consistency(test, reasoner, limitMs, false);
            case "PositiveEntailmentTest" -> entailment(test, test.conclusion(), reasoner, limitMs, true);
            default -> entailment(test, test.nonConclusion(), reasoner, limitMs, false);
        });
    }

    private static String consistency(W3cOwlSuite.Case test, ReasonerType type, long limitMs, boolean expected)
            throws Exception {
        boolean consistent = W3cReasoning.within(limitMs, read(test, test.premise()), type, r -> r.isConsistent());
        return consistent == expected ? null : "the reasoner says consistent=" + consistent;
    }

    private static String entailment(W3cOwlSuite.Case test, W3cOwlSuite.Source source, ReasonerType type, long limitMs,
                                     boolean expected) throws Exception {
        OWLOntology premise = read(test, test.premise());
        Set<OWLAxiom> conclusion = W3cOwlLoader.logicalAxioms(read(test, source), premise);
        if (conclusion.isEmpty() != CONCLUSIONS_WITHOUT_LOGICAL_AXIOMS.contains(test.identifier())) {
            throw new IllegalStateException("The number of logical axioms in the conclusion is " + conclusion.size());
        }
        boolean entailed = W3cReasoning.within(limitMs, premise, type, r -> r.isEntailed(conclusion));
        return entailed == expected ? null : "the reasoner says entailed=" + entailed + " for " + conclusion;
    }

    private static OWLOntology read(W3cOwlSuite.Case test, W3cOwlSuite.Source source) throws Exception {
        OWLOntology ontology = loader.load(test, source);
        List<String> gaps = OwlLoadGaps.of(ontology);
        if (!gaps.isEmpty() && !UNREAD_TRIPLES_WITHOUT_LOGICAL_MEANING.contains(test.identifier())) {
            throw new IllegalStateException("The ontology was not read completely: " + gaps);
        }
        return ontology;
    }
}
