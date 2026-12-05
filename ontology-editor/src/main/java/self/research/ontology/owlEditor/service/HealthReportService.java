package self.research.ontology.owlEditor.service;

import com.fasterxml.jackson.annotation.JsonFormat;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import reactor.core.scheduler.Schedulers;
import self.research.ontology.common.admission.WorkKind;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.RejectedExecutionException;
import java.util.function.Consumer;

@Service
public class HealthReportService {

    private static final Logger log = LoggerFactory.getLogger(HealthReportService.class);
    private static final Duration RETENTION = Duration.ofMinutes(30);
    private static final int MAX_REPORTS = 24;
    private static final int MAX_ACTIVE = 4;
    private static final long SAVED_GRAPH_RESERVATION_BYTES = 8L * 1024 * 1024;
    private static final long DESKTOP_GRAPH_RESERVATION_BYTES = 64L * 1024 * 1024;
    private static final int DEFAULT_PAGE_SIZE = 50;
    private static final int MAX_PAGE_SIZE = 100;
    private static final int RETRY_SECONDS = 3;
    static final List<String> CHECK_CODES = List.of(
            "ISOLATED_CLASS", "UNUSED_PROPERTY", "MISSING_LABEL", "SUBCLASS_CYCLE", "IMPORT_RESOLUTION");

    private final ProjectMetadataService metadata;
    private final ProjectImportService imports;
    private final OntologyValidationService validator;
    private final HeavyWorkAdmission admission;
    private final DesktopSavedHealthGraph desktopGraph;
    private final Consumer<Runnable> execute;
    private final Clock clock;
    @Autowired
    private HealthReportGraphs graphs;
    @Autowired
    private HealthShaclTrial shacl;
    private final Map<String, Run> runs = new LinkedHashMap<>();

    @Autowired
    public HealthReportService(ProjectMetadataService metadata, ProjectImportService imports,
                               OntologyValidationService validator,
                               HeavyWorkAdmission admission, Optional<DesktopSavedHealthGraph> desktopGraph) {
        this(metadata, imports, validator, admission,
                task -> Schedulers.boundedElastic().schedule(task), Clock.systemUTC(), desktopGraph.orElse(null));
    }

    HealthReportService(ProjectMetadataService metadata, ProjectImportService imports,
                        OntologyValidationService validator,
                        HeavyWorkAdmission admission, Consumer<Runnable> execute, Clock clock,
                        DesktopSavedHealthGraph desktopGraph) {
        this.metadata = metadata;
        this.imports = imports;
        this.validator = validator;
        this.admission = admission;
        this.desktopGraph = desktopGraph;
        this.execute = execute;
        this.clock = clock;
    }

    public Page start(String projectId, String caller, boolean retryFailed) {
        return start(savedKey(projectId), caller, retryFailed);
    }

    private Page start(Key key, String caller, boolean retryFailed) {
        HeavyWorkAdmission.Hold hold;
        Run run;
        synchronized (runs) {
            expire();
            Run existing = find(key);
            if (reusable(existing, retryFailed)) {
                return HealthReportPages.page(existing, null, DEFAULT_PAGE_SIZE, null);
            }
            requireSlot();
            long estimate = key.file() == null && (shacl == null || !shacl.enabled())
                    ? SAVED_GRAPH_RESERVATION_BYTES : DESKTOP_GRAPH_RESERVATION_BYTES;
            hold = admission.admit(caller, WorkKind.SPARQL_QUERY, estimate);
            runs.values().removeIf(item -> item.key.equals(key) && item.result.finishedAt() != null);
            if (runs.size() >= MAX_REPORTS) {
                String evict = runs.values().stream().filter(item -> item.result.finishedAt() != null)
                        .findFirst().orElseThrow().id;
                runs.remove(evict);
            }
            run = new Run(key);
            runs.put(run.id, run);
        }

        try {
            execute.accept(() -> analyze(run, hold));
        } catch (RuntimeException e) {
            synchronized (runs) {
                runs.remove(run.id);
            }
            hold.close();
            if (!(e instanceof RejectedExecutionException)) throw e;
            throw new ReportError(429, "HEALTH_REPORT_BUSY", "BUSY",
                    "The health check is busy. Try again shortly.", RETRY_SECONDS);
        }
        return HealthReportPages.page(run, null, DEFAULT_PAGE_SIZE, null);
    }

    public Page latest(String projectId) {
        Key key;
        try {
            key = savedKey(projectId);
        } catch (ReportError e) {
            if (e.httpStatus() == 409) throw notFound();
            throw e;
        }
        return retained(key);
    }

