package self.research.ontology.owlEditor.service;

import org.apache.jena.graph.Graph;
import org.apache.jena.rdf.model.Model;
import org.apache.jena.rdf.model.ModelFactory;
import org.apache.jena.riot.Lang;
import org.apache.jena.riot.RDFParser;
import org.junit.jupiter.api.Test;

import java.util.Map;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.*;

class HealthShaclStableIdentityTest {
    private static final String PREFIXES = """
            @prefix sh: <http://www.w3.org/ns/shacl#> .
            @prefix ex: <http://example.org/p#> .
            @prefix owl: <http://www.w3.org/2002/07/owl#> .
            """;
    private static final String DATA = PREFIXES + """
            ex:p1 a owl:NamedIndividual, ex:Patient .
            ex:p2 a owl:NamedIndividual, ex:Patient ; ex:phone "1" ; ex:email "a@b", "c@d" .
            """;

    private static Graph graph(String turtle) {
        Model model = ModelFactory.createDefaultModel();
        RDFParser.create().fromString(turtle).lang(Lang.TURTLE).parse(model);
        return model.getGraph();
    }

    private static HealthShaclTrial.TrialResult run(String shapes, String data) {
        return HealthShaclTrial.validate(PREFIXES + shapes, graph(data), System.nanoTime() + TimeUnit.SECONDS.toNanos(20), 1_000);
    }

    private static Map<String, String> idsByPath(HealthShaclTrial.TrialResult result) {
        return result.findings().stream().collect(Collectors.toMap(issue -> issue.shacl().path(), HealthReportService.Issue::id));
    }

    private static String pick(Map<String, String> byPath, String name) {
        return byPath.entrySet().stream().filter(entry -> entry.getKey().contains(name)).map(Map.Entry::getValue)
                .findFirst().orElseThrow();
    }

    private static final String ONE_ANONYMOUS_RULE = """
            <urn:s:S> a sh:NodeShape ; sh:targetClass ex:Patient ;
                sh:property [ sh:path ex:phone ; sh:minCount 1 ] .
            """;

    @Test
    void anAnonymousPropertyShapeGetsTheSameIdOnEveryParseAndIsVerified() {
        Set<String> ids = new java.util.HashSet<>();
        for (int i = 0; i < 5; i++) {
            var result = run(ONE_ANONYMOUS_RULE, DATA);
            assertEquals("COMPLETE", result.check().status());
            assertNull(result.check().reason());
            assertEquals(1, result.findings().size());
            ids.add(result.findings().get(0).id());
        }
        assertEquals(1, ids.size());
    }

    @Test
    void editingOneRuleDoesNotChangeTheIdOfAnotherRuleInTheSameShape() {
        String before = """
                <urn:s:S> a sh:NodeShape ; sh:targetClass ex:Patient ;
                    sh:property [ sh:path ex:phone ; sh:minCount 1 ] ,
                                [ sh:path ex:email ; sh:minCount 1 ] .
                """;
        String after = before.replace("sh:path ex:email ; sh:minCount 1", "sh:path ex:email ; sh:minCount 2");
        var one = idsByPath(run(before, DATA));
        var two = idsByPath(run(after, DATA));
        assertEquals(2, one.size());
        assertEquals(pick(one, "phone"), pick(two, "phone"));
        assertNotEquals(pick(one, "email"), pick(two, "email"));
    }

    @Test
    void theSameAnonymousRuleUnderTwoDifferentShapesIsTwoFindings() {
        String shapes = """
                <urn:s:A> a sh:NodeShape ; sh:targetClass ex:Patient ; sh:property [ sh:path ex:phone ; sh:minCount 1 ] .
                <urn:s:B> a sh:NodeShape ; sh:targetClass ex:Patient ; sh:property [ sh:path ex:phone ; sh:minCount 1 ] .
                """;
        var result = run(shapes, DATA);
        assertEquals(2, result.findings().size());
        assertEquals(2, result.findings().stream().map(HealthReportService.Issue::id).distinct().count());
    }

    @Test
    void aFindingOnAnUnnamedItemKeepsItsIdWhenTheDataIsParsedAgain() {
        String data = PREFIXES + "[] a ex:Patient ; ex:name \"Ann\" .\n[] a ex:Patient ; ex:name \"Bob\" .\n";
        var first = run(ONE_ANONYMOUS_RULE, data);
        var second = run(ONE_ANONYMOUS_RULE, data);
        assertEquals(2, first.findings().size());
        assertNull(first.check().reason());
        assertEquals(first.findings().stream().map(HealthReportService.Issue::id).collect(Collectors.toSet()),
                second.findings().stream().map(HealthReportService.Issue::id).collect(Collectors.toSet()));
        assertEquals(2, first.findings().stream().map(HealthReportService.Issue::id).distinct().count());
    }

    @Test
    void aComplexPathStillMarksTheIdentityUnverified() {
        String shapes = """
                <urn:s:S> a sh:NodeShape ; sh:targetClass ex:Patient ;
                    sh:property [ sh:path [ sh:inversePath ex:knows ] ; sh:minCount 1 ] .
                """;
        var result = run(shapes, DATA);
        assertEquals("COMPLETE", result.check().status());
        assertEquals("SHACL_IDENTITY_UNVERIFIED", result.check().reason());
        assertFalse(result.findings().isEmpty());
    }

    @Test
    void anUnnamedItemTooBigToDescribeIsMarkedUnverifiedNotGuessed() {
        StringBuilder data = new StringBuilder(PREFIXES).append("_:root a ex:Patient .\n");
        for (int i = 0; i < 70; i++) {
            data.append("_:root ex:part _:c").append(i).append(" .\n");
            for (int j = 0; j < 70; j++) {
                data.append("_:c").append(i).append(" ex:part _:g").append(i).append('_').append(j).append(" .\n");
            }
        }
        var result = run(ONE_ANONYMOUS_RULE, data.toString());
        assertEquals("COMPLETE", result.check().status());
        assertEquals("SHACL_IDENTITY_UNVERIFIED", result.check().reason());
        assertEquals(1, result.findings().size());
    }

    @Test
    void aRealChangeInsideTheRuleIsStillADifferentFinding() {
        String other = ONE_ANONYMOUS_RULE.replace("sh:minCount 1", "sh:minCount 3");
        var one = run(ONE_ANONYMOUS_RULE, DATA).findings();
        var two = run(other, DATA).findings();
        assertEquals(1, one.size());
        assertNotEquals(one.get(0).id(), two.get(0).id());
    }
}
