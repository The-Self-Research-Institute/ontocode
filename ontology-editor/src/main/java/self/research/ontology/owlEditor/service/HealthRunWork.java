package self.research.ontology.owlEditor.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import self.research.ontology.owlEditor.service.HealthReportService.CheckResult;
import self.research.ontology.owlEditor.service.HealthReportService.Key;
import self.research.ontology.owlEditor.service.HealthReportService.Result;
import self.research.ontology.owlEditor.service.HealthReportService.Run;
import self.research.ontology.owlEditor.service.HealthReportService.Scope;
import self.research.ontology.owlEditor.service.HealthReportService.Status;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.function.Predicate;

record HealthRunWork(HealthReportEvaluation evaluation, HealthProgressPublisher progress, HealthSummaryCache summaries,
                     Clock clock, Predicate<Key> current) {

    private static final Logger log = LoggerFactory.getLogger(HealthRunWork.class);

    void analyze(Run run, HeavyWorkAdmission.Hold hold) {
        long started = System.nanoTime();
        run.result = HealthRunResults.working(run.codes, run.checks, run.carried);
        try (hold) {
            if (!current.test(run.key)) {
                run.result = Result.stale(clock.instant());
                return;
            }
            String user = SparqlQueryContext.getUserId();
            boolean draft = SparqlQueryContext.wantsDraft();
            SparqlQueryContext.clear();
            try {
                var scan = evaluation.evaluate(run.key,
                        HealthScanOptions.of(run.checks, new Progress(run), () -> run.stopRequested));
                Instant now = clock.instant();
                synchronized (run) {
                    run.result = current.test(run.key) ? HealthRunResults.complete(run.result, scan.checks(),
                            scan.issues(), run.checks, scan.checkedAtAvailable(), now) : Result.stale(now);
                }
            } finally {
                SparqlQueryContext.setUserId(user);
                SparqlQueryContext.setWantsDraft(draft);
            }
        } catch (RuntimeException e) {
            log.warn("Health check failed project={} type={}", run.key.projectId(), e.getClass().getSimpleName());
            run.result = new Result(Status.FAILED, List.of(), run.codes.stream().map(code -> run.checks.contains(code)
                    ? new CheckResult(code, "FAILED", "REPORT_FAILED") : new CheckResult(code, "NOT_RUN", null)).toList(),
                    null, clock.instant(), false);
        } finally {
            log.info("Health check project={} revision={} status={} issues={} durationMs={}", run.key.projectId(),
                    run.key.revision(), run.result.status(), run.result.issues().size(),
                    Duration.ofNanos(System.nanoTime() - started).toMillis());
            if (summaries != null) summaries.finished(run);
            if (progress != null) progress.publish(run, "REPORT", run.result.status().name());
        }
    }

    static void evictOverBudget(Map<String, Run> runs) {
        long budget = Limit.HEALTH_REPORT_MEMORY_MB.mb();
        long total = 0;
        for (Run item : runs.values()) total += HealthRunResults.bytes(item.result);
        var finished = runs.values().stream().filter(item -> item.result.finishedAt() != null).toList();
        for (int i = 0; i < finished.size() - 1 && total > budget; i++) {
            total -= HealthRunResults.bytes(finished.get(i).result);
            runs.remove(finished.get(i).id);
        }
    }

    private final class Progress implements HealthScanOptions.Listener {
        private final Run run;

        private Progress(Run run) {
            this.run = run;
        }

        @Override
        public void started(String code) {
            synchronized (run) {
                run.result = HealthRunResults.started(run.result, code);
            }
            if (progress != null) progress.publish(run, code, "RUNNING");
        }

        @Override
        public void finished(CheckResult check, List<OntologyValidationService.Finding> findings) {
            var issues = findings.stream()
                    .map(item -> HealthReportEvaluation.issue(item, run.key.scope() != Scope.PR)).toList();
            synchronized (run) {
                run.result = HealthRunResults.finished(run.result, check, issues);
            }
            if (progress != null) progress.publish(run, check.code(), check.status());
        }
    }
}