    public Page read(String projectId, String reportId, String cursor, int limit, Severity severity) {
        Run run = requireScoped(projectId, null, Scope.SAVED, null, reportId);
        if (limit < 1 || limit > MAX_PAGE_SIZE) {
            throw new ReportError(400, "INVALID_PAGE_SIZE", "UNAVAILABLE", "Page size must be 1 to 100.", null);
        }
        return HealthReportPages.page(run, cursor, limit, severity);
    }

    public Page startScoped(String projectId, String caller, Scope scope, String prId, boolean retryFailed) {
        Key key = scopedKey(projectId, caller, scope, prId);
        if (scope == Scope.PR) start(graphs.baseline(key), caller, retryFailed);
        return comparison(start(key, caller, retryFailed), key);
    }

    public Page latestScoped(String projectId, String caller, Scope scope, String prId) {
        if (scope == Scope.SAVED) return latest(projectId);
        Key key = scopedKey(projectId, caller, scope, prId);
        return comparison(retained(key), key);
    }

    public Page readScoped(String projectId, String caller, Scope scope, String prId, String reportId,
                           String cursor, int limit, Severity severity) {
        if (scope == Scope.SAVED) return read(projectId, reportId, cursor, limit, severity);
        Run run = requireScoped(projectId, caller, scope, prId, reportId);
        if (limit < 1 || limit > MAX_PAGE_SIZE) {
            throw new ReportError(400, "INVALID_PAGE_SIZE", "UNAVAILABLE", "Page size must be 1 to 100.", null);
        }
        return comparison(HealthReportPages.page(run, cursor, limit, severity), run.key);
    }

    public IssueIds ids(String projectId, String caller, Scope scope, String prId, String reportId) {
        Run run = requireScoped(projectId, caller, scope, prId, reportId);
        Result result = run.result;
        return new IssueIds(reportId, scope, run.key.revision(),
                result.issues().stream().limit(5_000).map(issue -> new IssueId(issue.id(), issue.severity())).toList(),
                result.status() == Status.COMPLETE && result.issues().size() <= 5_000);
    }

    public List<String> retainedSavedProjects(java.util.Set<String> requested) {
        synchronized (runs) {
            expire();
            return runs.values().stream()
                    .filter(run -> run.key.scope() == Scope.SAVED && !run.result.stale())
                    .map(run -> run.key.projectId()).filter(requested::contains).distinct().toList();
        }
    }

    private Page retained(Key key) {
        synchronized (runs) {
            expire();
            Run run = find(key);
            if (run == null) throw notFound();
            return HealthReportPages.page(run, null, DEFAULT_PAGE_SIZE, null);
        }
    }

    private Run requireScoped(String projectId, String caller, Scope scope, String prId, String reportId) {
        Run run;
        synchronized (runs) {
            expire();
            run = runs.get(reportId);
            if (run == null || !run.key.projectId().equals(projectId) || run.key.scope() != scope
                    || (scope == Scope.DRAFT && !java.util.Objects.equals(caller, run.key.graphUser()))
                    || (scope == Scope.PR && !java.util.Objects.equals(prId, run.key.prId()))) throw notFound();
        }
        return requireCurrent(projectId, reportId);
    }

    private Key scopedKey(String projectId, String caller, Scope scope, String prId) {
        return scope == Scope.SAVED ? savedKey(projectId) : graphs.key(projectId, caller, scope, prId);
    }
    private Page comparison(Page page, Key key) {
        if (key.scope() != Scope.PR || key.file() != null) return page;
        Key baseline = graphs.baseline(key);
        synchronized (runs) {
            Run retained = find(baseline);
            if (retained == null) return page;
            return retained.result.finishedAt() == null ? page.waitingForBaseline() : page.withBaseline(retained.id);
        }
    }

    public LabelFix labelFix(String projectId, String reportId, String issueId, String userId, boolean draft) {
        Run run = requireScoped(projectId, userId, draft ? Scope.DRAFT : Scope.SAVED, null, reportId);
        return run.result.issues().stream()
                .filter(issue -> issue.fixAvailable() && issue.id().equals(issueId))
                .findFirst().map(issue -> new LabelFix(issue.navigationTarget().entityIri(), run.key.revision()))
                .orElseThrow(HealthReportService::notFound);
    }

    public void markFixed(String reportId) {
        synchronized (runs) {
            Run run = runs.get(reportId);
            if (run != null) run.result = Result.stale(clock.instant());
        }
    }

    public String revisionAfterFix(String projectId, String userId, boolean draft, String priorRevision) {
        try {
            return scopedKey(projectId, userId, draft ? Scope.DRAFT : Scope.SAVED, null).revision();
        } catch (ReportError e) {
            return priorRevision;
        }
    }

