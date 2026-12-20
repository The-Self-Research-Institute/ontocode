package self.research.ontology.owlEditor.service;

import self.research.ontology.owlEditor.service.HealthReportService.*;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

record HealthReportEvaluation(OntologyValidationService validator, DesktopSavedHealthGraph desktopGraph,
                              HealthReportGraphs graphs, HealthShaclTrial shacl, DesktopEditsSnapshot edits) {

    HealthReportEvaluation(OntologyValidationService validator, DesktopSavedHealthGraph desktopGraph,
                           HealthReportGraphs graphs, HealthShaclTrial shacl) {
        this(validator, desktopGraph, graphs, shacl, null);
    }

    Evaluation evaluate(Key key, HealthScanOptions options) {
        if (key.scope() != Scope.EDITS) {
            return evaluateFile(key, options);
        }
        boolean shapes = shacl != null && shacl.enabled();
        try (var copy = edits.copy(key.projectId(), key.file())) {
            var copied = new Key(key.projectId(), key.revision(), copy.file(), key.scope(), key.graphUser(), key.prId());
            return evaluateFile(copied, options);
        } catch (DesktopEditsSnapshot.Unavailable e) {
            var unavailable = HealthRunResults.codes(shapes).stream()
                    .map(code -> options.picked(code) ? new CheckResult(code, "UNAVAILABLE", e.reason())
                            : new CheckResult(code, "NOT_RUN", null)).toList();
            return new Evaluation(List.of(), unavailable, false);
        }
    }

    private Evaluation evaluateFile(Key key, HealthScanOptions options) {
        boolean shapes = shacl != null && shacl.enabled();
        HealthReportGraphs.ReadScope scope = null;
        if (key.file() == null && graphs != null) {
            try {
                int seconds = (int) Math.max(1, Math.min(Integer.MAX_VALUE, options.remainingNanos() / 1_000_000_000L));
                scope = graphs.scope(key.projectId(), key.graphUser(), seconds);
            } catch (HealthReportGraphs.ScopeUnavailable e) {
                var unavailable = HealthRunResults.codes(shapes).stream()
                        .map(code -> options.picked(code)
                                ? new CheckResult(code, "FAILED", HealthReportGraphs.SCOPE_UNVERIFIED)
                                : new CheckResult(code, "NOT_RUN", null)).toList();
                return new Evaluation(List.of(), unavailable, false);
            }
        }
        var scan = inspect(key, scope, options);
        var checks = new ArrayList<>(scan.checks());
        var issues = new ArrayList<>(scan.findings().stream().map(finding -> issue(finding, key.scope() != Scope.PR)).toList());
        if (shapes) {
            var skipped = options.skip(HealthShaclTrial.CODE);
            if (skipped != null) {
                checks.add(skipped);
            } else {
                options.listener().started(HealthShaclTrial.CODE);
                var trial = shacl.inspect(scope, key.file() == null ? null : key.file().path(), options, key.rulesOverride());
                checks.add(trial.check());
                issues.addAll(trial.findings());
                options.listener().finished(trial.check(), List.of());
            }
        }
        return new Evaluation(issues, List.copyOf(checks), scan.checkedAtAvailable());
    }

    record Evaluation(List<Issue> issues, List<CheckResult> checks, boolean checkedAtAvailable) {}

    private OntologyValidationService.HealthFindings inspect(Key key, HealthReportGraphs.ReadScope scope,
                                                             HealthScanOptions options) {
        if (key.file() != null && (key.scope() == Scope.SAVED || key.scope() == Scope.SAVED_EDIT_RULES)) {
            return desktopGraph.inspect(key.file(), options);
        }
        if (key.file() != null) {
            return DesktopSavedHealthGraph.inspectFile(validator, key.file(), options);
        }
        if (scope != null) {
            return validator.inspectGraph(options, scope::select, key.importEvidence());
        }
        return validator.inspectSavedGraph(key.projectId(), options);
    }

    static Issue issue(OntologyValidationService.Finding finding, boolean editable) {
        boolean importIssue = finding.code().equals("BROKEN_IMPORT") || finding.code().equals(HealthGraphScan.IMPORT_NOT_CHECKED);
        Severity severity = switch (finding.code()) {
            case "ISOLATED_CLASS", "UNUSED_PROPERTY", "LABEL_LANGUAGE", HealthGraphScan.IMPORT_NOT_CHECKED -> Severity.INFO;
            default -> Severity.WARNING;
        };
        var target = importIssue
                ? new Target("ONTOLOGY_IMPORTS", null, null, null, finding.entityIri())
                : new Target("ENTITY", finding.entityIri(), finding.entityType(), finding.entityLabel(), null);
        if (HealthStructure.CODE.equals(finding.code()) && !"OBJECT_PROPERTY".equals(finding.entityType())) {
            target = new Target("NONE", finding.entityIri(), null, finding.entityLabel(), null);
        }
        String key = String.join("\n", finding.code(), finding.entityIri(),
                finding.entityType() == null ? "" : finding.entityType());
        return new Issue(UUID.nameUUIDFromBytes(key.getBytes(StandardCharsets.UTF_8)).toString(),
                finding.code(), severity, finding.message(), target, finding.propertyIri(), editable && finding.code().equals("MISSING_LABEL"),
                null, null, finding.occurrences());
    }
}
