package self.research.ontology.common.rules;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.semanticweb.HermiT.ReasonerFactory;
import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.model.AxiomType;
import org.semanticweb.owlapi.model.OWLAxiom;
import org.semanticweb.owlapi.model.OWLClassAssertionAxiom;
import org.semanticweb.owlapi.model.OWLDataPropertyAssertionAxiom;
import org.semanticweb.owlapi.model.OWLObjectPropertyAssertionAxiom;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.OWLPropertyAssertionAxiom;
import org.semanticweb.owlapi.model.parameters.Imports;
import self.research.ontology.common.rules.RuleAttribution.Result;
import self.research.ontology.common.rules.RuleAttribution.RuleSummary;

import java.io.InputStream;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class RuleAttributionCsvTest {

    private static final String FIXTURE = "/rules/csv-0-4-21-swrlfix.owl";

    private static RuleExecutionResult run;
    private static Set<OWLAxiom> ruleConclusions;
    private static RuleAttribution.Outcome outcome;
    private static Map<String, RuleSummary> byName;

    @BeforeAll
    static void executeAllRules() throws Exception {
        OWLOntology ontology;
        try (InputStream in = RuleAttributionCsvTest.class.getResourceAsStream(FIXTURE)) {
            ontology = OWLManager.createOWLOntologyManager().loadOntologyFromOntologyDocument(in);
        }
        run = new RuleExecution(new MiniRuleEngine(), new ReasonerFactory()::createReasoner, "HermiT")
                .runForDisplay(ontology, "csv", RuleExecutionLimits.defaults());
        Set<OWLAxiom> asserted = new HashSet<>();
        ontology.getABoxAxioms(Imports.INCLUDED).forEach(axiom -> asserted.add(axiom.getAxiomWithoutAnnotations()));
        Set<Object> heads = new HashSet<>();
        ontology.getAxioms(AxiomType.SWRL_RULE, Imports.INCLUDED).forEach(rule -> rule.head().forEach(atom -> heads.add(atom.getPredicate())));
        ruleConclusions = new HashSet<>();
        for (RuleExecutionResult.DerivedFact fact : run.derived()) {
            OWLAxiom axiom = fact.axiom();
            if (fact.origin() == RuleExecutionResult.Origin.RULE_ENGINE && !asserted.contains(axiom) && heads.contains(predicate(axiom))) {
                ruleConclusions.add(axiom);
            }
        }
        outcome = RuleAttribution.of(ontology.getAxioms(AxiomType.SWRL_RULE, Imports.INCLUDED), Map.of(), asserted,
                run.derived().stream().map(RuleExecutionResult.DerivedFact::axiom).toList(), ruleConclusions,
                RuleAttribution.DEFAULT_BUDGET_MILLIS);
        byName = outcome.rules().stream().collect(Collectors.toMap(RuleSummary::ruleName, Function.identity()));
    }

    private static Object predicate(OWLAxiom axiom) {
        if (axiom instanceof OWLClassAssertionAxiom a) {
            return a.getClassExpression();
        }
        if (axiom instanceof OWLObjectPropertyAssertionAxiom || axiom instanceof OWLDataPropertyAssertionAxiom) {
            return ((OWLPropertyAssertionAxiom<?, ?>) axiom).getProperty();
        }
        return null;
    }

    @Test
    void theRunMatchesTheMeasuredExecuteAllTotals() {
        assertTrue(run.complete(), run.message());
        assertEquals(849, run.derived().size());
        assertEquals(117, ruleConclusions.size());
        assertEquals(26, outcome.rules().size());
    }

    @Test
    void everyRuleFactHasExactlyOneConfirmedRule() {
        assertTrue(outcome.exact());
        assertEquals(0, outcome.unexplained());
        assertEquals(ruleConclusions, outcome.producedBy().keySet());
        assertTrue(outcome.producedBy().values().stream().allMatch(names -> names.size() == 1));
        assertEquals(117, outcome.rules().stream().mapToInt(RuleSummary::newFacts).sum());
    }

    @Test
    void rulesThatProducedFactsHaveTheirOwnCounts() {
        Map<String, Integer> expected = new LinkedHashMap<>();
        expected.put("R-CTX-Available", 23);
        expected.put("R-DQ-Valid", 16);
        expected.put("R-CTX-Unavailable", 13);
        expected.put("R-CTX-Evidence", 11);
        expected.put("R-REF-AnySex", 11);
        expected.put("R-ASSESS-HR", 6);
        expected.put("R-ASSESS-BP", 6);
        expected.put("R-CTX-NotAssessable", 5);
        expected.put("R-BP-Pair", 4);
        expected.put("R-OUT-Above", 4);
        expected.put("R-OUT-Within", 3);
        expected.put("R-HR-High", 3);
        expected.put("R-ASSESS-PR", 2);
        expected.put("R-BP-Order", 2);
        expected.put("R-CTX-Conflict", 2);
        expected.put("R-TR-High", 1);
        expected.put("R-DEM-Conflict", 1);
        expected.put("R-DEM-NotAssessable", 1);
        expected.put("R-OUT-Below", 1);
        expected.put("R-HR-Normal", 1);
        expected.put("R-HR-Low", 1);
        Map<String, Integer> actual = new LinkedHashMap<>();
        outcome.rules().stream().filter(rule -> rule.result() == Result.PRODUCED)
                .forEach(rule -> actual.put(rule.ruleName(), rule.newFacts()));
        assertEquals(sorted(expected), sorted(actual));
    }

    private static Map<String, Integer> sorted(Map<String, Integer> counts) {
        return counts.entrySet().stream().sorted(Map.Entry.comparingByKey())
                .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue, (a, b) -> a, LinkedHashMap::new));
    }

    @Test
    void threeRulesNeverMatchAndSayWhereTheyStopped() {
        assertEquals(Set.of("R-TR-Low", "R-ASSESS-HRV", "R-REF-SameSex"), namesWith(Result.NO_MATCH));
        assertEquals("lessThan(?v, ?l)", byName.get("R-TR-Low").note());
        assertEquals("TechnicallyValidMeasurementDatum(?d)", byName.get("R-ASSESS-HRV").note());
        assertEquals("https://w3id.org/sda/cvs/data#hrv_HRV1", byName.get("R-ASSESS-HRV").closestIndividual());
        assertEquals(0, byName.get("R-TR-Low").fired());
    }

    @Test
    void theTwoChainRulesMatchButAddNothingNew() {
        assertEquals(Set.of("R-CHAIN-DataSource", "R-CHAIN-IsAbout"), namesWith(Result.NOTHING_NEW));
        for (String name : Set.of("R-CHAIN-DataSource", "R-CHAIN-IsAbout")) {
            RuleSummary rule = byName.get(name);
            assertEquals(18, rule.fired());
            assertEquals(0, rule.newFacts());
            assertEquals(18, rule.alreadyKnown());
            assertEquals(0, rule.alreadyAsserted());
        }
    }

    private static Set<String> namesWith(Result result) {
        return outcome.rules().stream().filter(rule -> rule.result() == result).map(RuleSummary::ruleName).collect(Collectors.toSet());
    }
}
