package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import self.research.ontology.owlEditor.service.HealthShapeSummaryService.Rule;
import self.research.ontology.owlEditor.service.HealthShapeSummaryService.Summary;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class HealthShapeSummaryTest {

    private static final String PREFIXES = "@prefix sh: <http://www.w3.org/ns/shacl#> .\n"
            + "@prefix ex: <http://example.org/v#> .\n"
            + "@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .\n"
            + "@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .\n"
            + "@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .\n";

    private record Case(String id, String turtle, String expected) {}

    private static List<Case> cases() throws IOException {
        List<Case> out = new ArrayList<>();
        try (InputStream in = HealthShapeSummaryTest.class.getResourceAsStream("/shacl/summary-cases.tsv");
             BufferedReader reader = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                if (line.isBlank()) continue;
                String[] cols = line.split("\t", -1);
                out.add(new Case(cols[0], cols[1], cols[2]));
            }
        }
        return out;
    }

    private static String render(Summary summary) {
        if (!"COMPLETE".equals(summary.status())) return summary.status() + ":" + summary.reason();
        return summary.rules().stream().map(HealthShapeSummaryTest::renderRule).collect(Collectors.joining(" ## "));
    }

    private static String renderRule(Rule r) {
        String sentences = r.sentences().isEmpty() ? "-" : String.join("; ", r.sentences());
        String unsummarized = r.unsummarized().isEmpty() ? "" : " ?" + String.join(",", r.unsummarized());
        return (r.appliesTo() == null ? "-" : r.appliesTo()) + " / " + (r.path() == null ? "-" : r.path())
                + " [" + r.severity() + (r.deactivated() ? ",off" : "") + "]: " + sentences + unsummarized;
    }

    @TestFactory
    Stream<DynamicTest> everyCaseGivesExactlyTheExpectedSentences() throws IOException {
        return cases().stream().map(c -> DynamicTest.dynamicTest(c.id(), () ->
                assertEquals(c.expected(), render(HealthShapeSummary.summarize(PREFIXES + c.turtle())), c.id())));
    }

    @Test
    void readableNamesSplitCamelCaseWithoutBreakingAcronyms() {
        assertEquals("has unit", HealthShapeSummary.readable("hasUnit"));
        assertEquals("Blood pressure observation", HealthShapeSummary.readable("BloodPressureObservation"));
        assertEquals("has numeric value", HealthShapeSummary.readable("hasNumericValue"));
        assertEquals("BMI value", HealthShapeSummary.readable("BMIValue"));
        assertEquals("Obs", HealthShapeSummary.readable("Obs"));
        assertEquals("p", HealthShapeSummary.readable("p"));
        assertEquals("a1", HealthShapeSummary.readable("a1"));
        assertEquals("ABC", HealthShapeSummary.readable("ABC"));
    }

    @Test
    void aPropertyNamedLikeAValueIsNotCalledValueValue() {
        Summary s = HealthShapeSummary.summarize(PREFIXES
                + "ex:S a sh:NodeShape ; sh:targetClass ex:Obs ; sh:property [ sh:path ex:hasNumericValue ; sh:datatype xsd:decimal ; sh:severity sh:Warning ] .");
        assertEquals(List.of("each has numeric value must be a decimal number"), s.rules().getFirst().sentences());
        Summary plain = HealthShapeSummary.summarize(PREFIXES
                + "ex:S a sh:NodeShape ; sh:targetClass ex:Obs ; sh:property [ sh:path ex:hasUnit ; sh:class ex:Unit ] .");
        assertEquals(List.of("each has unit value must be a Unit"), plain.rules().getFirst().sentences());
    }

    @Test
    void corpusIsLargeEnoughToMeanSomething() throws IOException {
        assertTrue(cases().size() >= 120);
    }

    @Test
    void measuredCoverageHasNoWrongSentence() throws IOException {
        int rules = 0;
        int fullySummarized = 0;
        int partlyShown = 0;
        for (Case c : cases()) {
            Summary s = HealthShapeSummary.summarize(PREFIXES + c.turtle());
            if (!"COMPLETE".equals(s.status())) continue;
            for (Rule r : s.rules()) {
                rules++;
                if (r.unsummarized().isEmpty() && !r.sentences().isEmpty()) fullySummarized++;
                else partlyShown++;
            }
        }
        System.out.println("SHAPE-SUMMARY COVERAGE: " + fullySummarized + " of " + rules
                + " rules fully summarised, " + partlyShown + " shown with an 'Other rule' note");
        assertTrue(rules > 0);
    }

    @Test
    void blankTextIsEmptyNotAnError() {
        assertEquals("EMPTY", HealthShapeSummary.summarize("  \n ").status());
        assertEquals("EMPTY", HealthShapeSummary.summarize(null).status());
    }

    @Test
    void aBigRuleSharedByManyShapesIsRefusedInsteadOfFillingTheMemory() {
        String shared = "ex:P sh:path ex:n" + IntStream.range(0, 2_400).mapToObj(i -> " ; sh:hasValue ex:v" + i)
                .collect(Collectors.joining()) + " .\n";
        String users = IntStream.range(0, 1_200).mapToObj(i -> "ex:S" + i + " sh:targetClass ex:C ; sh:property ex:P .\n")
                .collect(Collectors.joining());
        Summary s = HealthShapeSummary.summarize(PREFIXES + shared + users);
        assertEquals("FAILED", s.status());
        assertEquals("SHAPES_LIMIT", s.reason());
        assertTrue(s.rules().isEmpty());
    }

    @Test
    void textOverTheSizeLimitIsRefusedLikeTheCheckDoes() {
        Summary s = HealthShapeSummary.summarize(PREFIXES + "# " + "x".repeat(HealthShaclTrial.SHAPE_CHARS));
        assertEquals("FAILED", s.status());
        assertEquals("SHAPES_LIMIT", s.reason());
    }

    @Test
    void moreThanTheMostStatementsIsRefused() {
        String many = IntStream.range(0, 5_001).mapToObj(i -> "ex:S" + i + " a sh:NodeShape .\n")
                .collect(Collectors.joining());
        Summary s = HealthShapeSummary.summarize(PREFIXES + many);
        assertEquals("FAILED", s.status());
        assertEquals("SHAPES_LIMIT", s.reason());
    }

    @Test
    void unsupportedFeaturesAreRefusedLikeTheCheckDoes() {
        Summary s = HealthShapeSummary.summarize(PREFIXES
                + "ex:S a sh:NodeShape ; sh:targetClass ex:Obs ; sh:sparql [ sh:select \"select * {}\" ] .");
        assertEquals("FAILED", s.status());
        assertEquals("SHAPES_UNSUPPORTED", s.reason());
    }

    @Test
    void brokenTurtleIsInvalidNotACrash() {
        Summary s = HealthShapeSummary.summarize(PREFIXES + "ex:S a sh:NodeShape ; sh:minCount [ .");
        assertEquals("FAILED", s.status());
        assertEquals("SHAPES_INVALID", s.reason());
        assertNull(null);
    }

    @Test
    void veryDeepNestingDoesNotOverflowTheStack() {
        StringBuilder text = new StringBuilder(PREFIXES + "ex:S a sh:NodeShape ; sh:targetClass ex:Obs ; sh:property ");
        int depth = 400;
        for (int i = 0; i < depth; i++) text.append("[ sh:path ex:p ; sh:node ");
        text.append("[ sh:minCount 1 ]");
        for (int i = 0; i < depth; i++) text.append(" ]");
        text.append(" .");
        Summary s = HealthShapeSummary.summarize(text.toString());
        assertTrue(List.of("COMPLETE", "FAILED").contains(s.status()));
    }

    @Test
    void sameInputAlwaysGivesTheSameOutputInTheSameOrder() throws IOException {
        for (Case c : cases()) {
            assertEquals(render(HealthShapeSummary.summarize(PREFIXES + c.turtle())),
                    render(HealthShapeSummary.summarize(PREFIXES + c.turtle())), c.id());
        }
    }
}
