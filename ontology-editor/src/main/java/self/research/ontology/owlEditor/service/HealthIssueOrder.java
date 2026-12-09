package self.research.ontology.owlEditor.service;

import self.research.ontology.owlEditor.service.HealthReportService.Issue;
import self.research.ontology.owlEditor.service.HealthReportService.Severity;
import self.research.ontology.owlEditor.service.HealthReportService.Target;

import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public final class HealthIssueOrder {
    static final String SHAPE_CODE = "SHACL_RESULT";

    public record Group(String code, Severity severity, int count, Integer items) {
        public Group(String code, Severity severity, int count) {
            this(code, severity, count, null);
        }
    }

    private HealthIssueOrder() {}

    private record Named(Issue issue, String name, Severity worst, String item, Severity rank) {}

    static List<Issue> sort(List<Issue> issues) {
        Map<String, Severity> worst = worstByCode(issues);
        Map<String, Severity> worstByItem = new HashMap<>();
        for (Issue issue : issues) {
            String item = itemKey(issue);
            if (item != null) worstByItem.merge(item, issue.severity(), (x, y) -> x.compareTo(y) <= 0 ? x : y);
        }
        return issues.stream().map(issue -> {
                    String item = itemKey(issue);
                    return new Named(issue, name(issue), worst.get(issue.code()), item,
                            item == null ? issue.severity() : worstByItem.get(item));
                })
                .sorted(Comparator.comparing(Named::worst)
                        .thenComparing(named -> named.issue().code())
                        .thenComparing(Named::rank)
                        .thenComparing(Named::name, HealthIssueOrder::compareNames)
                        .thenComparing(Named::item, Comparator.nullsFirst(Comparator.naturalOrder()))
                        .thenComparing(named -> named.issue().severity())
                        .thenComparing(named -> named.issue().id()))
                .map(Named::issue).toList();
    }

    static String itemKey(Issue issue) {
        if (!SHAPE_CODE.equals(issue.code())) return null;
        Target target = issue.navigationTarget();
        return target == null || target.entityIri() == null ? null : SHAPE_CODE + "|" + target.entityIri();
    }

    static boolean sameItem(Issue left, Issue right) {
        String key = itemKey(left);
        return key != null && key.equals(itemKey(right));
    }

    static List<Group> groups(List<Issue> issues) {
        Map<String, Severity> worst = worstByCode(issues);
        Map<String, Integer> counts = new HashMap<>();
        issues.forEach(issue -> counts.merge(issue.code(), 1, Integer::sum));
        return counts.entrySet().stream().map(entry -> new Group(entry.getKey(), worst.get(entry.getKey()), entry.getValue(),
                        SHAPE_CODE.equals(entry.getKey()) ? shapeItems(issues) : null))
                .sorted(Comparator.comparing(Group::severity).thenComparing(Group::code)).toList();
    }

    private static int shapeItems(List<Issue> issues) {
        java.util.Set<String> keyed = new java.util.HashSet<>();
        int unkeyed = 0;
        for (Issue issue : issues) {
            if (!SHAPE_CODE.equals(issue.code())) continue;
            String key = itemKey(issue);
            if (key == null) unkeyed++;
            else keyed.add(key);
        }
        return keyed.size() + unkeyed;
    }

    static String name(Issue issue) {
        Target target = issue.navigationTarget();
        if (target == null) return "";
        if ("ONTOLOGY_IMPORTS".equals(target.type())) return shortIri(target.importIri());
        if (target.entityLabel() != null && !target.entityLabel().isBlank()) return target.entityLabel().strip();
        return shortIri(target.entityIri());
    }

    static String shortIri(String iri) {
        if (iri == null) return "";
        String trimmed = iri.strip().replaceAll("[#/]+$", "");
        int cut = Math.max(trimmed.lastIndexOf('#'), trimmed.lastIndexOf('/'));
        return cut < 0 ? trimmed : trimmed.substring(cut + 1);
    }

    static int compareNames(String left, String right) {
        int i = 0;
        int j = 0;
        while (i < left.length() && j < right.length()) {
            char a = left.charAt(i);
            char b = right.charAt(j);
            if (isDigit(a) && isDigit(b)) {
                int endA = digitsEnd(left, i);
                int endB = digitsEnd(right, j);
                int result = compareNumbers(left.substring(i, endA), right.substring(j, endB));
                if (result != 0) return result;
                i = endA;
                j = endB;
                continue;
            }
            int result = Character.compare(Character.toLowerCase(Character.toUpperCase(a)), Character.toLowerCase(Character.toUpperCase(b)));
            if (result != 0) return result;
            i++;
            j++;
        }
        int byLength = Integer.compare(left.length() - i, right.length() - j);
        return byLength != 0 ? byLength : left.compareTo(right);
    }

    private static Map<String, Severity> worstByCode(List<Issue> issues) {
        Map<String, Severity> worst = new HashMap<>();
        for (Issue issue : issues) {
            worst.merge(issue.code(), issue.severity(), (a, b) -> a.compareTo(b) <= 0 ? a : b);
        }
        return worst;
    }

    private static int compareNumbers(String a, String b) {
        String x = a.replaceFirst("^0+(?=.)", "");
        String y = b.replaceFirst("^0+(?=.)", "");
        int byLength = Integer.compare(x.length(), y.length());
        if (byLength != 0) return byLength;
        int byDigits = x.compareTo(y);
        return byDigits != 0 ? byDigits : Integer.compare(a.length(), b.length());
    }

    private static int digitsEnd(String text, int from) {
        int end = from;
        while (end < text.length() && isDigit(text.charAt(end))) end++;
        return end;
    }

    private static boolean isDigit(char c) {
        return c >= '0' && c <= '9';
    }
}
