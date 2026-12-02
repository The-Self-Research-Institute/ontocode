package self.research.ontology.common.rules;

import org.junit.jupiter.api.Test;
import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.io.StringDocumentSource;
import org.semanticweb.owlapi.model.AxiomType;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLAxiom;
import org.semanticweb.owlapi.model.OWLDataFactory;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.SWRLRule;
import self.research.ontology.common.rules.RuleAttribution.Result;
import self.research.ontology.common.rules.RuleAttribution.RuleSummary;

import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class RuleAttributionTest {

    private static final String NS = "http://example.org/a#";
    private static final OWLDataFactory DF = OWLManager.getOWLDataFactory();

    private static OWLOntology load(String rules) throws Exception {
        String text = "Prefix(:=<" + NS + ">)\nPrefix(rdfs:=<http://www.w3.org/2000/01/rdf-schema#>)\n"
                + "Prefix(swrlb:=<http://www.w3.org/2003/11/swrlb#>)\nPrefix(xsd:=<http://www.w3.org/2001/XMLSchema#>)\n"
                + "Ontology(<http://example.org/a>\n"
                + "ClassAssertion(:Patient :ann)\nClassAssertion(:Patient :bob)\nClassAssertion(:Adult :ann)\n"
                + "DataPropertyAssertion(:age :ann \"70\"^^xsd:integer)\nDataPropertyAssertion(:age :bob \"30\"^^xsd:integer)\n"
                + rules + ")";
        return OWLManager.createOWLOntologyManager().loadOntologyFromOntologyDocument(new StringDocumentSource(text));
    }

    private static String rule(String label, String body, String head) {
        return "DLSafeRule(Annotation(rdfs:label \"" + label + "\") Body(" + body + ") Head(" + head + "))\n";
    }

    private static OWLAxiom type(String cls, String ind) {
        return DF.getOWLClassAssertionAxiom(DF.getOWLClass(IRI.create(NS + cls)), DF.getOWLNamedIndividual(IRI.create(NS + ind)));
    }

    private static Set<OWLAxiom> asserted(OWLOntology ontology) {
        Set<OWLAxiom> out = new HashSet<>();
        ontology.getABoxAxioms(org.semanticweb.owlapi.model.parameters.Imports.INCLUDED).forEach(a -> out.add(a.getAxiomWithoutAnnotations()));
        return out;
    }

    private static Set<SWRLRule> rules(OWLOntology ontology) {
        return ontology.getAxioms(AxiomType.SWRL_RULE);
    }

    private static RuleSummary summary(RuleAttribution.Outcome outcome, String name) {
        return outcome.rules().stream().filter(r -> r.ruleName().equals(name)).findFirst().orElseThrow();
    }

    private static final String SENIOR_BODY = "ClassAtom(:Patient Variable(:p)) DataPropertyAtom(:age Variable(:p) Variable(:a)) "
            + "BuiltInAtom(swrlb:greaterThan Variable(:a) \"65\"^^xsd:integer)";

    @Test
    void aFactConcludedByTwoRulesCountsForEach() throws Exception {
        OWLOntology o = load(rule("Old", SENIOR_BODY, "ClassAtom(:Senior Variable(:p))")
                + rule("AdultPatient", "ClassAtom(:Patient Variable(:p)) ClassAtom(:Adult Variable(:p))", "ClassAtom(:Senior Variable(:p))"));
        OWLAxiom senior = type("Senior", "ann");
        var outcome = RuleAttribution.of(rules(o), Map.of(), asserted(o), List.of(senior), Set.of(senior), 1000);
        assertEquals(Set.of("Old", "AdultPatient"), Set.copyOf(outcome.rulesFor(senior)));
        assertEquals(1, summary(outcome, "Old").newFacts());
        assertEquals(1, summary(outcome, "AdultPatient").newFacts());
        assertTrue(outcome.exact());
    }

    @Test
    void aRuleWithAFunctionItCannotCheckOnlySaysCouldComeFrom() throws Exception {
        OWLOntology o = load(rule("Shout", "ClassAtom(:Patient Variable(:p)) DataPropertyAtom(:age Variable(:p) Variable(:a)) "
                + "BuiltInAtom(swrlb:abs Variable(:a) Variable(:a))", "ClassAtom(:Loud Variable(:p))"));
        OWLAxiom loud = type("Loud", "bob");
        var outcome = RuleAttribution.of(rules(o), Map.of(), asserted(o), List.of(loud), Set.of(loud), 1000);
        RuleSummary shout = summary(outcome, "Shout");
        assertEquals(Result.UNKNOWN, shout.result());
        assertEquals(1, shout.possibleFacts());
        assertTrue(shout.note().contains("abs"));
        assertEquals(List.of(), outcome.rulesFor(loud));
        assertEquals(List.of("Shout"), outcome.possibleFor(loud));
        assertFalse(outcome.exact());
    }

    @Test
    void aSkippedRuleIsNeverNamedAsASource() throws Exception {
        OWLOntology o = load(rule("Old", SENIOR_BODY, "ClassAtom(:Senior Variable(:p))"));
        OWLAxiom senior = type("Senior", "ann");
        var outcome = RuleAttribution.of(rules(o), Map.of("Old", "The rule engine is busy."), asserted(o), List.of(senior), Set.of(senior), 1000);
        assertEquals(Result.NOT_RUN, summary(outcome, "Old").result());
        assertEquals(List.of(), outcome.possibleFor(senior));
        assertEquals(1, outcome.unexplained());
    }

    @Test
    void aMatchWhoseConclusionIsMissingFromTheResultIsNotTrusted() throws Exception {
        OWLOntology o = load(rule("Old", SENIOR_BODY, "ClassAtom(:Senior Variable(:p))"));
        var outcome = RuleAttribution.of(rules(o), Map.of(), asserted(o), List.of(), Set.of(), 1000);
        assertEquals(Result.UNKNOWN, summary(outcome, "Old").result());
    }

    @Test
    void anUnexplainedFactOfARulesKindTurnsItsNoMatchIntoCouldComeFrom() throws Exception {
        OWLOntology o = load(rule("Young", "ClassAtom(:Patient Variable(:p)) DataPropertyAtom(:age Variable(:p) Variable(:a)) "
                + "BuiltInAtom(swrlb:lessThan Variable(:a) \"10\"^^xsd:integer)", "ClassAtom(:Child Variable(:p))"));
        OWLAxiom child = type("Child", "bob");
        var outcome = RuleAttribution.of(rules(o), Map.of(), asserted(o), List.of(child), Set.of(child), 1000);
        assertEquals(Result.UNKNOWN, summary(outcome, "Young").result());
        assertEquals(List.of("Young"), outcome.possibleFor(child));
    }

    @Test
    void aRuleWithNoMatchNamesTheConditionThatFoundNothing() throws Exception {
        OWLOntology o = load(rule("Young", "ClassAtom(:Patient Variable(:p)) DataPropertyAtom(:age Variable(:p) Variable(:a)) "
                + "BuiltInAtom(swrlb:lessThan Variable(:a) \"10\"^^xsd:integer)", "ClassAtom(:Child Variable(:p))"));
        var outcome = RuleAttribution.of(rules(o), Map.of(), asserted(o), List.of(), Set.of(), 1000);
        RuleSummary young = summary(outcome, "Young");
        assertEquals(Result.NO_MATCH, young.result());
        assertEquals("lessThan(?a, 10)", young.note());
        assertTrue(Set.of(NS + "ann", NS + "bob").contains(young.closestIndividual()));
    }
}
