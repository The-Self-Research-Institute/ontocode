package self.research.ontology.owlEditor.service;

import self.research.ontology.owlEditor.service.HealthReportService.*;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.TimeUnit;

record HealthReportEvaluation(OntologyValidationService validator, DesktopSavedHealthGraph desktopGraph,
                              HealthReportGraphs graphs, HealthShaclTrial shacl) {

    Evaluation evaluate(Key key) {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(20);
        HealthReportGraphs.ReadScope scope = null;
        if (key.file() == null && graphs != null) {
            try {
                scope = graphs.scope(key.projectId(), key.graphUser());
            } catch (HealthReportGraphs.ScopeUnavailable e) {
                var codes = new ArrayList<>(HealthReportService.CHECK_CODES);
                if (shacl != null && shacl.enabled()) codes.add("SHACL_SHAPES");
                var unavailable = codes.stream()
                        .map(code -> new CheckResult(code, "UNAVAILABLE", HealthReportGraphs.SCOPE_UNVERIFIED)).toList();
                return new Evaluation(Status.INCOMPLETE, List.of(), unavailable, false);
            }
        }
        var scan = inspect(key, deadline, scope);
        var checks = new ArrayList<>(scan.checks());
        var issues = new ArrayList<>(scan.findings().stream()
                .map(finding -> issue(finding, key.scope() != Scope.PR)).toList());
        if (shacl != null && shacl.enabled()) {
            var trial = shacl.inspect(scope, key.file() == null ? null : key.file().path());
            checks.add(trial.check());
            issues.addAll(trial.findings());
        }
        boolean complete = checks.stream().allMatch(check -> check.status().equals("COMPLETE")
                || "NO_SHAPES".equals(check.reason()));
        boolean failed = checks.stream().allMatch(check -> check.status().equals("FAILED"));
        Status status = complete ? Status.COMPLETE : failed ? Status.FAILED : Status.INCOMPLETE;
        issues.sort(Comparator.comparing(Issue::severity).thenComparing(Issue::code)
                .thenComparing(item -> item.navigationTarget().targetIri()).thenComparing(Issue::id));
        return new Evaluation(status, List.copyOf(issues), List.copyOf(checks), scan.checkedAtAvailable());
    }

    record Evaluation(Status status, List<Issue> issues, List<CheckResult> checks, boolean checkedAtAvailable) {}

    private OntologyValidationService.HealthFindings inspect(Key key, long deadline, HealthReportGraphs.ReadScope scope) {
        if (key.file() != null && key.scope() == Scope.SAVED) {
            return desktopGraph.inspect(key.file(), 2_000, 512 * 1024, 20);
        }
        if (key.file() != null) {
            return DesktopSavedHealthGraph.inspectFile(validator, key.file(), 2_000, 512 * 1024, 20);
        }
        if (scope != null) {
            return validator.inspectGraph(2_000, 512 * 1024, deadline, scope::select, key.importEvidence());
        }
        return validator.inspectSavedGraph(key.projectId(), 2_000, 512 * 1024, 20);
    }

    private static Issue issue(OntologyValidationService.Finding finding, boolean editable) {
        boolean importIssue = finding.code().equals("BROKEN_IMPORT");
        Severity severity = switch (finding.code()) {
            case "ISOLATED_CLASS", "UNUSED_PROPERTY" -> Severity.INFO;
            default -> Severity.WARNING;
        };
        var target = importIssue
                ? new Target("ONTOLOGY_IMPORTS", null, null, null, finding.entityIri())
                : new Target("ENTITY", finding.entityIri(), finding.entityType(), finding.entityLabel(), null);
        String key = String.join("\n", finding.code(), finding.entityIri(),
                finding.entityType() == null ? "" : finding.entityType());
        return new Issue(UUID.nameUUIDFromBytes(key.getBytes(StandardCharsets.UTF_8)).toString(),
                finding.code(), severity, finding.message(), target, finding.propertyIri(), editable && finding.code().equals("MISSING_LABEL"));
    }

}
