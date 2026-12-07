package self.research.ontology.owlEditor.service;

import self.research.ontology.owlEditor.service.HealthReportService.CheckResult;
import self.research.ontology.owlEditor.service.HealthReportService.Issue;
import self.research.ontology.owlEditor.service.HealthReportService.Result;
import self.research.ontology.owlEditor.service.HealthReportService.Status;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

final class HealthRunResults {

    private HealthRunResults() {
    }

    static List<String> codes(boolean shapes) {
        var codes = new ArrayList<>(HealthGraphScan.ORDER);
        if (shapes) codes.add(HealthShaclTrial.CODE);
        return List.copyOf(codes);
    }

    static Result working(List<String> codes, Set<String> picked, Result carried) {
        var checks = codes.stream().map(code -> picked.contains(code) ? new CheckResult(code, "PENDING", null)
                : carriedCheck(carried, code)).toList();
        return new Result(Status.RUNNING, carriedIssues(carried, picked), checks, null, null, false);
    }

    static Result started(Result current, String code) {
        return replace(current, new CheckResult(code, "RUNNING", null), List.of());
    }

    static Result finished(Result current, CheckResult check, List<Issue> issues) {
        return replace(current, check, issues);
    }

    static Result complete(Result current, List<CheckResult> checks, List<Issue> issues, Set<String> picked,
                           boolean checkedAt, Instant now) {
        var merged = new ArrayList<CheckResult>();
        for (CheckResult check : checks) {
            merged.add(picked.contains(check.code()) ? check : carriedCheck(current, check.code()));
        }
        var all = new ArrayList<>(carriedIssues(current, picked));
        all.addAll(issues);
        return new Result(status(merged), HealthIssueOrder.sort(all), List.copyOf(merged),
                checkedAt ? now : null, now, false);
    }

    static Status status(List<CheckResult> checks) {
        if (checks.stream().allMatch(HealthRunResults::settled)) return Status.COMPLETE;
        var ran = checks.stream().filter(check -> !(check.status().equals("NOT_RUN") && check.reason() == null)).toList();
        if (!ran.isEmpty() && ran.stream().allMatch(check -> check.status().equals("FAILED"))) return Status.FAILED;
        return Status.INCOMPLETE;
    }

    static boolean covers(Result result, Set<String> picked) {
        return result.finishedAt() != null && !result.stale() && picked.stream().allMatch(code ->
                result.checks().stream().anyMatch(check -> check.code().equals(code) && settled(check)));
    }

    static long bytes(Result result) {
        long total = 0;
        for (Issue issue : result.issues()) {
            var target = issue.navigationTarget();
            total += 320L + 2L * (length(issue.id()) + length(issue.message()) + length(target.entityIri())
                    + length(target.entityLabel()) + length(target.importIri()));
        }
        return total;
    }

    private static boolean settled(CheckResult check) {
        return check.status().equals("COMPLETE") || "NO_SHAPES".equals(check.reason());
    }

    private static CheckResult carriedCheck(Result carried, String code) {
        if (carried != null) {
            for (CheckResult check : carried.checks()) {
                if (check.code().equals(code) && settled(check)) return check;
            }
        }
        return new CheckResult(code, "NOT_RUN", null);
    }

    private static List<Issue> carriedIssues(Result carried, Set<String> picked) {
        if (carried == null) return List.of();
        var kept = carried.checks().stream().filter(check -> !picked.contains(check.code()) && settled(check))
                .map(CheckResult::code).toList();
        return carried.issues().stream().filter(issue -> kept.contains(checkOf(issue))).toList();
    }

    private static String checkOf(Issue issue) {
        return switch (issue.code()) {
            case "BROKEN_IMPORT", HealthGraphScan.IMPORT_NOT_CHECKED -> "IMPORT_RESOLUTION";
            case "SHACL_RESULT" -> HealthShaclTrial.CODE;
            default -> issue.code();
        };
    }

    private static Result replace(Result current, CheckResult check, List<Issue> issues) {
        var checks = current.checks().stream().map(item -> item.code().equals(check.code()) ? check : item).toList();
        var all = new ArrayList<>(current.issues());
        all.addAll(issues);
        return new Result(current.status(), List.copyOf(all), checks, null, null, false);
    }

    private static int length(String value) {
        return value == null ? 0 : value.length();
    }
}
