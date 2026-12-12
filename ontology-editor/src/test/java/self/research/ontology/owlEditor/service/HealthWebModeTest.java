package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import self.research.ontology.owlEditor.service.HealthReportService.ReportError;
import self.research.ontology.owlEditor.service.HealthReportService.Scope;

import java.time.Clock;
import java.util.ArrayDeque;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;

class HealthWebModeTest {
    private final ProjectMetadataService metadata = mock(ProjectMetadataService.class);
    private final ProjectImportService imports = mock(ProjectImportService.class);
    private final OntologyValidationService validator = mock(OntologyValidationService.class);
    private final HeavyWorkAdmission admission = mock(HeavyWorkAdmission.class);
    private final ArrayDeque<Runnable> tasks = new ArrayDeque<>();
    private final HealthReportService web =
            new HealthReportService(metadata, imports, validator, admission, tasks::add, Clock.systemUTC(), null);

    @Test
    void theWebAppNeverHasUnsavedEditsToOfferAndAsksNothing() {
        assertEquals(new HealthEditsScope.WorkingCopy(false, null), web.workingCopy("any-project"));
        verifyNoInteractions(metadata, imports, validator, admission);
        assertTrue(tasks.isEmpty());
    }

    @Test
    void everyCurrentEditsRequestIsRefusedAsNotAvailableWithoutStartingAnything() {
        for (var call : new Runnable[] {
                () -> web.startScoped("p", "u", Scope.EDITS, null, false, null),
                () -> web.latestScoped("p", "u", Scope.EDITS, null),
        }) {
            var error = assertThrows(ReportError.class, call::run);
            assertEquals(404, error.httpStatus());
            assertEquals("EDITS_NOT_AVAILABLE", error.code());
        }
        for (var call : new Runnable[] {
                () -> web.readScoped("p", "u", Scope.EDITS, null, "r", null, 50, null, null),
                () -> web.ids("p", "u", Scope.EDITS, null, "r"),
                () -> web.stop("p", "u", Scope.EDITS, null, "r"),
        }) {
            assertEquals(404, assertThrows(ReportError.class, call::run).httpStatus());
        }
        verifyNoInteractions(validator, admission, imports);
        assertTrue(tasks.isEmpty());
    }

    @Test
    void theSavedFileWithCurrentRulesCheckIsRefusedAsNotAvailableOnTheWebToo() {
        for (var call : new Runnable[] {
                () -> web.startScoped("p", "u", Scope.SAVED_EDIT_RULES, null, false, null),
                () -> web.latestScoped("p", "u", Scope.SAVED_EDIT_RULES, null),
                () -> web.readScoped("p", "u", Scope.SAVED_EDIT_RULES, null, "r", null, 50, null, null),
                () -> web.ids("p", "u", Scope.SAVED_EDIT_RULES, null, "r"),
        }) {
            assertEquals(404, assertThrows(ReportError.class, call::run).httpStatus());
        }
        verifyNoInteractions(validator, admission, imports);
        assertTrue(tasks.isEmpty());
    }

    @Test
    void theDesktopConstructorStillBuildsWithoutAnyDesktopPieces() {
        var service = new HealthReportService(metadata, imports, validator, admission, Optional.empty());

        assertEquals(new HealthEditsScope.WorkingCopy(false, null), service.workingCopy("p"));
    }
}
