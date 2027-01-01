package self.research.ontology.owlEditor.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import self.research.ontology.common.admission.WorkKind;
import self.research.ontology.owlEditor.service.HealthReportService.Key;
import self.research.ontology.owlEditor.service.HealthReportService.ReportError;
import self.research.ontology.owlEditor.service.HealthReportService.Scope;

import java.time.Duration;

@Service
public class HealthShaclReportService {

    private static final Logger log = LoggerFactory.getLogger(HealthShaclReportService.class);

    private final HealthReportService reports;
    private final HealthReportGraphs graphs;
    private final HealthShaclTrial shacl;
    private final HeavyWorkAdmission admission;
    private final ObjectProvider<DesktopEditsSnapshot> edits;

    HealthShaclReportService(HealthReportService reports, HealthReportGraphs graphs, HealthShaclTrial shacl,
                             HeavyWorkAdmission admission, ObjectProvider<DesktopEditsSnapshot> edits) {
        this.reports = reports;
        this.graphs = graphs;
        this.shacl = shacl;
        this.admission = admission;
        this.edits = edits;
    }

    public String turtle(String projectId, String caller, Scope scope, String prId, String reportId) {
        return export(projectId, caller, scope, prId, reportId, false);
    }

    public String csv(String projectId, String caller, Scope scope, String prId, String reportId) {
        return export(projectId, caller, scope, prId, reportId, true);
    }

    private String export(String projectId, String caller, Scope scope, String prId, String reportId, boolean csv) {
        if (!shacl.enabled()) {
            throw unavailable("DISABLED");
        }
        Key key = reports.shaclKey(projectId, caller, scope, prId, reportId);
        long started = System.nanoTime();
        String user = SparqlQueryContext.getUserId();
        boolean draft = SparqlQueryContext.wantsDraft();
        try (var hold = admission.admit(caller, WorkKind.SPARQL_QUERY,
                HealthReportService.DESKTOP_GRAPH_RESERVATION_BYTES)) {
            SparqlQueryContext.clear();
            var options = HealthScanOptions.all();
            var outcome = run(key, options);
            log.info("SHACL report project={} revision={} scope={} status={} reason={} durationMs={}", projectId,
                    key.revision(), scope, outcome.check().status(), outcome.check().reason(),
                    Duration.ofNanos(System.nanoTime() - started).toMillis());
            if (outcome.report() == null) {
                throw unavailable(outcome.check().reason());
            }
            String text = write(outcome, options, csv);
            if (!reports.current(key)) {
                throw new ReportError(409, "STALE_REPORT", "STALE",
                        "The ontology changed while the report was made. Try again.", null);
            }
            return text;
        } finally {
            SparqlQueryContext.setUserId(user);
            SparqlQueryContext.setWantsDraft(draft);
        }
    }

    private static String write(HealthShaclReport.Outcome outcome, HealthScanOptions options, boolean csv) {
        try {
            return csv ? outcome.csv(options.deadlineNanos()) : outcome.turtle(options.deadlineNanos());
        } catch (HealthShaclTrial.TrialLimit e) {
            throw unavailable(HealthShaclTrial.stopped(e).reason());
        }
    }

    private HealthShaclReport.Outcome run(Key key, HealthScanOptions options) {
        if (key.scope() == Scope.EDITS) {
            try (var copy = edits.getObject().copy(key.projectId(), key.file())) {
                return shacl.report(null, copy.file().path(), options, key.rulesOverride());
            } catch (DesktopEditsSnapshot.Unavailable e) {
                throw unavailable(e.reason());
            }
        }
        if (key.file() != null) {
            return shacl.report(null, key.file().path(), options, key.rulesOverride());
        }
        try {
            return shacl.report(graphs.scope(key.projectId(), key.graphUser(), 3), null, options, null);
        } catch (HealthReportGraphs.ScopeUnavailable e) {
            throw unavailable(HealthReportGraphs.SCOPE_UNVERIFIED);
        }
    }

    private static ReportError unavailable(String reason) {
        String message = switch (reason == null ? "" : reason) {
            case "NO_SHAPES", "DISABLED" -> "There are no shape rules to report on.";
            case "SHAPES_UNSUPPORTED" -> "The shape rules use a feature the Health check does not run.";
            case "SHAPES_INVALID" -> "The shape rules are not valid.";
            case "SHAPES_LIMIT" -> "The shape rules are too large for the check.";
            case "SHACL_DATA_LIMIT" -> "The ontology is too large for the shape check.";
            case HealthShaclReport.TOO_LARGE -> "The SHACL report is too large to download.";
            case "TOO_MANY" -> "There are too many findings for one report.";
            case HealthScanOptions.TIME_LIMIT -> "The shape check took too long.";
            default -> reason != null && reason.startsWith(HealthStreamScan.BROKEN_ESCAPE)
                    ? "The saved file has a broken character escape on line " + reason.substring(reason.indexOf(':') + 1) + "."
                    : "The SHACL report could not be made. Try again.";
        };
        return new ReportError(422, "SHACL_REPORT_UNAVAILABLE", "UNAVAILABLE", message, null);
    }
}
