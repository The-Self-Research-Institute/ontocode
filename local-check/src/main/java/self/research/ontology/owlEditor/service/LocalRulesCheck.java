package self.research.ontology.owlEditor.service;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Consumer;

final class LocalRulesCheck {

    static final String INSIDE = "inside";

    private LocalRulesCheck() {
    }

    static void run(Path data, List<String> sources, Consumer<Map<String, Object>> reports) throws IOException {
        var trial = new HealthShaclTrial(true);
        try (ReadableOntology readable = ReadableOntology.of(data)) {
            runAll(trial, ReadableOntology.triplesOf(readable, data), sources, reports);
        }
    }

    private static void runAll(HealthShaclTrial trial, Path data, List<String> sources, Consumer<Map<String, Object>> reports) throws IOException {
        for (int i = 0; i < sources.size(); i++) {
            long start = System.nanoTime();
            Map<String, Object> report = LocalFileCheck.row("n", i);
            String rules = sources.get(i).equals(INSIDE) ? null : Files.readString(Path.of(sources.get(i)));
            if (rules == null || accepted(rules, report)) check(trial, data, rules, report);
            report.put("ms", (System.nanoTime() - start) / 1_000_000);
            reports.accept(report);
        }
    }

    private static boolean accepted(String rules, Map<String, Object> report) {
        var problem = HealthShapeSaveCheck.inspect(rules);
        var summary = HealthShapeSummary.summarize(rules);
        if (problem != null) {
            report.put("reason", problem.reason());
            report.put("refused", problem.message());
        }
        if (summary != null) {
            report.put("rules", summary.rules().size());
            report.put("warnings", summary.warnings());
        }
        return problem == null;
    }

    private static void check(HealthShaclTrial trial, Path data, String rules, Map<String, Object> report) {
        var options = HealthScanOptions.of(Set.of(HealthShaclTrial.CODE), null, () -> false);
        var result = trial.inspect(null, data, options, rules);
        report.put("status", result.check().status());
        report.put("why", result.check().reason());
        report.put("unmatched", result.check().unmatchedRules());
        report.put("found", result.findings().stream().map(finding -> LocalFileCheck.row(
                "severity", finding.severity().name(), "message", finding.message(),
                "iri", finding.navigationTarget().entityIri(), "label", finding.navigationTarget().entityLabel(),
                "shape", finding.shacl().shapeIri(), "shapeLabel", finding.shacl().shapeLabel(),
                "path", finding.shacl().path(), "value", finding.shacl().value(),
                "constraint", finding.shacl().constraint())).toList());
    }
}
