package self.research.ontology.swrl.service;

import org.junit.jupiter.api.Test;
import self.research.ontology.swrl.model.ExecutionResult;
import self.research.ontology.swrl.model.InferredAxiom;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static self.research.ontology.swrl.service.TriageHarness.rule;

class SelectedRuleSummaryTest {

    private static final String SENIOR = "Patient(?p) ^ hasAge(?p, ?a) ^ swrlb:greaterThanOrEqual(?a, 65) -> Senior(?p)";
    private static final String NEVER = "Patient(?p) ^ hasAge(?p, ?a) ^ swrlb:greaterThan(?a, 120) -> Senior(?p)";
    private static final String BACK = "Senior(?p) -> Patient(?p)";

    @SuppressWarnings("unchecked")
    private static Map<String, Map<String, Object>> rows(ExecutionResult result) {
        assertNotNull(result.getRuleSummary(), "rule summary");
        return ((List<Map<String, Object>>) result.getRuleSummary().get("rules")).stream()
                .collect(Collectors.toMap(row -> (String) row.get("ruleName"), Function.identity()));
    }

    @Test
    void runSelectedNamesTheRulesThatConcludedEachFact() throws Exception {
        TriageHarness harness = new TriageHarness(rule("r1", "Senior age", SENIOR), rule("r2", "Senior again", SENIOR),
                rule("r3", "Never", NEVER), rule("r4", "Back", BACK));

        ExecutionResult result = harness.service.executeSelectedRules("p1", List.of("r1", "r2", "r3", "r4"));

        assertTrue(result.isSuccess(), String.valueOf(result.getErrorMessage()));
        Map<String, Map<String, Object>> rows = rows(result);
        assertEquals("PRODUCED", rows.get("Senior age").get("result"));
        assertEquals(2, rows.get("Senior age").get("newFacts"));
        assertEquals(2, rows.get("Senior again").get("newFacts"));
        assertEquals("NO_MATCH", rows.get("Never").get("result"));
        assertEquals("greaterThan(?a, 120)", rows.get("Never").get("note"));
        assertEquals("NOTHING_NEW", rows.get("Back").get("result"));
        assertEquals(2, rows.get("Back").get("alreadyAsserted"));
        List<InferredAxiom> seniors = result.getInferredAxioms().stream()
                .filter(item -> "http://example.org/triage#Senior".equals(item.getObjectIri())).toList();
        assertEquals(2, seniors.size());
        seniors.forEach(item -> assertEquals(Set.of("Senior age", "Senior again"), Set.copyOf(item.getRuleNames())));
        assertEquals(true, result.getRuleSummary().get("exact"));
    }
}
