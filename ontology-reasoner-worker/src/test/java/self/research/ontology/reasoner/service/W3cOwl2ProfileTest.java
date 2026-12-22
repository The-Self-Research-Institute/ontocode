package self.research.ontology.reasoner.service;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import org.junit.jupiter.api.io.TempDir;
import org.semanticweb.owlapi.model.OWLOntology;
import self.research.ontology.common.profile.OwlLoadGaps;
import self.research.ontology.common.profile.OwlProfileChecker;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;

class W3cOwl2ProfileTest {

    private static final String KNOWN_FAILURES = "known-failures-profiles.txt";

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
        results.write("owl2-profiles.json", "W3C OWL 2 test cases: profile identification");
    }

    @Test
    void theSuiteStatesEveryProfileForEveryApprovedCase() {
        Map<String, Integer> inside = new TreeMap<>();
        Map<String, Integer> outside = new TreeMap<>();
        for (W3cOwlSuite.Case test : approved()) {
            for (String profile : OwlProfileChecker.knownProfiles()) {
                assertNotEquals(test.profiles().contains(profile), test.deniedProfiles().contains(profile),
                        test.identifier() + " " + profile);
                (test.profiles().contains(profile) ? inside : outside).merge(profile, 1, Integer::sum);
            }
        }
        assertEquals(Map.of("DL", 266, "EL", 67, "QL", 45, "RL", 70), inside);
        assertEquals(Map.of("DL", 89, "EL", 288, "QL", 310, "RL", 285), outside);
    }

    @Test
    void everyKnownFailureNamesACheck() throws Exception {
        W3cResults listed = new W3cResults(KNOWN_FAILURES);
        assertEquals(1420, checks(listed).size());
        listed.assertListedNamesExist();
    }

    @TestFactory
    List<DynamicTest> profiles() {
        return checks(results);
    }

    private static List<W3cOwlSuite.Case> approved() {
        return suite.cases().stream()
                .filter(test -> test.approved() && test.types().contains("ProfileIdentificationTest")).toList();
    }

    private static List<DynamicTest> checks(W3cResults results) {
        List<DynamicTest> checks = new ArrayList<>();
        for (W3cOwlSuite.Case test : approved()) {
            for (String profile : OwlProfileChecker.knownProfiles()) {
                checks.add(results.check(test.identifier() + " " + profile,
                        () -> identify(test, profile, test.profiles().contains(profile))));
            }
        }
        return checks;
    }

    @SuppressWarnings("unchecked")
    private static String identify(W3cOwlSuite.Case test, String profile, boolean expected) throws Exception {
        List<Object> states = new ArrayList<>();
        List<Object> details = new ArrayList<>();
        for (W3cOwlSuite.Source source : test.inputs()) {
            OWLOntology ontology = loader.load(test, source);
            Map<String, Object> report = OwlProfileChecker.check(ontology, List.of(profile), ProfileCheckJob.limits(),
                    OwlLoadGaps.of(ontology), () -> false);
            Map<String, Object> result = ((List<Map<String, Object>>) report.get("profiles")).get(0);
            states.add(result.get("state"));
            details.addAll((List<Object>) report.get("incompleteReasons"));
            ((List<Map<String, Object>>) result.get("violations")).stream().limit(3)
                    .forEach(violation -> details.add(violation.get("message") + " " + violation.get("detail")));
        }
        boolean correct = expected
                ? states.stream().allMatch(OwlProfileChecker.CONFORMS::equals)
                : states.contains(OwlProfileChecker.VIOLATES);
        return correct ? null : "expected " + (expected ? OwlProfileChecker.CONFORMS : OwlProfileChecker.VIOLATES)
                + " but got " + states + " " + details;
    }
}
