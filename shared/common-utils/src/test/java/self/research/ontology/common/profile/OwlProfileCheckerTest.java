package self.research.ontology.common.profile;

import org.junit.jupiter.api.Test;
import org.semanticweb.owlapi.io.StringDocumentSource;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.OWLOntologyManager;
import self.research.ontology.common.owl.OntologyImports;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class OwlProfileCheckerTest {

    private static final String HEAD = "Prefix(:=<http://example.org/p#>)\n"
            + "Prefix(owl:=<http://www.w3.org/2002/07/owl#>)\n"
            + "Ontology(<http://example.org/p>\n";

    private static OWLOntology load(String axioms) throws Exception {
        OWLOntologyManager manager = OntologyImports.manager();
        return manager.loadOntologyFromOntologyDocument(new StringDocumentSource(HEAD + axioms + "\n)"));
    }

    @SuppressWarnings("unchecked")
    private static Map<String, String> states(Map<String, Object> report) {
        Map<String, String> out = new LinkedHashMap<>();
        for (Map<String, Object> p : (List<Map<String, Object>>) report.get("profiles")) {
            out.put((String) p.get("profile"), (String) p.get("state"));
        }
        return out;
    }

    private static Map<String, Object> run(String axioms) throws Exception {
        return OwlProfileChecker.check(load(axioms), null, OwlProfileLimits.defaults(), List.of(), () -> false);
    }

    @Test
    void aDisabledRuleIsLeftOutOfTheCheckButAnEnabledOneCounts() throws Exception {
        String rule = "Declaration(Class(:A))\nDeclaration(Class(:B))\n"
                + "DLSafeRule(%s Body(ClassAtom(:A Variable(<urn:swrl#x>))) Head(ClassAtom(:B Variable(<urn:swrl#x>))))";
        Map<String, String> enabled = states(run(rule.formatted("")));
        Map<String, String> disabled = states(run(rule.formatted("Annotation(<http://ontocode.org/ns#enabled> \"false\")")));
        assertEquals("violates", enabled.get("EL"));
        assertEquals("conforms", disabled.get("EL"));
        assertEquals("conforms", disabled.get("RL"));
    }

    @Test
    void emptyOntologyConformsToAllFourProfiles() throws Exception {
        Map<String, Object> report = run("");
        assertEquals(Map.of("DL", "conforms", "EL", "conforms", "QL", "conforms", "RL", "conforms"), states(report));
        assertTrue((Boolean) report.get("complete"));
    }

    @Test
    void anonymousOntologyWithNothingInItIsNeverReportedAsConforming() throws Exception {
        OWLOntology nothing = org.semanticweb.owlapi.apibinding.OWLManager.createOWLOntologyManager().createOntology();

        Map<String, Object> report = OwlProfileChecker.check(nothing, null, new OwlProfileLimits(200, 0, 0), List.of(), () -> false);

        assertFalse((Boolean) report.get("complete"));
        assertTrue(report.get("incompleteReasons").toString().contains("No ontology content"));
        assertEquals(Map.of("DL", "indeterminate", "EL", "indeterminate", "QL", "indeterminate", "RL", "indeterminate"), states(report));
    }

    @Test
    void existentialWithNamedFillerOnTheRightFitsDlElAndQl() throws Exception {
        Map<String, String> s = states(run("Declaration(Class(:A))\nDeclaration(Class(:B))\nDeclaration(ObjectProperty(:p))\n"
                + "SubClassOf(:A ObjectSomeValuesFrom(:p :B))"));
        assertEquals("conforms", s.get("DL"));
        assertEquals("conforms", s.get("EL"));
        assertEquals("conforms", s.get("QL"));
        assertEquals("violates", s.get("RL"));
    }

    @Test
    void existentialWithNamedFillerOnTheLeftBreaksQlOnly() throws Exception {
        Map<String, String> s = states(run("Declaration(Class(:A))\nDeclaration(Class(:B))\nDeclaration(ObjectProperty(:p))\n"
                + "SubClassOf(ObjectSomeValuesFrom(:p :B) :A)"));
        assertEquals("conforms", s.get("DL"));
        assertEquals("conforms", s.get("EL"));
        assertEquals("violates", s.get("QL"));
        assertEquals("conforms", s.get("RL"));
    }

    @Test
    void universalRestrictionOnTheRightFitsDlAndRlOnly() throws Exception {
        Map<String, String> s = states(run("Declaration(Class(:A))\nDeclaration(Class(:B))\nDeclaration(ObjectProperty(:p))\n"
                + "SubClassOf(:A ObjectAllValuesFrom(:p :B))"));
        assertEquals("conforms", s.get("DL"));
        assertEquals("violates", s.get("EL"));
        assertEquals("violates", s.get("QL"));
        assertEquals("conforms", s.get("RL"));
    }

    @Test
    void unionOnTheLeftFitsDlAndRlOnly() throws Exception {
        Map<String, String> s = states(run("Declaration(Class(:A))\nDeclaration(Class(:B))\nDeclaration(Class(:C))\n"
                + "SubClassOf(ObjectUnionOf(:A :B) :C)"));
        assertEquals("conforms", s.get("DL"));
        assertEquals("violates", s.get("EL"));
        assertEquals("violates", s.get("QL"));
        assertEquals("conforms", s.get("RL"));
    }

    @Test
    void minCardinalityFitsDlOnly() throws Exception {
        Map<String, String> s = states(run("Declaration(Class(:A))\nDeclaration(ObjectProperty(:p))\n"
                + "SubClassOf(:A ObjectMinCardinality(2 :p))"));
        assertEquals("conforms", s.get("DL"));
        assertEquals("violates", s.get("EL"));
        assertEquals("violates", s.get("QL"));
        assertEquals("violates", s.get("RL"));
    }

    @Test
    void cardinalityOnATransitivePropertyBreaksDl() throws Exception {
        Map<String, String> s = states(run("Declaration(Class(:A))\nDeclaration(ObjectProperty(:p))\n"
                + "TransitiveObjectProperty(:p)\nSubClassOf(:A ObjectMaxCardinality(1 :p))"));
        assertEquals("violates", s.get("DL"));
    }

    @Test
    void loadGapsMakeEveryProfileIndeterminate() throws Exception {
        Map<String, Object> report = OwlProfileChecker.check(load(""), null, OwlProfileLimits.defaults(),
                List.of("Import not loaded: http://example.org/missing"), () -> false);
        assertFalse((Boolean) report.get("complete"));
        for (String state : states(report).values()) {
            assertEquals("indeterminate", state);
        }
        assertEquals(List.of("Import not loaded: http://example.org/missing"), report.get("incompleteReasons"));
    }

    @Test
    void tooManyAxiomsIsRefusedAsIndeterminate() throws Exception {
        OwlProfileLimits tiny = new OwlProfileLimits(10, 1, 0.0);
        Map<String, Object> report = OwlProfileChecker.check(
                load("Declaration(Class(:A))\nDeclaration(Class(:B))\nSubClassOf(:A :B)"), null, tiny, List.of(), () -> false);
        assertFalse((Boolean) report.get("complete"));
        for (String state : states(report).values()) {
            assertEquals("indeterminate", state);
        }
        assertTrue(report.get("incompleteReasons").toString().contains("above the limit"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void violationListIsCappedButTheCountIsNot() throws Exception {
        StringBuilder ax = new StringBuilder("Declaration(ObjectProperty(:p))\nDeclaration(Class(:B))\n");
        for (int i = 0; i < 6; i++) {
            ax.append("Declaration(Class(:A").append(i).append("))\n");
            ax.append("SubClassOf(:A").append(i).append(" ObjectAllValuesFrom(:p :B))\n");
        }
        Map<String, Object> report = OwlProfileChecker.check(load(ax.toString()), List.of("EL"),
                new OwlProfileLimits(2, 0, 0.0), List.of(), () -> false);
        Map<String, Object> el = ((List<Map<String, Object>>) report.get("profiles")).get(0);
        assertEquals("violates", el.get("state"));
        assertEquals(2, el.get("shown"));
        assertTrue((Integer) el.get("violationCount") >= 6);
        assertEquals(Boolean.TRUE, el.get("truncated"));
        assertEquals(2, ((List<?>) el.get("violations")).size());
    }

    @Test
    @SuppressWarnings("unchecked")
    void violationNamesAnEntityWhenTheAxiomHasOne() throws Exception {
        Map<String, Object> report = OwlProfileChecker.check(
                load("Declaration(Class(:A))\nDeclaration(Class(:B))\nDeclaration(ObjectProperty(:p))\nSubClassOf(:A ObjectAllValuesFrom(:p :B))"),
                List.of("EL"), OwlProfileLimits.defaults(), List.of(), () -> false);
        Map<String, Object> first = ((List<Map<String, Object>>) ((List<Map<String, Object>>) report.get("profiles")).get(0)
                .get("violations")).get(0);
        assertTrue(first.get("entityIri").toString().startsWith("http://example.org/p#"));
        assertTrue(first.get("axiom").toString().contains("ObjectAllValuesFrom"));
    }

    @Test
    void stoppedCheckLeavesEveryProfileIndeterminate() throws Exception {
        Map<String, Object> report = OwlProfileChecker.check(load(""), null, OwlProfileLimits.defaults(), List.of(), () -> true);
        for (String state : states(report).values()) {
            assertEquals("indeterminate", state);
        }
        assertFalse((Boolean) report.get("complete"));
    }

    @Test
    void lowFreeMemoryStopsBeforeLoadingAnotherProfile() throws Exception {
        OwlProfileLimits impossible = new OwlProfileLimits(10, 0, 1.01);
        Map<String, Object> report = OwlProfileChecker.check(load(""), null, impossible, List.of(), () -> false);
        for (String state : states(report).values()) {
            assertEquals("indeterminate", state);
        }
        assertTrue(report.get("incompleteReasons").toString().contains("free memory"));
    }

    @Test
    void unknownProfileNameIsRejected() {
        assertThrows(IllegalArgumentException.class, () -> OwlProfileChecker.normalise(List.of("DL", "FULL")));
        assertThrows(IllegalArgumentException.class, () -> OwlProfileChecker.normalise(List.of("")));
    }

    @Test
    void profileNamesAreNormalisedAndOrdered() {
        assertEquals(List.of("DL", "EL", "QL", "RL"), OwlProfileChecker.normalise(null));
        assertEquals(List.of("EL", "RL"), OwlProfileChecker.normalise(new ArrayList<>(List.of("rl", " el ", "RL"))));
        assertEquals(List.of("QL"), OwlProfileChecker.normalise(List.of("OWL2_QL")));
    }

    @Test
    void anImportThatCannotBeLoadedIsReportedAsAGap() throws Exception {
        String rdf = "<?xml version=\"1.0\"?>\n<rdf:RDF xmlns:rdf=\"http://www.w3.org/1999/02/22-rdf-syntax-ns#\" "
                + "xmlns:owl=\"http://www.w3.org/2002/07/owl#\">\n"
                + "<owl:Ontology rdf:about=\"http://example.org/withimport\">"
                + "<owl:imports rdf:resource=\"http://example.invalid/not-there\"/></owl:Ontology>\n</rdf:RDF>";
        OWLOntology ontology = OntologyImports.manager().loadOntologyFromOntologyDocument(new StringDocumentSource(rdf));
        List<String> gaps = OwlLoadGaps.of(ontology);
        assertFalse(gaps.isEmpty());
        assertTrue(gaps.stream().anyMatch(g -> g.contains("example.invalid/not-there")));
        Map<String, Object> report = OwlProfileChecker.check(ontology, null, OwlProfileLimits.defaults(), gaps, () -> false);
        assertFalse((Boolean) report.get("complete"));
    }

    @Test
    void aProfileFinishedBeforeAStopKeepsItsAnswerAndTheInputStaysComplete() throws Exception {
        int[] calls = {0};
        Map<String, Object> report = OwlProfileChecker.check(load(""), null, OwlProfileLimits.defaults(), List.of(),
                () -> ++calls[0] > 1);
        Map<String, String> s = states(report);
        assertEquals("conforms", s.get("DL"));
        assertEquals("indeterminate", s.get("EL"));
        assertEquals("indeterminate", s.get("QL"));
        assertEquals("indeterminate", s.get("RL"));
        assertTrue((Boolean) report.get("inputComplete"));
        assertFalse((Boolean) report.get("complete"));
    }

    @Test
    void anIncompleteInputIsMarkedAsSuch() throws Exception {
        Map<String, Object> gaps = OwlProfileChecker.check(load(""), null, OwlProfileLimits.defaults(),
                List.of("Import not loaded: http://example.org/x"), () -> false);
        assertFalse((Boolean) gaps.get("inputComplete"));
        assertTrue((Boolean) OwlProfileChecker.check(load(""), null, OwlProfileLimits.defaults(), List.of(), () -> false).get("inputComplete"));
    }

    @Test
    void anOntologyOverTheAxiomLimitIsAnIncompleteInput() throws Exception {
        Map<String, Object> report = OwlProfileChecker.check(
                load("Declaration(Class(:A))\nDeclaration(Class(:B))\nSubClassOf(:A :B)"), null,
                new OwlProfileLimits(10, 1, 0.0), List.of(), () -> false);
        assertFalse((Boolean) report.get("inputComplete"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void problemsFoundInAPartlyReadOntologyAreStillListedButNotFinal() throws Exception {
        String axioms = "Declaration(Class(:A))\nDeclaration(Class(:B))\nDeclaration(ObjectProperty(:p))\n"
                + "SubClassOf(:A ObjectAllValuesFrom(:p :B))";
        Map<String, Object> report = OwlProfileChecker.check(load(axioms), List.of("EL"), OwlProfileLimits.defaults(),
                List.of("2 triples could not be read as axioms and were left out"), () -> false);
        Map<String, Object> el = ((List<Map<String, Object>>) report.get("profiles")).get(0);
        assertEquals("indeterminate", el.get("state"));
        assertTrue(((Number) el.get("violationCount")).intValue() > 0);
        assertTrue(el.get("reason").toString().contains("problems found"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void aRefusedReportHasNoConformingProfileAndReadsNothing() {
        Map<String, Object> report = OwlProfileChecker.refused(List.of("RL", "DL"), "Too big to load");
        assertEquals(Map.of("DL", "indeterminate", "RL", "indeterminate"), states(report));
        assertFalse((Boolean) report.get("complete"));
        assertFalse((Boolean) report.get("inputComplete"));
        assertEquals(List.of("Too big to load"), report.get("incompleteReasons"));
        assertEquals(Boolean.TRUE, report.get("refused"));
        assertFalse(report.containsKey("axiomCount"));
        assertFalse(report.containsKey("checkedAt"));
        ((List<Map<String, Object>>) report.get("profiles")).forEach(p -> assertEquals("Too big to load", p.get("reason")));
    }

    @Test
    void aReportFromARealCheckIsNotMarkedRefused() throws Exception {
        Map<String, Object> report = run("");
        assertFalse(report.containsKey("refused"));
        assertEquals(0L, report.get("axiomCount"));
        assertTrue(report.containsKey("checkedAt"));
    }

    private static String manyViolations(int count, boolean reversed) {
        StringBuilder sb = new StringBuilder("Declaration(ObjectProperty(:p))\nDeclaration(Class(:B))\n");
        for (int i = 0; i < count; i++) {
            int n = reversed ? count - 1 - i : i;
            sb.append("Declaration(Class(:C").append(String.format("%05d", n)).append("))\n");
            sb.append("SubClassOf(:C").append(String.format("%05d", n)).append(" ObjectAllValuesFrom(:p :B))\n");
        }
        return sb.toString();
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> elProfile(Map<String, Object> report) {
        return ((List<Map<String, Object>>) report.get("profiles")).stream().filter(p -> "EL".equals(p.get("profile"))).findFirst().orElseThrow();
    }

    @Test
    @SuppressWarnings("unchecked")
    void aHugeViolationSetIsCountedInFullButOnlyTheFirstFewAreKeptInOrder() throws Exception {
        Map<String, Object> report = OwlProfileChecker.check(load(manyViolations(3000, false)), List.of("EL"),
                new OwlProfileLimits(25, 0, 0.0), List.of(), () -> false);

        Map<String, Object> el = elProfile(report);
        assertEquals(3000, el.get("violationCount"));
        assertEquals(25, el.get("shown"));
        assertEquals(Boolean.TRUE, el.get("truncated"));
        List<String> axioms = ((List<Map<String, Object>>) el.get("violations")).stream().map(v -> String.valueOf(v.get("axiom"))).toList();
        assertEquals(axioms.stream().sorted().toList(), axioms);
        assertTrue(axioms.get(0).contains("C00000"));
        assertTrue(axioms.get(24).contains("C00024"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void theKeptViolationsDoNotDependOnTheOrderTheAxiomsWereLoadedIn() throws Exception {
        OwlProfileLimits limits = new OwlProfileLimits(10, 0, 0.0);
        Map<String, Object> forward = elProfile(OwlProfileChecker.check(load(manyViolations(500, false)), List.of("EL"), limits, List.of(), () -> false));
        Map<String, Object> backward = elProfile(OwlProfileChecker.check(load(manyViolations(500, true)), List.of("EL"), limits, List.of(), () -> false));

        assertEquals(forward.get("violations"), backward.get("violations"));
        assertEquals(500, backward.get("violationCount"));
    }

    @Test
    void aCapOfOneStillCountsEveryViolation() throws Exception {
        Map<String, Object> el = elProfile(OwlProfileChecker.check(load(manyViolations(40, false)), List.of("EL"),
                new OwlProfileLimits(1, 0, 0.0), List.of(), () -> false));

        assertEquals(40, el.get("violationCount"));
        assertEquals(1, el.get("shown"));
        assertEquals(Boolean.TRUE, el.get("truncated"));
    }

    @Test
    void leftOutRulesAreCountedSoTheAnswerCanSayWhatItCovers() throws Exception {
        String rule = "Declaration(Class(:A))\nDeclaration(Class(:B))\n"
                + "DLSafeRule(Annotation(<http://ontocode.org/ns#enabled> \"false\") Body(ClassAtom(:A Variable(<urn:swrl#x>))) Head(ClassAtom(:B Variable(<urn:swrl#x>))))\n"
                + "DLSafeRule(Body(ClassAtom(:B Variable(<urn:swrl#x>))) Head(ClassAtom(:A Variable(<urn:swrl#x>))))";
        Map<String, Object> report = run(rule);

        assertEquals(1L, report.get("excludedRules"));
        assertEquals(0L, run("Declaration(Class(:A))").get("excludedRules"));
    }

    @Test
    void theMemoryCheckBeforeLoadingRefusesOnlyWhenTheHeapIsBelowTheLimit() {
        assertEquals(null, OwlProfileChecker.memoryShortfall(new OwlProfileLimits(10, 0, 0.0)));
        assertTrue(OwlProfileChecker.memoryShortfall(new OwlProfileLimits(10, 0, 1.01)).contains("free memory"));
    }

    private static final String XSD = "<http://www.w3.org/2001/XMLSchema#";

    @Test
    void aPropertyChainFitsDlElAndRlButNotQl() throws Exception {
        Map<String, String> s = states(run("Declaration(ObjectProperty(:p))\nDeclaration(ObjectProperty(:q))\nDeclaration(ObjectProperty(:r))\n"
                + "SubObjectPropertyOf(ObjectPropertyChain(:p :q) :r)"));
        assertEquals("conforms", s.get("DL"));
        assertEquals("conforms", s.get("EL"));
        assertEquals("violates", s.get("QL"));
        assertEquals("conforms", s.get("RL"));
    }

    @Test
    void aCardinalityOnAPropertyDefinedByAChainBreaksDlBecauseThePropertyIsNotSimple() throws Exception {
        Map<String, String> s = states(run("Declaration(Class(:A))\nDeclaration(ObjectProperty(:p))\nDeclaration(ObjectProperty(:q))\n"
                + "Declaration(ObjectProperty(:r))\nSubObjectPropertyOf(ObjectPropertyChain(:p :q) :r)\n"
                + "SubClassOf(:A ObjectMaxCardinality(1 :r))"));
        assertEquals("violates", s.get("DL"));
    }

    @Test
    void aDatatypeRestrictionFitsDlButNotEl() throws Exception {
        Map<String, String> s = states(run("Declaration(Class(:A))\nDeclaration(DataProperty(:d))\n"
                + "SubClassOf(:A DataSomeValuesFrom(:d DatatypeRestriction(" + XSD + "integer> " + XSD + "minInclusive> \"5\"^^" + XSD + "integer>)))"));
        assertEquals("conforms", s.get("DL"));
        assertEquals("violates", s.get("EL"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void violationsComeBackInTheSameOrderWhateverOrderTheAxiomsWereLoadedIn() throws Exception {
        String decl = "Declaration(Class(:A))\nDeclaration(Class(:B))\nDeclaration(Class(:C))\nDeclaration(Class(:D))\nDeclaration(ObjectProperty(:p))\n";
        String[] universals = {"SubClassOf(:A ObjectAllValuesFrom(:p :B))", "SubClassOf(:B ObjectAllValuesFrom(:p :C))",
                "SubClassOf(:C ObjectAllValuesFrom(:p :D))", "SubClassOf(:D ObjectAllValuesFrom(:p :A))"};
        String forward = decl + String.join("\n", universals);
        java.util.List<String> reversed = new ArrayList<>(List.of(universals));
        java.util.Collections.reverse(reversed);
        List<String> first = messages(OwlProfileChecker.check(load(forward), List.of("EL"), OwlProfileLimits.defaults(), List.of(), () -> false));
        List<String> second = messages(OwlProfileChecker.check(load(decl + String.join("\n", reversed)), List.of("EL"), OwlProfileLimits.defaults(), List.of(), () -> false));
        assertEquals(4, first.size());
        assertEquals(first, second);
        assertEquals(first.stream().sorted().toList(), first);
    }

    @SuppressWarnings("unchecked")
    private static List<String> messages(Map<String, Object> report) {
        Map<String, Object> only = ((List<Map<String, Object>>) report.get("profiles")).get(0);
        return ((List<Map<String, Object>>) only.get("violations")).stream().map(v -> (String) v.get("message")).toList();
    }

    @Test
    void theSizeRuleRefusesOnlyWhenTheCountIsUnknownOrOverTheLimit() {
        assertEquals(null, OwlProfileChecker.sizeShortfall(5_000_000L, 5_000_000L));
        assertTrue(OwlProfileChecker.sizeShortfall(5_000_001L, 5_000_000L).contains("above the limit"));
        assertTrue(OwlProfileChecker.sizeShortfall(-1L, 5_000_000L).contains("could not be determined"));
        assertEquals(null, OwlProfileChecker.sizeShortfall(-1L, 0L));
    }

    @Test
    void aCompleteLoadHasNoGaps() throws Exception {
        assertEquals(List.of(), OwlLoadGaps.of(load("Declaration(Class(:A))")));
    }
}
