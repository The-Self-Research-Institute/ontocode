package self.research.ontology.owlEditor.controller;

import org.junit.jupiter.api.Test;
import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.model.OWLOntology;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;
import self.research.ontology.owlEditor.service.EditorReasonerCacheService;
import self.research.ontology.owlEditor.service.RuleRunAccess;
import self.research.ontology.owlEditor.service.RuleRunPager;
import self.research.ontology.owlEditor.service.RuleRunStore;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ReasonerControllerRuleSummaryTest {

    private static final String NS = "http://example.org/s#";
    private static final String DOC = "Prefix(:=<" + NS + ">)\nPrefix(rdfs:=<http://www.w3.org/2000/01/rdf-schema#>)\n"
            + "Ontology(<http://example.org/s>\n"
            + "Declaration(Class(:Patient))\nDeclaration(Class(:Adult))\nDeclaration(Class(:Child))\nDeclaration(Class(:Person))\n"
            + "Declaration(Class(:Senior))\nDeclaration(Class(:Kid))\nSubClassOf(:Patient :Person)\n"
            + "ClassAssertion(:Patient :ann)\nClassAssertion(:Patient :bob)\nClassAssertion(:Adult :ann)\n"
            + rule("AdultPatient", "ClassAtom(:Patient Variable(:p)) ClassAtom(:Adult Variable(:p))", "ClassAtom(:Senior Variable(:p))")
            + rule("Never", "ClassAtom(:Patient Variable(:p)) ClassAtom(:Child Variable(:p))", "ClassAtom(:Kid Variable(:p))")
            + rule("AlsoPerson", "ClassAtom(:Patient Variable(:p))", "ClassAtom(:Person Variable(:p))")
            + ")\n";

    private static String rule(String label, String body, String head) {
        return "DLSafeRule(Annotation(rdfs:label \"" + label + "\") Body(" + body + ") Head(" + head + "))\n";
    }

    private final RuleRunStore store = new RuleRunStore();

    private Map<String, Object> run() throws Exception {
        ReasonerController controller = new ReasonerController();
        EditorReasonerCacheService cache = mock(EditorReasonerCacheService.class);
        ReflectionTestUtils.setField(controller, "editorReasonerCache", cache);
        ReflectionTestUtils.setField(controller, "ruleRunStore", store);
        ReflectionTestUtils.setField(controller, "ruleRunAccess", new RuleRunAccess(null, true));
        controller.useRuleStage((ontology, rules) -> Optional.of(Set.of()));
        OWLOntology ontology = OWLManager.createOWLOntologyManager().loadOntologyFromOntologyDocument(
                new ByteArrayInputStream(DOC.getBytes(StandardCharsets.UTF_8)));
        when(cache.getOntology("p")).thenReturn(Optional.of(ontology));
        return controller.executeRules("p", null, false, new MockHttpServletRequest()).getBody();
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Map<String, Object>> rulesByName(Map<String, Object> body) {
        Map<String, Object> summary = (Map<String, Object>) body.get("ruleSummary");
        assertNotNull(summary);
        return ((List<Map<String, Object>>) summary.get("rules")).stream()
                .collect(Collectors.toMap(row -> (String) row.get("ruleName"), Function.identity()));
    }

    @Test
    @SuppressWarnings("unchecked")
    void executeAllReportsEachRuleAndNamesTheRuleOnEachFact() throws Exception {
        Map<String, Object> body = run();
        Map<String, Map<String, Object>> rules = rulesByName(body);
        assertEquals("PRODUCED", rules.get("AdultPatient").get("result"));
        assertEquals(1, rules.get("AdultPatient").get("newFacts"));
        assertEquals("NO_MATCH", rules.get("Never").get("result"));
        assertEquals("Child(?p)", rules.get("Never").get("note"));
        assertEquals("NOTHING_NEW", rules.get("AlsoPerson").get("result"));
        assertEquals(2, rules.get("AlsoPerson").get("alreadyKnown"));
        assertEquals(true, ((Map<String, Object>) body.get("ruleSummary")).get("exact"));
        Map<String, Object> senior = ((List<Map<String, Object>>) body.get("inferredAxioms")).stream()
                .filter(item -> (NS + "Senior").equals(item.get("objectIri"))).findFirst().orElseThrow();
        assertEquals(List.of("AdultPatient"), senior.get("ruleNames"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void theStoredRunCanBeFilteredToOneRule() throws Exception {
        Map<String, Object> body = run();
        RuleRunStore.Run stored = store.find((String) body.get("runId")).orElseThrow();
        Map<String, Object> page = RuleRunPager.page(stored, "rules", null, "AdultPatient", 0, 50);
        assertEquals(1, page.get("total"));
        List<Map<String, Object>> axioms = (List<Map<String, Object>>) page.get("axioms");
        assertEquals(List.of("AdultPatient"), axioms.get(0).get("ruleNames"));
        assertEquals(0, RuleRunPager.page(stored, "rules", null, "Never", 0, 50).get("total"));
        assertTrue((int) RuleRunPager.page(stored, "conclusions", null, "Never", 0, 50).get("total") > 0);
    }
}
