package self.research.ontology.owlEditor.service;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.function.BooleanSupplier;

record HealthScanOptions(Set<String> checks, long deadlineNanos, int maxIssues, int maxEdges,
                         Listener listener, BooleanSupplier stopped) {

    static final String TIME_LIMIT = "TIME_LIMIT";
    static final Listener QUIET = new Listener() {
    };

    interface Listener {
        default void started(String code) {
        }

        default void finished(HealthReportService.CheckResult result, List<OntologyValidationService.Finding> findings) {
        }
    }

    static HealthScanOptions all() {
        return of(Set.copyOf(HealthGraphScan.ORDER), QUIET, () -> false);
    }

    static HealthScanOptions of(Set<String> checks, Listener listener, BooleanSupplier stopped) {
        long deadline = System.nanoTime() + Limit.HEALTH_RUN_SECONDS.value() * 1_000_000_000L;
        return new HealthScanOptions(checks, deadline, Limit.HEALTH_MAX_ISSUES.value(),
                Limit.HEALTH_MAX_SUBCLASS_LINKS.value(), listener, stopped);
    }

    long remainingNanos() {
        return deadlineNanos - System.nanoTime();
    }

    boolean outOfTime() {
        return remainingNanos() <= 0;
    }

    HealthReportService.CheckResult skip(String code) {
        if (!picked(code)) return new HealthReportService.CheckResult(code, "NOT_RUN", null);
        String reason = stopped.getAsBoolean() ? "STOPPED" : outOfTime() ? TIME_LIMIT : null;
        if (reason == null) return null;
        var skipped = new HealthReportService.CheckResult(code, "NOT_RUN", reason);
        listener.finished(skipped, List.of());
        return skipped;
    }

    static Set<String> normalize(java.util.Collection<String> requested, boolean shapes) {
        var known = new LinkedHashSet<>(HealthGraphScan.ORDER);
        if (shapes) known.add(HealthShaclTrial.CODE);
        if (requested == null || requested.isEmpty()) return Set.copyOf(known);
        var picked = new LinkedHashSet<String>();
        for (String code : known) {
            if (requested.contains(code)) picked.add(code);
        }
        if (picked.isEmpty()) {
            throw new HealthReportService.ReportError(400, "NO_CHECKS", "UNAVAILABLE", "Pick at least one check.", null);
        }
        return Set.copyOf(picked);
    }

    boolean picked(String code) {
        return checks.contains(code);
    }
}
