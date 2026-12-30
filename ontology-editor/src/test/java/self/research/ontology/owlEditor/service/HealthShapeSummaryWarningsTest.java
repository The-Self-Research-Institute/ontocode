package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import self.research.ontology.owlEditor.service.HealthShapeSummaryService.Summary;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class HealthShapeSummaryWarningsTest {

    private static final String HEAD = "@prefix sh: <http://www.w3.org/ns/shacl#> .\n@prefix ex: <urn:fixture:> .\n";

    private static Summary summarize(String body) {
        return HealthShapeSummary.summarize(HEAD + body);
    }

    @Test
    void aCleanRuleSetHasNoWarnings() {
        Summary summary = summarize("ex:S a sh:NodeShape ; sh:targetClass ex:P ; sh:property [ sh:path ex:n ; sh:minCount 1 ; sh:message \"x\" ] .");
        assertEquals("COMPLETE", summary.status());
        assertTrue(summary.warnings().isEmpty(), summary.warnings().toString());
    }

    @Test
    void aMisspelledKeywordIsWarnedAboutAndNamed() {
        Summary summary = summarize("ex:S a sh:NodeShape ; sh:targetClass ex:P ; sh:property [ sh:path ex:n ; sh:minCnt 1 ] .");
        assertEquals("COMPLETE", summary.status());
        assertEquals(1, summary.warnings().size());
        assertTrue(summary.warnings().get(0).startsWith("sh:minCnt is not a SHACL term"), summary.warnings().toString());
    }

    @Test
    void shapeInsteadOfNodeIsWarnedAbout() {
        Summary summary = summarize("ex:S a sh:NodeShape ; sh:targetClass ex:P ; sh:property [ sh:path ex:n ; sh:maxCount 1 ; sh:shape ex:D ] .\n"
                + "ex:D a sh:NodeShape ; sh:nodeKind sh:Literal .");
        assertEquals("COMPLETE", summary.status());
        assertEquals(List.of("sh:shape is not a SHACL term, so it has no effect. Check the spelling."), summary.warnings());
    }

    @Test
    void aRuleWithOnlyATextPatternHasNoWarnings() {
        Summary summary = summarize("ex:S a sh:NodeShape ; sh:targetClass ex:P ; sh:property ex:Q .\n"
                + "ex:Q a sh:PropertyShape ; sh:path ex:n ; sh:pattern \"^[A-Z]+$\" .");
        assertEquals("COMPLETE", summary.status());
        assertTrue(summary.warnings().isEmpty(), summary.warnings().toString());
    }

    @Test
    void aMisspelledTargetKeywordIsWarnedAbout() {
        Summary summary = summarize("ex:S a sh:NodeShape ; sh:targetClas ex:P ; sh:property [ sh:path ex:n ; sh:minCount 1 ] .");
        assertTrue(summary.warnings().stream().anyMatch((w) -> w.startsWith("sh:targetClas is not a SHACL term")), summary.warnings().toString());
    }

    @Test
    void aMisspelledShapeTypeIsWarnedAbout() {
        Summary summary = summarize("ex:S a sh:NodShape ; sh:targetClass ex:P .");
        assertTrue(summary.warnings().stream().anyMatch((w) -> w.startsWith("sh:NodShape is not a SHACL term")), summary.warnings().toString());
    }

    @Test
    void aNearMissNamespaceIsWarnedAbout() {
        Summary summary = HealthShapeSummary.summarize("@prefix sh: <http://www.w3.org/ns/shackl#> .\n@prefix ex: <urn:fixture:> .\n"
                + "ex:S a sh:NodeShape ; sh:targetClass ex:P ; sh:property [ sh:path ex:n ; sh:minCount 1 ] .");
        assertEquals("COMPLETE", summary.status());
        assertTrue(summary.warnings().stream().anyMatch((w) -> w.contains("http://www.w3.org/ns/shackl#") && w.contains("not the SHACL namespace")),
                summary.warnings().toString());
    }

    @Test
    void theW3cTestVocabularyIsNoTypingMistake() {
        Summary summary = summarize("@prefix sht: <http://www.w3.org/ns/shacl-test#> .\n"
                + "ex:S a sh:NodeShape ; sh:targetClass ex:P ; sh:property [ sh:path ex:n ; sh:minCount 1 ] .\n"
                + "ex:T a sht:Validate ; sht:shapesGraph ex:G ; sht:dataGraph ex:G .");
        assertEquals("COMPLETE", summary.status());
        assertTrue(summary.warnings().isEmpty(), summary.warnings().toString());
    }

    @Test
    void everyRealShaclTermAcrossTheSupportedVocabularyRaisesNoFalseWarning() {
        Summary summary = summarize("ex:S a sh:NodeShape ; sh:targetClass ex:P ; sh:deactivated false ; sh:severity sh:Info ; sh:name \"n\" ; sh:description \"d\" ; sh:order 1 ;\n"
                + "  sh:closed false ; sh:ignoredProperties ( ex:x ) ;\n"
                + "  sh:property [ sh:path ex:a ; sh:class ex:C ; sh:datatype <http://www.w3.org/2001/XMLSchema#string> ; sh:nodeKind sh:Literal ;\n"
                + "    sh:minCount 1 ; sh:maxCount 2 ; sh:minLength 1 ; sh:maxLength 9 ; sh:minInclusive 0 ; sh:maxInclusive 9 ; sh:minExclusive -1 ; sh:maxExclusive 10 ;\n"
                + "    sh:languageIn ( \"en\" ) ; sh:uniqueLang true ; sh:equals ex:b ; sh:disjoint ex:c ; sh:lessThan ex:d ; sh:lessThanOrEquals ex:e ;\n"
                + "    sh:hasValue ex:v ; sh:in ( ex:v ) ; sh:not [ sh:class ex:D ] ; sh:and ( [ sh:class ex:E ] ) ; sh:or ( [ sh:class ex:F ] ) ; sh:xone ( [ sh:class ex:G ] ) ;\n"
                + "    sh:qualifiedValueShape [ sh:class ex:H ] ; sh:qualifiedMinCount 1 ; sh:qualifiedMaxCount 2 ; sh:qualifiedValueShapesDisjoint true ] .");
        assertEquals("COMPLETE", summary.status());
        assertTrue(summary.warnings().isEmpty(), summary.warnings().toString());
    }

    @Test
    void noWarningsAreReturnedWhenTheRulesCannotBeRead() {
        Summary summary = HealthShapeSummary.summarize("not turtle");
        assertEquals("FAILED", summary.status());
        assertTrue(summary.warnings().isEmpty());
    }

    @Test
    void theWarningsAreSortedLimitedAndDeduplicated() {
        StringBuilder body = new StringBuilder();
        for (int i = 0; i < 15; i++) {
            body.append("ex:S").append(i).append(" a sh:NodeShape ; sh:typo").append(i).append(" 1 ; sh:typo0 2 .\n");
        }
        Summary summary = summarize(body.toString());
        assertEquals(10, summary.warnings().size());
        assertEquals(summary.warnings().stream().sorted().toList(), summary.warnings());
        assertEquals(summary.warnings().stream().distinct().count(), summary.warnings().size());
    }

    @Test
    void aShapeWithNoTargetStillGetsItsExistingExplanationInTheRules() {
        Summary summary = summarize("ex:S a sh:NodeShape ; sh:property [ sh:path ex:n ; sh:minCount 1 ] .");
        assertTrue(summary.rules().stream().anyMatch((rule) -> rule.sentences().stream().anyMatch((s) -> s.contains("has no target"))));
    }
}
