package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import self.research.ontology.owlEditor.service.HealthReportService.*;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

class HealthReportPagesTest {

    private static Issue shape(String id, Severity severity, String iri) {
        return new Issue(id, "SHACL_RESULT", severity, "m", new Target("ENTITY", iri, "INDIVIDUAL", iri, null), null, false);
    }

    private static Run run(List<Issue> issues) {
        Run run = new Run(new Key("p", "r1", null, Scope.SAVED, null, null), Set.of("SHACL_SHAPES"), null, List.of("SHACL_SHAPES"));
        Instant now = Instant.now();
        run.result = new Result(Status.COMPLETE, HealthIssueOrder.sort(issues),
                List.of(new CheckResult("SHACL_SHAPES", "COMPLETE", null)), now, now, false);
        return run;
    }

    @Test
    void aPageNeverEndsInTheMiddleOfAnItem() {
        var run = run(List.of(
                shape("a1", Severity.ERROR, "urn:a"), shape("a2", Severity.ERROR, "urn:a"), shape("a3", Severity.ERROR, "urn:a"),
                shape("b1", Severity.ERROR, "urn:b"), shape("b2", Severity.ERROR, "urn:b")));
        var first = HealthReportPages.page(run, null, 2, null);
        assertEquals(List.of("a1", "a2", "a3"), first.issues().stream().map(Issue::id).toList());
        assertNotNull(first.nextCursor());
        var second = HealthReportPages.page(run, first.nextCursor(), 2, null);
        assertEquals(List.of("b1", "b2"), second.issues().stream().map(Issue::id).toList());
        assertNull(second.nextCursor());
    }

    @Test
    void thePageIsOnlyExtendedWhenTheLimitFallsInsideAnItem() {
        var run = run(List.of(
                shape("a1", Severity.ERROR, "urn:a"), shape("a2", Severity.ERROR, "urn:a"),
                shape("b1", Severity.ERROR, "urn:b"), shape("b2", Severity.ERROR, "urn:b")));
        var first = HealthReportPages.page(run, null, 2, null);
        assertEquals(List.of("a1", "a2"), first.issues().stream().map(Issue::id).toList());
        var second = HealthReportPages.page(run, first.nextCursor(), 2, null);
        assertEquals(List.of("b1", "b2"), second.issues().stream().map(Issue::id).toList());
    }

    @Test
    void theExtensionIsCappedSoPagesStayBounded() {
        List<Issue> issues = new ArrayList<>();
        int total = HealthReportPages.MAX_ITEM_EXTRA + 30;
        for (int i = 0; i < total; i++) issues.add(shape(String.format("f%03d", i), Severity.ERROR, "urn:big"));
        var run = run(issues);
        var first = HealthReportPages.page(run, null, 5, null);
        assertEquals(5 + HealthReportPages.MAX_ITEM_EXTRA, first.issues().size());
        var rest = HealthReportPages.page(run, first.nextCursor(), 5, null);
        assertTrue(first.issues().getLast().id().compareTo(rest.issues().getFirst().id()) < 0);
    }

    @Test
    void otherProblemTypesStillPageByTheExactLimit() {
        List<Issue> issues = new ArrayList<>();
        for (int i = 0; i < 6; i++) {
            issues.add(new Issue("l" + i, "MISSING_LABEL", Severity.WARNING, "m",
                    new Target("ENTITY", "urn:same", "CLASS", "same", null), null, false));
        }
        var run = run(issues);
        assertEquals(3, HealthReportPages.page(run, null, 3, null).issues().size());
    }

    @Test
    void theShapeGroupReportsHowManyItemsAreAffected() {
        var run = run(List.of(shape("a1", Severity.ERROR, "urn:a"), shape("a2", Severity.WARNING, "urn:a"),
                shape("b1", Severity.ERROR, "urn:b")));
        var group = HealthReportPages.page(run, null, 10, null).groups().getFirst();
        assertEquals("SHACL_RESULT", group.code());
        assertEquals(3, group.count());
        assertEquals(2, group.items());
    }

    @Test
    void aSeverityFilterStillKeepsTheItemsFindingsTogether() {
        var run = run(List.of(shape("a1", Severity.ERROR, "urn:a"), shape("a2", Severity.WARNING, "urn:a"),
                shape("b1", Severity.ERROR, "urn:b"), shape("b2", Severity.ERROR, "urn:b")));
        var errors = HealthReportPages.page(run, null, 2, Severity.ERROR);
        assertEquals(List.of("a1", "b1", "b2"), errors.issues().stream().map(Issue::id).toList());
    }
}
