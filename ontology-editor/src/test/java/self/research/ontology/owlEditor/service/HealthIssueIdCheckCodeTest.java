package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import self.research.ontology.owlEditor.service.HealthReportService.Issue;
import self.research.ontology.owlEditor.service.HealthReportService.Severity;

import static org.junit.jupiter.api.Assertions.assertEquals;

class HealthIssueIdCheckCodeTest {
    private static Issue issue(String code) {
        return new Issue("id-" + code, code, Severity.WARNING, "message", null, null, false);
    }

    @Test
    void aShapeRuleFindingBelongsToTheShapeRulesCheck() {
        assertEquals(HealthShaclTrial.CODE, HealthRunResults.checkOf(issue("SHACL_RESULT")));
        assertEquals("SHACL_SHAPES", HealthRunResults.checkOf(issue("SHACL_RESULT")));
    }

    @Test
    void importFindingsBelongToTheImportCheck() {
        assertEquals("IMPORT_RESOLUTION", HealthRunResults.checkOf(issue("BROKEN_IMPORT")));
        assertEquals("IMPORT_RESOLUTION", HealthRunResults.checkOf(issue(HealthGraphScan.IMPORT_NOT_CHECKED)));
    }

    @Test
    void everyOtherFindingKeepsItsOwnCode() {
        for (String code : new String[] {"MISSING_LABEL", "ISOLATED_CLASS", "UNUSED_PROPERTY", "SUBCLASS_CYCLE",
                "DEPRECATED_IN_USE", "LABEL_LANGUAGE"}) {
            assertEquals(code, HealthRunResults.checkOf(issue(code)));
        }
    }
}
