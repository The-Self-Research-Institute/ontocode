package self.research.ontology.owlEditor.service;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import self.research.ontology.owlEditor.service.HealthReportService.*;

final class HealthReportPages {
    static final int MAX_ITEM_EXTRA = 20;
    private static final Pattern CODE = Pattern.compile("[A-Z][A-Z0-9_]{0,39}");

    private HealthReportPages() {}

    static Page page(Run run, String cursor, int limit, Severity severity) {
        return page(run, cursor, limit, severity, null);
    }

    static Page page(Run run, String cursor, int limit, Severity severity, String code) {
        if (code != null && !CODE.matcher(code).matches()) {
            throw new ReportError(400, "INVALID_CODE", "UNAVAILABLE", "Unknown problem type.", null);
        }
        Result result = run.result;
        boolean finished = result.finishedAt() != null;
        boolean exact = result.status() == Status.COMPLETE;
        var totals = finished ? new java.util.EnumMap<Severity, Total>(Severity.class) : null;
        if (totals != null) {
            for (Severity kind : Severity.values()) {
                if (kind == Severity.ERROR && result.checks().stream().noneMatch(c -> c.code().equals("SHACL_SHAPES"))) continue;
                totals.put(kind, new Total((int) result.issues().stream().filter(item -> item.severity() == kind).count(), exact));
            }
        }
        var filtered = result.issues().stream()
                .filter(item -> severity == null || item.severity() == severity)
                .filter(item -> code == null || item.code().equals(code)).toList();
        String filter = severity + ":" + code;
        int from = offset(cursor, run.id, filter, filtered.size());
        int to = Math.min(from + limit, filtered.size());
        int stop = Math.min(to + MAX_ITEM_EXTRA, filtered.size());
        while (to > from && to < stop && HealthIssueOrder.sameItem(filtered.get(to - 1), filtered.get(to))) to++;
        String next = to < filtered.size() ? cursor(run.id, filter, to) : null;
        List<String> reasons = result.checks().stream().map(CheckResult::reason)
                .filter(java.util.Objects::nonNull).distinct().toList();
        return new Page(run.id, run.key.scope().name(), run.key.revision(), result.status(), filtered.subList(from, to), next,
                exact ? result.issues().size() : null, totals == null ? Map.of() : Map.copyOf(totals), result.checks(), result.checkedAt(),
                reasons, finished ? null : 3, null, finished ? HealthIssueOrder.groups(result.issues()) : List.of());
    }

    private static int offset(String cursor, String id, String filter, int size) {
        if (cursor == null) return 0;
        try {
            if (cursor.length() > 128) throw new IllegalArgumentException();
            String decoded = new String(Base64.getUrlDecoder().decode(cursor), StandardCharsets.UTF_8);
            String prefix = id + ":" + filter + ":";
            if (!decoded.startsWith(prefix)) throw new IllegalArgumentException();
            int offset = Integer.parseInt(decoded.substring(prefix.length()));
            if (offset < 1 || offset >= size) throw new IllegalArgumentException();
            return offset;
        } catch (IllegalArgumentException e) {
            throw new ReportError(400, "INVALID_CURSOR", "UNAVAILABLE", "This page does not match the report.", null);
        }
    }

    private static String cursor(String id, String filter, int offset) {
        return Base64.getUrlEncoder().withoutPadding()
                .encodeToString((id + ":" + filter + ":" + offset).getBytes(StandardCharsets.UTF_8));
    }

}
