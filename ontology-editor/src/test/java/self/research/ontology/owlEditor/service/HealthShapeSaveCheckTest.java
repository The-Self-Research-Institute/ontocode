package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import self.research.ontology.owlEditor.service.HealthShapeSaveCheck.Problem;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class HealthShapeSaveCheckTest {

    private static final String HEAD = "@prefix sh: <http://www.w3.org/ns/shacl#> .\n"
            + "@prefix ex: <urn:fixture:> .\n"
            + "@prefix owl: <http://www.w3.org/2002/07/owl#> .\n"
            + "@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .\n";

    private static final String GOOD = HEAD + "ex:S a sh:NodeShape ; sh:targetClass ex:Person ;\n"
            + "  sh:property [ sh:path ex:name ; sh:minCount 1 ; sh:message \"Name needed.\" ] .";

    private static Problem inspect(String body) {
        return HealthShapeSaveCheck.inspect(HEAD + body);
    }

    @Test
    void validShapesPass() {
        assertNull(HealthShapeSaveCheck.inspect(GOOD));
    }

    @Test
    void aMissingFinalPeriodIsStillReadableSoItIsNotBlocked() {
        assertNull(HealthShapeSaveCheck.inspect(GOOD.substring(0, GOOD.length() - 2)));
    }

    @Test
    void theRuleSetCutOffInsideAShapeIsRefusedWithAClearMessage() {
        Problem problem = inspect("ex:T a sh:NodeShape ; sh:targetClass ex:Employee ; sh:deactivated true ;\n"
                + "  sh:property [\n    sh:path ex:ssn ;\n    sh:maxCount 1 ;\n    sh:message \"SWITCHED OFF.\"\n");
        assertNotNull(problem);
        assertEquals("SHAPES_INVALID", problem.reason());
        assertTrue(problem.message().startsWith("The shape rules are not valid Turtle: "), problem.message());
    }

    @Test
    void brokenTurtleIsRefused() {
        for (String body : new String[]{
                "this is not turtle",
                "ex:S a sh:NodeShape ; sh:targetClass ex:Person ; sh:property [ sh:path ex:name ; sh:minCount 1 .",
                "nope:S a sh:NodeShape .",
                "ex:S a sh:NodeShape .\n!!! junk"}) {
            Problem problem = inspect(body);
            assertNotNull(problem, body);
            assertEquals("SHAPES_INVALID", problem.reason(), body);
        }
    }

    @Test
    void jsonAndXmlPastedInsteadOfTurtleAreRefused() {
        assertEquals("SHAPES_INVALID", HealthShapeSaveCheck.inspect("{ \"@context\": {}, \"@id\": \"urn:x\" }").reason());
        assertEquals("SHAPES_INVALID", HealthShapeSaveCheck.inspect("<?xml version=\"1.0\"?><rdf:RDF xmlns:rdf=\"http://www.w3.org/1999/02/22-rdf-syntax-ns#\"></rdf:RDF>").reason());
    }

    @Test
    void wrongSaclValuesAreRefusedAsInvalidShacl() {
        for (String body : new String[]{
                "ex:S a sh:NodeShape ; sh:targetClass ex:P ; sh:property [ sh:path ex:n ; sh:minCount \"many\" ] .",
                "ex:S a sh:NodeShape ; sh:targetClass ex:P ; sh:property [ sh:minCount 1 ] .",
                "ex:S a sh:NodeShape ; sh:targetClass ex:P ; sh:property [ sh:path ex:n ; sh:datatype \"string\" ] .",
                "ex:S a sh:NodeShape ; sh:targetClass ex:P ; sh:property [ sh:path ex:n ; sh:nodeKind ex:Whatever ] .",
                "ex:S a sh:NodeShape ; sh:targetClass ex:P ; sh:property [ sh:path ex:n ; sh:in \"a\" ] ."}) {
            Problem problem = inspect(body);
            assertNotNull(problem, body);
            assertEquals("SHAPES_INVALID", problem.reason(), body);
            assertTrue(problem.message().startsWith("The shape rules are not valid SHACL: "), problem.message());
        }
    }

    @Test
    void unsupportedFeaturesAreRefusedAndNamed() {
        String[][] cases = {
                {"ex:S a sh:NodeShape ; sh:sparql [ sh:select \"SELECT $this WHERE { $this ?p ?o }\" ] .", "SPARQL constraints (sh:sparql)"},
                {"ex:S a sh:NodeShape ; sh:targetClass ex:P ; sh:property [ sh:path ex:n ; sh:pattern \"(?=A)\" ] .", "the text pattern (?=A) (sh:pattern)"},
                {"ex:S a sh:NodeShape ; sh:targetClass ex:P ; sh:rule [ a sh:TripleRule ] .", "sh:rule"},
                {"ex:S a sh:NodeShape ; sh:target [ a sh:SPARQLTarget ] .", "sh:target"},
                {"ex:S a sh:NodeShape ; sh:targetClass ex:P ; sh:js [ sh:jsFunctionName \"f\" ] .", "JavaScript constraints (sh:js)"},
                {"<urn:x> owl:imports <urn:y> .\nex:S a sh:NodeShape ; sh:targetClass ex:P .", "owl:imports"}};
        for (String[] item : cases) {
            Problem problem = inspect(item[0]);
            assertNotNull(problem, item[0]);
            assertEquals("SHAPES_UNSUPPORTED", problem.reason(), item[0]);
            assertTrue(problem.message().contains(item[1]), problem.message());
        }
    }

    @Test
    void importingTheShaclVocabularyItselfIsAccepted() {
        for (String vocabulary : new String[] {"sh:", "<http://www.w3.org/ns/shacl>"}) {
            assertNull(inspect("<urn:x> a <http://www.w3.org/2002/07/owl#Ontology> ; <http://www.w3.org/2002/07/owl#imports> " + vocabulary
                    + " .\nex:S a sh:NodeShape ; sh:targetClass ex:P ; sh:property [ sh:path ex:n ; sh:minCount 1 ] ."), vocabulary);
        }
    }

    @Test
    void emptyAndBlankTextIsRefused() {
        assertEquals("SHAPES_EMPTY", HealthShapeSaveCheck.inspect(null).reason());
        assertEquals("SHAPES_EMPTY", HealthShapeSaveCheck.inspect("").reason());
        assertEquals("SHAPES_EMPTY", HealthShapeSaveCheck.inspect("  \n ").reason());
    }

    @Test
    void sizeLimitsAreRefused() {
        Problem tooLong = HealthShapeSaveCheck.inspect(GOOD + "\n# " + "x".repeat(HealthShaclTrial.SHAPE_CHARS));
        assertEquals("SHAPES_LIMIT", tooLong.reason());
        assertTrue(tooLong.message().contains("131,072"), tooLong.message());

        StringBuilder many = new StringBuilder(HEAD);
        for (int i = 0; i < 2_600; i++) {
            many.append("ex:S").append(i).append(" a sh:NodeShape ; sh:targetClass ex:P .\n");
        }
        assertEquals("SHAPES_LIMIT", HealthShapeSaveCheck.inspect(many.toString()).reason());
    }

    @Test
    void aRuleSetAsLargeAsTheEuropeanOpenDataRulesCanBeSaved() {
        StringBuilder rules = new StringBuilder(HEAD);
        for (int i = 0; i < 200; i++) {
            rules.append("ex:S").append(i).append(" a sh:NodeShape ; sh:targetClass ex:P ; sh:property [ sh:path ex:n ; sh:minCount 1 ] .\n");
        }
        assertEquals(null, HealthShapeSaveCheck.inspect(rules.toString()));
    }

    @Test
    void aTypoInAKeywordIsNotBlockedBecauseItIsOnlyAWarning() {
        assertNull(inspect("ex:S a sh:NodeShape ; sh:targetClass ex:P ; sh:property [ sh:path ex:n ; sh:minCnt 1 ] ."));
    }

    @Test
    void theMessageIsOneShortLineWithNoControlCharacters() {
        Problem problem = inspect("ex:S a sh:NodeShape ;\n\tsh:targetClass ex:P ;\n  \u0007 ?? \"broken");
        assertNotNull(problem);
        assertFalse(problem.message().contains("\n"));
        assertFalse(problem.message().contains("\t"));
        assertTrue(problem.message().length() < 260, problem.message());
    }

    @Test
    void theWholePizzaStyleRuleSetPasses() {
        String text = HEAD + "@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .\n"
                + "ex:PizzaShape a sh:NodeShape ; rdfs:label \"Pizza rules\" ; sh:targetClass ex:Pizza ;\n"
                + "  sh:property ex:Cal , ex:Size , ex:Code , ex:Lang .\n"
                + "ex:Cal a sh:PropertyShape ; sh:path ex:hasCaloricContent ; sh:minCount 1 ; sh:maxExclusive 1000 ; sh:severity sh:Warning .\n"
                + "ex:Size a sh:PropertyShape ; sh:path ex:hasSize ; sh:in ( \"Small\" \"Medium\" \"Large\" ) .\n"
                + "ex:Code a sh:PropertyShape ; sh:path ex:hasMenuCode ; sh:not [ sh:in ( \"TEST\" \"TODO\" ) ] .\n"
                + "ex:Lang a sh:PropertyShape ; sh:path rdfs:label ; sh:languageIn ( \"en\" \"it\" ) ; sh:uniqueLang true ; sh:severity sh:Info .\n"
                + "ex:N a sh:NodeShape ; sh:targetNode ex:C10 ; sh:property [ sh:path ex:n ; sh:minInclusive 2 ] .\n"
                + "ex:D a sh:NodeShape ; sh:targetSubjectsOf ex:hasDiscount ; sh:property [ sh:path ex:hasDiscount ; sh:maxInclusive 1.0 ] .\n"
                + "ex:O a sh:NodeShape ; sh:targetObjectsOf ex:purchasedPizza ; sh:class ex:Pizza .\n"
                + "ex:Off a sh:NodeShape ; sh:targetClass ex:Employee ; sh:deactivated true ; sh:property [ sh:path ex:ssn ; sh:maxCount 1 ] .\n";
        assertNull(HealthShapeSaveCheck.inspect(text));
    }
}