    public record LabelFix(String entityIri, String revision) {}

    private Run requireCurrent(String projectId, String reportId) {
        Run run;
        synchronized (runs) {
            expire();
            run = runs.get(reportId);
            if (run == null || !run.key.projectId().equals(projectId)) throw notFound();
        }
        if (!stillCurrent(run.key) || run.result.stale()) {
            throw new ReportError(409, "STALE_REPORT", "STALE",
                    "The saved ontology changed. Check it again.", null);
        }
        return run;
    }

    private Key savedKey(String projectId) {
        var saved = metadata.readHealthSavedState(projectId).orElse(null);
        if (imports.isImportActiveOrQueued(projectId) || saved == null
                || !("COMPLETED".equals(saved.status()) || "UPDATED".equals(saved.status()))) {
            throw new ReportError(409, "IMPORT_NOT_READY", "NOT_READY",
                    "The saved import is not ready to check.", RETRY_SECONDS);
        }
        if (desktopGraph != null) {
            var file = desktopGraph.file(projectId).orElseThrow(HealthReportService::savedGraphNotReady);
            return new Key(projectId, file.revision(), file, Scope.SAVED, null, null);
        }
        if (imports.isFusekiSyncPending(projectId)) throw savedGraphNotReady();
        return new Key(projectId, Long.toString(saved.revision()), null, Scope.SAVED, null, null, saved.imports());
    }

    private static ReportError savedGraphNotReady() {
        return new ReportError(409, "SAVED_GRAPH_NOT_READY", "NOT_READY",
                "The saved graph is not ready to check.", null);
    }

    private boolean stillCurrent(Key key) {
        try {
            return key.equals(key.scope() == Scope.PR && key.file() != null ? graphs.baseline(key)
                    : scopedKey(key.projectId(), key.graphUser(), key.scope(), key.prId()));
        } catch (ReportError e) {
            if (e.httpStatus() == 409) return false;
            throw e;
        }
    }

    private void analyze(Run run, HeavyWorkAdmission.Hold hold) {
        long started = System.nanoTime();
        run.result = Result.working(Status.RUNNING);
        try (hold) {
            if (!stillCurrent(run.key)) {
                run.result = Result.stale(clock.instant());
                return;
            }
            String user = SparqlQueryContext.getUserId();
            boolean draft = SparqlQueryContext.wantsDraft();
            SparqlQueryContext.clear();
            try {
                var scan = new HealthReportEvaluation(validator, desktopGraph, graphs, shacl).evaluate(run.key);
                Instant now = clock.instant();
                if (!stillCurrent(run.key)) {
                    run.result = Result.stale(now);
                } else {
                    run.result = new Result(scan.status(), scan.issues(), scan.checks(),
                            scan.checkedAtAvailable() ? now : null, now, false);
                }
            } finally {
                SparqlQueryContext.setUserId(user);
                SparqlQueryContext.setWantsDraft(draft);
            }
        } catch (RuntimeException e) {
            log.warn("Health check failed project={} type={}", run.key.projectId(), e.getClass().getSimpleName());
            run.result = new Result(Status.FAILED, List.of(),
                    CHECK_CODES.stream().map(code -> new CheckResult(code, "UNAVAILABLE", "REPORT_FAILED")).toList(),
                    null, clock.instant(), false);
        } finally {
            log.info("Health check project={} revision={} status={} issues={} durationMs={}", run.key.projectId(),
                    run.key.revision(), run.result.status(), run.result.issues().size(),
                    Duration.ofNanos(System.nanoTime() - started).toMillis());
        }
    }

    @Scheduled(fixedDelay = 30_000)
    void cleanExpired() {
        synchronized (runs) {
            expire();
        }
    }

    private void expire() {
        Instant now = clock.instant();
        runs.values().removeIf(run -> run.result.finishedAt() != null
                && !run.result.finishedAt().plus(RETENTION).isAfter(now));
    }

    private Run find(Key key) {
        return runs.values().stream().filter(run -> run.key.equals(key) && !run.result.stale())
                .findFirst().orElse(null);
    }

    private void requireSlot() {
        if (runs.values().stream().filter(run -> run.result.finishedAt() == null).count() >= MAX_ACTIVE) {
            throw new ReportError(429, "HEALTH_REPORT_BUSY", "BUSY",
                    "The health check is busy. Try again shortly.", RETRY_SECONDS);
        }
    }

    private static boolean reusable(Run run, boolean retryFailed) {
        if (run == null) return false;
        if (!retryFailed) return true;
        return run.result.status() != Status.FAILED && run.result.checks().stream().noneMatch(check ->
                check.status().equals("TIMED_OUT") || "DEADLINE".equals(check.reason())
                        || HealthReportGraphs.SCOPE_UNVERIFIED.equals(check.reason()));
    }

