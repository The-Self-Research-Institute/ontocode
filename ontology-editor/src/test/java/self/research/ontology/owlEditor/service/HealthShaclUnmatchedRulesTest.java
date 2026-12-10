package self.research.ontology.owlEditor.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.apache.jena.rdf.model.ModelFactory;
import org.apache.jena.riot.Lang;
import org.apache.jena.riot.RDFParser;
import org.junit.jupiter.api.Test;
import self.research.ontology.owlEditor.service.HealthReportService.CheckResult;

import java.util.List;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class HealthShaclUnmatchedRulesTest {

    private static final String HEAD = "@prefix sh: <http://www.w3.org/ns/shacl#> .\n@prefix ex: <urn:fixture:> .\n"
            + "@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .\n";
    private static final String DATA = "@prefix ex: <urn:fixture:> .\nex:Alice a ex:Person ; ex:name \"Alice\" ; ex:knows ex:Bob .\nex:Bob a ex:Person .";

    private static HealthShaclTrial.TrialResult run(String shapes) {
        var data = ModelFactory.createDefaultModel();
        try {
            RDFParser.fromString(DATA, Lang.TURTLE).parse(data);
            return HealthShaclTrial.validate(HEAD + shapes, data.getGraph(), System.nanoTime() + TimeUnit.SECONDS.toNanos(10), 1000);
        } finally {
            data.close();
        }
    }

    private static List<String> unmatched(String shapes) {
        return run(shapes).check().unmatchedRules();
    }

    @Test
    void aRuleWhoseTargetClassHasNoItemsIsReportedByItsLabel() {
        assertEquals(List.of("Ghost rules"), unmatched(
                "ex:G a sh:NodeShape ; rdfs:label \"Ghost rules\" ; sh:targetClass ex:Ghost ; sh:property [ sh:path ex:name ; sh:minCount 1 ] ."));
    }

    @Test
    void aRuleThatMatchesItemsIsNotReported() {
        assertTrue(unmatched("ex:P a sh:NodeShape ; sh:targetClass ex:Person ; sh:property [ sh:path ex:name ; sh:minCount 1 ] .").isEmpty());
    }

    @Test
    void aRuleWithoutALabelIsNamedByTheEndOfItsIri() {
        assertEquals(List.of("Ghost"), unmatched("ex:Ghost a sh:NodeShape ; sh:targetClass ex:Nobody ; sh:property [ sh:path ex:name ; sh:minCount 1 ] ."));
    }

    @Test
    void targetsMadeOfASubjectOrObjectPropertyThatNobodyUsesAreReported() {
        assertEquals(List.of("S"), unmatched("ex:S a sh:NodeShape ; sh:targetSubjectsOf ex:hasDiscount ; sh:class ex:C ."));
        assertEquals(List.of("O"), unmatched("ex:O a sh:NodeShape ; sh:targetObjectsOf ex:purchasedPizza ; sh:class ex:C ."));
        assertTrue(unmatched("ex:S a sh:NodeShape ; sh:targetSubjectsOf ex:knows ; sh:class ex:Person .").isEmpty());
        assertTrue(unmatched("ex:O a sh:NodeShape ; sh:targetObjectsOf ex:knows ; sh:class ex:Person .").isEmpty());
    }

    @Test
    void aSwitchedOffRuleIsNeverReported() {
        assertTrue(unmatched("ex:G a sh:NodeShape ; sh:deactivated true ; sh:targetClass ex:Ghost ; sh:property [ sh:path ex:name ; sh:minCount 1 ] .").isEmpty());
    }

    @Test
    void onlyTheRulesThatMatchNothingAreListedWhenOthersDoMatch() {
        assertEquals(List.of("Ghost"), unmatched(
                "ex:P a sh:NodeShape ; sh:targetClass ex:Person ; sh:property [ sh:path ex:name ; sh:minCount 1 ] .\n"
                        + "ex:Ghost a sh:NodeShape ; sh:targetClass ex:Nobody ; sh:property [ sh:path ex:name ; sh:minCount 1 ] ."));
    }

    @Test
    void theListIsCappedAtTenNames() {
        StringBuilder many = new StringBuilder();
        for (int i = 0; i < 15; i++) {
            many.append("ex:G").append(i).append(" a sh:NodeShape ; sh:targetClass ex:None").append(i).append(" ; sh:class ex:C .\n");
        }
        assertEquals(10, unmatched(many.toString()).size());
    }

    @Test
    void aNamedTargetItemCountsAsMatchedEvenWhenItIsNotInTheDataBecauseSaclSaysSo() {
        assertTrue(unmatched("ex:N a sh:NodeShape ; sh:targetNode ex:NotInTheData ; sh:class ex:C .").isEmpty());
    }

    @Test
    void theRulesStillFindProblemsInTheItemsTheyDoMatch() {
        var result = run("ex:P a sh:NodeShape ; sh:targetClass ex:Person ; sh:property [ sh:path ex:name ; sh:minCount 1 ] .\n"
                + "ex:G a sh:NodeShape ; sh:targetClass ex:Ghost ; sh:property [ sh:path ex:name ; sh:minCount 1 ] .");
        assertEquals("COMPLETE", result.check().status());
        assertEquals(1, result.findings().size());
        assertEquals(List.of("G"), result.check().unmatchedRules());
    }

    @Test
    void failedOrUnreadableRunsCarryNoList() {
        var bad = HealthShaclTrial.validate("not turtle", ModelFactory.createDefaultModel().getGraph(),
                System.nanoTime() + TimeUnit.SECONDS.toNanos(5), 1000);
        assertEquals("FAILED", bad.check().status());
        assertTrue(bad.check().unmatchedRules().isEmpty());
    }

    @Test
    void theListIsSentToTheBrowserOnlyWhenItHasNames() throws Exception {
        ObjectMapper mapper = new ObjectMapper();
        String with = mapper.writeValueAsString(new CheckResult("SHACL_SHAPES", "COMPLETE", null, 5L, List.of("Ghost rules")));
        String without = mapper.writeValueAsString(new CheckResult("SHACL_SHAPES", "COMPLETE", null, 5L));
        String plain = mapper.writeValueAsString(new CheckResult("MISSING_LABEL", "COMPLETE", null));
        assertTrue(with.contains("\"unmatchedRules\":[\"Ghost rules\"]"), with);
        assertFalse(without.contains("unmatchedRules"), without);
        assertFalse(plain.contains("unmatchedRules"), plain);
    }

    @Test
    void anOldStoredCheckWithoutTheFieldStillReadsBack() throws Exception {
        CheckResult old = new ObjectMapper().readValue("{\"code\":\"SHACL_SHAPES\",\"status\":\"COMPLETE\",\"reason\":null,\"durationMs\":7}", CheckResult.class);
        assertEquals("SHACL_SHAPES", old.code());
        assertTrue(old.unmatchedRules() == null || old.unmatchedRules().isEmpty());
    }
}
