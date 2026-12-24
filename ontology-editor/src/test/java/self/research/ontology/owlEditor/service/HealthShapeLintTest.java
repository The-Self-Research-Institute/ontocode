package self.research.ontology.owlEditor.service;

import org.apache.jena.rdf.model.ModelFactory;
import org.apache.jena.riot.Lang;
import org.apache.jena.riot.RDFParser;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class HealthShapeLintTest {

    private static final String HEAD = "@prefix sh: <http://www.w3.org/ns/shacl#> .\n@prefix ex: <urn:fixture:> .\n"
            + "@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .\n";

    private static List<String> lint(String body) {
        var model = ModelFactory.createDefaultModel();
        try {
            RDFParser.fromString(HEAD + body, Lang.TURTLE).parse(model);
            return HealthShapeLint.of(model.getGraph());
        } finally {
            model.close();
        }
    }

    private static String property(String constraints) {
        return "ex:S a sh:NodeShape ; sh:targetClass ex:P ; sh:property [ sh:path ex:n ; " + constraints + " ] .";
    }

    @Test
    void aMinCountAboveTheMaxCountCanNeverPass() {
        assertEquals(List.of("the rule on n: sh:minCount 2 is bigger than sh:maxCount 1, so nothing can pass."),
                lint(property("sh:minCount 2 ; sh:maxCount 1")));
    }

    @Test
    void equalCountsAreFine() {
        assertTrue(lint(property("sh:minCount 1 ; sh:maxCount 1")).isEmpty());
    }

    @Test
    void negativeCountsAreNotValidCounts() {
        assertEquals(List.of("the rule on n: sh:maxCount -1 is below zero, so it is not a valid count."),
                lint(property("sh:maxCount -1")));
        assertEquals(List.of("the rule on n: sh:minCount -2 is below zero, so it is not a valid count."),
                lint(property("sh:minCount -2")));
    }

    @Test
    void aMinLengthAboveTheMaxLengthCanNeverPass() {
        assertEquals(List.of("the rule on n: sh:minLength 10 is bigger than sh:maxLength 3, so nothing can pass."),
                lint(property("sh:minLength 10 ; sh:maxLength 3")));
    }

    @Test
    void aLowestValueAboveTheHighestValueCanNeverPass() {
        List<String> found = lint(property("sh:minInclusive 10 ; sh:maxInclusive 5"));
        assertEquals(List.of("the rule on n: the lowest allowed value (10) is above the highest allowed value (5), so no value can pass."), found);
        assertEquals(1, lint(property("sh:minExclusive 5 ; sh:maxInclusive 3")).size());
        assertEquals(1, lint(property("sh:minInclusive 0 ; sh:maxExclusive 0")).size());
        assertEquals(1, lint(property("sh:minExclusive 4 ; sh:maxExclusive 4")).size());
    }

    @Test
    void validRangesAreNotFlagged() {
        assertTrue(lint(property("sh:minInclusive 0 ; sh:maxInclusive 0")).isEmpty());
        assertTrue(lint(property("sh:minExclusive 0 ; sh:maxExclusive 1")).isEmpty());
        assertTrue(lint(property("sh:minInclusive 0 ; sh:maxExclusive 1.5")).isEmpty());
        assertTrue(lint(property("sh:minInclusive 1")).isEmpty());
    }

    @Test
    void decimalsAndIntegersCompareByValue() {
        assertEquals(1, lint(property("sh:minInclusive 1.5 ; sh:maxInclusive 1")).size());
        assertTrue(lint(property("sh:minInclusive 1 ; sh:maxInclusive 1.5")).isEmpty());
    }

    @Test
    void anEmptyListMeansNothingCanPass() {
        assertEquals(List.of("the rule on n: sh:in is an empty list, so no value can pass."), lint(property("sh:in ()")));
        assertEquals(List.of("the rule on n: sh:languageIn is an empty list, so no value can pass."), lint(property("sh:languageIn ()")));
        assertTrue(lint(property("sh:in ( \"a\" )")).isEmpty());
    }

    @Test
    void anUnknownSeverityIsNamed() {
        assertEquals(List.of("the rule on n: sh:severity should be sh:Violation, sh:Warning or sh:Info."),
                lint(property("sh:minCount 1 ; sh:severity ex:Loud")));
        assertEquals(1, lint(property("sh:minCount 1 ; sh:severity \"high\"")).size());
        assertTrue(lint(property("sh:minCount 1 ; sh:severity sh:Warning")).isEmpty());
        assertTrue(lint(property("sh:minCount 1 ; sh:severity sh:Info")).isEmpty());
        assertTrue(lint(property("sh:minCount 1 ; sh:severity sh:Violation")).isEmpty());
    }

    @Test
    void aShapeWithNoConstraintsChecksNothing() {
        assertEquals(List.of("S has no constraints, so it checks nothing."), lint("ex:S a sh:NodeShape ; sh:targetClass ex:P ."));
        assertEquals(List.of("Q has no constraints, so it checks nothing."),
                lint("ex:S a sh:NodeShape ; sh:targetClass ex:P ; sh:property ex:Q .\nex:Q a sh:PropertyShape ; sh:path ex:n ."));
    }

    @Test
    void aShapeWithOnlyATextPatternIsNotCalledEmpty() {
        assertTrue(lint("ex:S a sh:NodeShape ; sh:targetClass ex:P ; sh:pattern \"^urn:\" .").isEmpty());
        assertTrue(lint("ex:Q a sh:PropertyShape ; sh:path ex:n ; sh:targetClass ex:P ; sh:pattern \"^[A-Z]+$\" ; sh:flags \"i\" .").isEmpty());
    }

    @Test
    void patternFlagsWithoutAPatternStillCheckNothing() {
        assertEquals(List.of("Q has no constraints, so it checks nothing."),
                lint("ex:Q a sh:PropertyShape ; sh:path ex:n ; sh:targetClass ex:P ; sh:flags \"i\" ."));
    }

    @Test
    void aSwitchedOffShapeIsNotFlaggedForHavingNoConstraints() {
        assertTrue(lint("ex:S a sh:NodeShape ; sh:targetClass ex:P ; sh:deactivated true .").isEmpty());
    }

    @Test
    void aShapeThatOnlyNestsOthersCountsAsHavingConstraints() {
        assertTrue(lint("ex:S a sh:NodeShape ; sh:targetClass ex:P ; sh:node ex:T .\nex:T a sh:NodeShape ; sh:class ex:C .").isEmpty());
        assertTrue(lint("ex:S a sh:NodeShape ; sh:targetClass ex:P ; sh:not [ sh:class ex:C ] .").isEmpty());
    }

    @Test
    void namesUseTheLabelThenTheIriNameThenThePath() {
        assertEquals(List.of("Pizza rules has no constraints, so it checks nothing."),
                lint("ex:S a sh:NodeShape ; rdfs:label \"Pizza rules\" ; sh:targetClass ex:P ."));
        assertEquals(List.of("a shape: sh:severity should be sh:Violation, sh:Warning or sh:Info."),
                lint("ex:S a sh:NodeShape ; sh:targetClass ex:P ; sh:minCount 1 ; sh:property [ sh:severity ex:X ; sh:minCount 1 ] ."));
    }

    @Test
    void aWholeRealisticRuleSetRaisesNothing() {
        assertTrue(lint("ex:PizzaShape a sh:NodeShape ; rdfs:label \"Pizza rules\" ; sh:targetClass ex:Pizza ;\n"
                + "  sh:property ex:Cal , ex:Size .\n"
                + "ex:Cal a sh:PropertyShape ; sh:path ex:cal ; sh:minCount 1 ; sh:maxCount 1 ; sh:minInclusive 150 ; sh:maxExclusive 1000 ; sh:severity sh:Warning .\n"
                + "ex:Size a sh:PropertyShape ; sh:path ex:size ; sh:in ( \"S\" \"M\" ) ; sh:languageIn ( \"en\" ) .\n"
                + "ex:Off a sh:NodeShape ; sh:targetClass ex:E ; sh:deactivated true ; sh:property [ sh:path ex:ssn ; sh:maxCount 1 ] .").isEmpty());
    }

    @Test
    void severalProblemsInOneShapeAreAllReported() {
        assertEquals(3, lint(property("sh:minCount 3 ; sh:maxCount 1 ; sh:minInclusive 9 ; sh:maxInclusive 1 ; sh:severity ex:Loud")).size());
    }
}