    private static ReportError notFound() {
        return new ReportError(404, "REPORT_NOT_FOUND", "UNAVAILABLE",
                "No health report is available for this saved version.", null);
    }

    public enum Scope { SAVED, DRAFT, PR }

    public record IssueIds(String reportId, Scope scope, String revision, List<IssueId> ids, boolean complete) {}
    public record IssueId(String id, Severity severity) {}

    public enum Status { PENDING, RUNNING, COMPLETE, INCOMPLETE, FAILED }

    public enum Severity { ERROR, WARNING, INFO }

    public record CheckResult(String code, String status, String reason) {
    }

    public record Target(String type, String entityIri, String entityType, String entityLabel, String importIri) {
        String targetIri() {
            return importIri == null ? java.util.Objects.toString(entityIri, "") : importIri;
        }
    }

    public record Issue(String id, String code, Severity severity, String message, Target navigationTarget,
                        String propertyIri, boolean fixAvailable, ShaclDetails shacl, String fixUnavailableReason) {
        public Issue(String id, String code, Severity severity, String message, Target navigationTarget,
                     String propertyIri, boolean fixAvailable) {
            this(id, code, severity, message, navigationTarget, propertyIri, fixAvailable, null, null);
        }
    }

    public record ShaclDetails(String shapeIri, String shapeLabel, String path, String value, String constraint) {}

    public record Total(int count, boolean exact) {
    }

    public record Page(String reportId, String scope, String revision, Status status, List<Issue> issues,
                       String nextCursor, Integer totalIssues, Map<Severity, Total> totalsBySeverity,
                       List<CheckResult> checks, @JsonFormat(shape = JsonFormat.Shape.STRING) Instant checkedAt,
                       List<String> incompleteReasons,
                       Integer retryAfterSeconds, String comparisonBaselineReportId) {
        public Page(String reportId, String scope, String revision, Status status, List<Issue> issues,
                    String nextCursor, Integer totalIssues, Map<Severity, Total> totalsBySeverity,
                    List<CheckResult> checks, Instant checkedAt, List<String> incompleteReasons, Integer retryAfterSeconds) {
            this(reportId, scope, revision, status, issues, nextCursor, totalIssues, totalsBySeverity, checks,
                    checkedAt, incompleteReasons, retryAfterSeconds, null);
        }

        Page waitingForBaseline() {
            return new Page(reportId, scope, revision, Status.RUNNING, List.of(), null, null, Map.of(),
                    checks, null, List.of(), RETRY_SECONDS, null);
        }

        Page withBaseline(String baselineId) {
            return new Page(reportId, scope, revision, status, issues, nextCursor, totalIssues, totalsBySeverity,
                    checks, checkedAt, incompleteReasons, retryAfterSeconds, baselineId);
        }
    }

    public static final class ReportError extends RuntimeException {
        private final int httpStatus;
        private final String code;
        private final String status;
        private final Integer retryAfterSeconds;

        ReportError(int httpStatus, String code, String status, String message, Integer retryAfterSeconds) {
            super(message);
            this.httpStatus = httpStatus;
            this.code = code;
            this.status = status;
            this.retryAfterSeconds = retryAfterSeconds;
        }

        public int httpStatus() { return httpStatus; }
        public String code() { return code; }
        public String status() { return status; }
        public Integer retryAfterSeconds() { return retryAfterSeconds; }
    }

    record Key(String projectId, String revision, DesktopSavedHealthGraph.SavedFile file,
                       Scope scope, String graphUser, String prId, HealthImportEvidence importEvidence) {
        Key(String projectId, String revision, DesktopSavedHealthGraph.SavedFile file,
            Scope scope, String graphUser, String prId) {
            this(projectId, revision, file, scope, graphUser, prId, null);
        }
    }

    static final class Run {
        final String id = UUID.randomUUID().toString();
        final Key key;
        volatile Result result = Result.working(Status.PENDING);

        private Run(Key key) {
            this.key = key;
        }
    }

    record Result(Status status, List<Issue> issues, List<CheckResult> checks, Instant checkedAt,
                          Instant finishedAt, boolean stale) {
        private static Result working(Status status) {
            return new Result(status, List.of(), CHECK_CODES.stream().map(code -> new CheckResult(code, "PENDING", null))
                    .toList(), null, null, false);
        }

        private static Result stale(Instant at) {
            return new Result(Status.FAILED, List.of(), List.of(), null, at, true);
        }
    }
}

