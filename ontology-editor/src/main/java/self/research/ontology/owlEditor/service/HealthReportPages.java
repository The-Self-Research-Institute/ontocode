package self.research.ontology.owlEditor.service;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import self.research.ontology.owlEditor.service.HealthReportService.*;

final class HealthReportPages {
    private HealthReportPages() {}

    static Page page(Run run, String cursor, int limit, Severity severity) {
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
        var filtered = severity == null ? result.issues()
                : result.issues().stream().filter(item -> item.severity() == severity).toList();
        int from = offset(cursor, run.id, severity, filtered.size());
        int to = Math.min(from + limit, filtered.size());
        String next = to < filtered.size() ? cursor(run.id, severity, to) : null;
        List<String> reasons = result.checks().stream().map(CheckResult::reason)
                .filter(java.util.Objects::nonNull).distinct().toList();
        return new Page(run.id, run.key.scope().name(), run.key.revision(), result.status(), filtered.subList(from, to), next,
                exact ? result.issues().size() : null, totals == null ? Map.of() : Map.copyOf(totals), result.checks(), result.checkedAt(),
                reasons, finished ? null : 3, null);
    }

    private static int offset(String cursor, String id, Severity severity, int size) {
        if (cursor == null) return 0;
        try {
            if (cursor.length() > 128) throw new IllegalArgumentException();
            String decoded = new String(Base64.getUrlDecoder().decode(cursor), StandardCharsets.UTF_8);
            String prefix = id + ":" + severity + ":";
            if (!decoded.startsWith(prefix)) throw new IllegalArgumentException();
            int offset = Integer.parseInt(decoded.substring(prefix.length()));
            if (offset < 1 || offset >= size) throw new IllegalArgumentException();
            return offset;
        } catch (IllegalArgumentException e) {
            throw new ReportError(400, "INVALID_CURSOR", "UNAVAILABLE", "This page does not match the report.", null);
        }
    }

    private static String cursor(String id, Severity severity, int offset) {
        return Base64.getUrlEncoder().withoutPadding()
                .encodeToString((id + ":" + severity + ":" + offset).getBytes(StandardCharsets.UTF_8));
    }

}
