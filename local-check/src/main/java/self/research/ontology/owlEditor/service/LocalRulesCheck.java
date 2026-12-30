package self.research.ontology.owlEditor.service;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;

final class LocalRulesCheck {

    static final String INSIDE = "inside";

    private LocalRulesCheck() {
    }

    static void run(CheckedCopy data, List<CheckedCopy> sources, Consumer<Map<String, Object>> reports) throws IOException {
        try (ReadableOntology readable = ReadableOntology.of(data.file())) {
            RuleData triples = new RuleData(ReadableOntology.triplesOf(readable, data.file()), ImportedFiles.of(readable, data));
            for (int i = 0; i < sources.size(); i++) reports.accept(report(triples, i, sources.get(i)));
        }
    }

    private static Map<String, Object> report(RuleData data, int number, CheckedCopy source) throws IOException {
        long start = System.nanoTime();
        Map<String, Object> report = LocalFileCheck.row("n", number);
        RuleText rules = source.file().toString().equals(INSIDE) ? null : RuleText.of(source);
        if (rules == null || accepted(rules, report)) check(data, rules == null ? null : rules.text(), report);
        report.put("ms", (System.nanoTime() - start) / 1_000_000);
        return report;
    }

    private static boolean accepted(RuleText rules, Map<String, Object> report) {
        var problem = HealthShapeSaveCheck.inspect(rules.text());
        var summary = HealthShapeSummary.summarize(rules.text());
        if (!rules.missing().isEmpty()) report.put("missing", rules.missing());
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

    private static void check(RuleData data, String rules, Map<String, Object> report) {
        var outcome = data.check(rules);
        var result = outcome.result();
        report.put("status", result.check().status());
        report.put("why", result.check().reason());
        report.put("unmatched", result.check().unmatchedRules());
        if (outcome.undecided() > 0) report.put("undecided", outcome.undecided());
        report.put("found", result.findings().stream().map(finding -> LocalFileCheck.row(
                "severity", finding.severity().name(), "message", finding.message(),
                "iri", finding.navigationTarget().entityIri(), "label", finding.navigationTarget().entityLabel(),
                "shape", finding.shacl().shapeIri(), "shapeLabel", finding.shacl().shapeLabel(),
                "path", finding.shacl().path(), "value", finding.shacl().value(),
                "constraint", finding.shacl().constraint(),
                "valueHasNoType", RuleData.lacksType(finding, outcome.withoutType()))).toList());
    }
}
