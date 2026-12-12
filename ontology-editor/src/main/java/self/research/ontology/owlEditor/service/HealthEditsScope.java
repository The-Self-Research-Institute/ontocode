package self.research.ontology.owlEditor.service;

import self.research.ontology.owlEditor.service.HealthReportService.Key;
import self.research.ontology.owlEditor.service.HealthReportService.ReportError;
import self.research.ontology.owlEditor.service.HealthReportService.Scope;

import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.function.Function;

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

    static boolean handles(Scope scope) {
        return scope == Scope.EDITS || scope == Scope.SAVED_EDIT_RULES;
    }

    static Key scoped(DesktopEditsSnapshot edits, Scope scope, String projectId, Function<String, Key> saved,
                      boolean flushPending) {
        Key draft = key(edits, projectId, flushPending);
        if (scope == Scope.EDITS) {
            return draft;
        }
        Key base = saved.apply(projectId);
        var rules = edits.rules(projectId);
        if (!rules.known()) {
            throw new ReportError(409, "EDIT_RULES_UNKNOWN", "NOT_READY",
                    "Your shape rules could not be read from your open edits.", null);
        }
        String text = DesktopSavedShapes.normalise(rules.text());
        String stamp = UUID.nameUUIDFromBytes(text.getBytes(StandardCharsets.UTF_8)).toString();
        return new Key(projectId, base.revision() + "|rules:" + stamp, base.file(), Scope.SAVED_EDIT_RULES, null, null, null, text);
    }

    static Key key(DesktopEditsSnapshot edits, String projectId, boolean flushPending) {
        if (edits == null) {
            throw new ReportError(404, "EDITS_NOT_AVAILABLE", "UNAVAILABLE",
                    "Checking current edits is only available in the desktop app.", null);
        }
        return edits.key(projectId, flushPending);
    }
}
