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
        assertEquals(List.of(new HealthIssueOrder.Group("SHACL_RESULT", Severity.ERROR, 2, 2),
                new HealthIssueOrder.Group("MISSING_LABEL", Severity.WARNING, 2),
                new HealthIssueOrder.Group("ISOLATED_CLASS", Severity.INFO, 1)), groups);
        assertEquals(List.of(), HealthIssueOrder.groups(List.of()));
    }

    @Test
    void shapeFindingsOfOneItemStayTogetherWithTheItemsWorstSeverityDecidingItsPlace() {
        var sorted = HealthIssueOrder.sort(List.of(
                shape("a1", Severity.WARNING, "urn:a", "Alpha"),
                shape("b1", Severity.ERROR, "urn:b", "Beta"),
                shape("a2", Severity.ERROR, "urn:a", "Alpha"),
                shape("c1", Severity.WARNING, "urn:c", "Gamma"),
                shape("b2", Severity.WARNING, "urn:b", "Beta")));
        assertEquals(List.of("a2", "a1", "b1", "b2", "c1"), sorted.stream().map(Issue::id).toList());
    }

    @Test
    void twoItemsWithTheSameLabelAreNotMerged() {
        var sorted = HealthIssueOrder.sort(List.of(
                shape("x1", Severity.ERROR, "urn:x", "Same"),
                shape("y1", Severity.ERROR, "urn:y", "Same"),
                shape("x2", Severity.ERROR, "urn:x", "Same"),
                shape("y2", Severity.ERROR, "urn:y", "Same")));
        assertEquals(List.of("x1", "x2", "y1", "y2"), sorted.stream().map(Issue::id).toList());
        assertTrue(HealthIssueOrder.sameItem(sorted.get(0), sorted.get(1)));
        assertFalse(HealthIssueOrder.sameItem(sorted.get(1), sorted.get(2)));
    }

    @Test
    void findingsWithoutAnItemAndOtherTypesAreNeverGrouped() {
        var noTarget = issue("n1", "SHACL_RESULT", Severity.ERROR, null);
        var other = issue("n2", "SHACL_RESULT", Severity.ERROR, null);
        assertFalse(HealthIssueOrder.sameItem(noTarget, other));
        var label1 = named("m1", "MISSING_LABEL", Severity.WARNING, "same");
        assertFalse(HealthIssueOrder.sameItem(label1, label1));
        assertEquals(List.of("m1"), HealthIssueOrder.sort(List.of(label1)).stream().map(Issue::id).toList());
    }

    @Test
    void shapeGroupCountsItemsAndEveryFindingWithoutAnItemIsItsOwnItem() {
        var groups = HealthIssueOrder.groups(List.of(
                shape("a1", Severity.ERROR, "urn:a", "A"), shape("a2", Severity.WARNING, "urn:a", "A"),
                shape("b1", Severity.ERROR, "urn:b", "B"), issue("n1", "SHACL_RESULT", Severity.ERROR, null)));
        assertEquals(List.of(new HealthIssueOrder.Group("SHACL_RESULT", Severity.ERROR, 4, 3)), groups);
    }

    private static Issue shape(String id, Severity severity, String iri, String label) {
        return issue(id, "SHACL_RESULT", severity, new Target("ENTITY", iri, "INDIVIDUAL", label, null));
    }

    private static Issue named(String id, String code, Severity severity, String label) {
        return issue(id, code, severity, new Target("ENTITY", "http://ex.org/z/" + id, "CLASS", label, null));
    }

    private static Issue issue(String id, String code, Severity severity, Target target) {
        return new Issue(id, code, severity, "Finding", target, null, false);
    }
}
