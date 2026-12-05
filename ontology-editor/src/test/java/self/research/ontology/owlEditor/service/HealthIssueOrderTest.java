package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import self.research.ontology.owlEditor.service.HealthReportService.Issue;
import self.research.ontology.owlEditor.service.HealthReportService.Severity;
import self.research.ontology.owlEditor.service.HealthReportService.Target;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class HealthIssueOrderTest {

    @Test
    void worstTypeComesFirstThenSeverityThenNameIgnoringCaseWithNaturalNumbers() {
        var sorted = HealthIssueOrder.sort(List.of(
                named("z", "ISOLATED_CLASS", Severity.INFO, "Pizza10"),
                named("y", "MISSING_LABEL", Severity.WARNING, "zebra"),
                named("x", "ISOLATED_CLASS", Severity.INFO, "pizza2"),
                named("w", "SHACL_RESULT", Severity.WARNING, "alpha"),
                named("v", "MISSING_LABEL", Severity.WARNING, "Apple"),
                named("u", "SHACL_RESULT", Severity.ERROR, "beta")));
        assertEquals(List.of("u", "w", "v", "y", "x", "z"), sorted.stream().map(Issue::id).toList());
    }

    @Test
    void typesWithTheSameWorstSeverityAreOrderedByCodeAndIdBreaksTies() {
        var sorted = HealthIssueOrder.sort(List.of(
                named("b", "UNUSED_PROPERTY", Severity.WARNING, "same"),
                named("a", "UNUSED_PROPERTY", Severity.WARNING, "same"),
                named("c", "MISSING_LABEL", Severity.WARNING, "zzz")));
        assertEquals(List.of("c", "a", "b"), sorted.stream().map(Issue::id).toList());
    }

    @Test
    void visibleNameIsTheLabelOrTheShortIriOrTheShortImportIri() {
        assertEquals("Margherita", HealthIssueOrder.name(issue("a", "MISSING_LABEL", Severity.WARNING,
                new Target("ENTITY", "http://ex.org/pizza#Pizza_1", "CLASS", " Margherita ", null))));
        assertEquals("Pizza_1", HealthIssueOrder.name(issue("a", "MISSING_LABEL", Severity.WARNING,
                new Target("ENTITY", "http://ex.org/pizza#Pizza_1", "CLASS", " ", null))));
        assertEquals("Topping", HealthIssueOrder.name(issue("a", "MISSING_LABEL", Severity.WARNING,
                new Target("ENTITY", "http://ex.org/onto/Topping/", "CLASS", null, null))));
        assertEquals("core.owl", HealthIssueOrder.name(issue("a", "IMPORT_RESOLUTION", Severity.ERROR,
                new Target("ONTOLOGY_IMPORTS", null, null, "Ignored label", "http://ex.org/core.owl"))));
        assertEquals("", HealthIssueOrder.name(issue("a", "SHACL_RESULT", Severity.ERROR, null)));
        assertEquals("urn:x", HealthIssueOrder.shortIri("urn:x"));
        assertEquals("", HealthIssueOrder.shortIri(null));
    }

    @Test
    void namesCompareNumbersByValueAndLettersIgnoringCase() {
        assertTrue(HealthIssueOrder.compareNames("Pizza2", "Pizza10") < 0);
        assertTrue(HealthIssueOrder.compareNames("pizza10", "Pizza2") > 0);
        assertTrue(HealthIssueOrder.compareNames("apple", "Banana") < 0);
        assertTrue(HealthIssueOrder.compareNames("Pizza", "Pizza2") < 0);
        assertTrue(HealthIssueOrder.compareNames("x99999999999999999999", "x100000000000000000000") < 0);
        assertTrue(HealthIssueOrder.compareNames("a1b", "a01b") < 0);
        assertNotEquals(0, HealthIssueOrder.compareNames("apple", "Apple"));
        assertEquals(0, HealthIssueOrder.compareNames("Same 7", "Same 7"));
    }

    @Test
    void groupsCountEveryIssueWithTheWorstSeverityInReportOrder() {
        var groups = HealthIssueOrder.groups(List.of(
                named("a", "ISOLATED_CLASS", Severity.INFO, "a"),
                named("b", "MISSING_LABEL", Severity.WARNING, "b"),
                named("c", "SHACL_RESULT", Severity.INFO, "c"),
                named("d", "MISSING_LABEL", Severity.WARNING, "d"),
                named("e", "SHACL_RESULT", Severity.ERROR, "e")));
        assertEquals(List.of(new HealthIssueOrder.Group("SHACL_RESULT", Severity.ERROR, 2),
                new HealthIssueOrder.Group("MISSING_LABEL", Severity.WARNING, 2),
                new HealthIssueOrder.Group("ISOLATED_CLASS", Severity.INFO, 1)), groups);
        assertEquals(List.of(), HealthIssueOrder.groups(List.of()));
    }

    private static Issue named(String id, String code, Severity severity, String label) {
        return issue(id, code, severity, new Target("ENTITY", "http://ex.org/z/" + id, "CLASS", label, null));
    }

    private static Issue issue(String id, String code, Severity severity, Target target) {
        return new Issue(id, code, severity, "Finding", target, null, false);
    }
}
