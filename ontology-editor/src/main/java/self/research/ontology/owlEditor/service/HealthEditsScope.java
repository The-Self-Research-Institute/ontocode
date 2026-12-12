package self.research.ontology.owlEditor.service;

import self.research.ontology.owlEditor.service.HealthReportService.Key;
import self.research.ontology.owlEditor.service.HealthReportService.ReportError;

public final class HealthEditsScope {

    private HealthEditsScope() {
    }

    public record WorkingCopy(boolean unsavedEdits, String editsRevision) {
    }

    static WorkingCopy workingCopy(DesktopEditsSnapshot edits, String projectId) {
        if (edits == null || !edits.unsavedEdits(projectId)) {
            return new WorkingCopy(false, null);
        }
        try {
            return new WorkingCopy(true, edits.key(projectId, false).revision());
        } catch (ReportError notReady) {
            return new WorkingCopy(true, null);
        }
    }

    static Key key(DesktopEditsSnapshot edits, String projectId, boolean flushPending) {
        if (edits == null) {
            throw new ReportError(404, "EDITS_NOT_AVAILABLE", "UNAVAILABLE",
                    "Checking current edits is only available in the desktop app.", null);
        }
        return edits.key(projectId, flushPending);
    }
}
