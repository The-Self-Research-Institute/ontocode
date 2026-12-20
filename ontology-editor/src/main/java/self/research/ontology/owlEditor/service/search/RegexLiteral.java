package self.research.ontology.owlEditor.service.search;

final class RegexLiteral {

    private static final String META = "\\^$.|?*+()[]{}";

    private RegexLiteral() {
    }

    static String longestRequiredRun(String regex) {
        if (regex == null || regex.isEmpty() || regex.contains("\\Q") || hasInlineFlagGroup(regex)) {
            return null;
        }
        StringBuilder run = new StringBuilder();
        String best = "";
        int i = 0;
        int n = regex.length();
        while (i < n) {
            char c = regex.charAt(i);
            if (c == '|') {
                return null;
            }
            if (c == '\\') {
                if (i + 1 >= n) {
                    return null;
                }
                char next = regex.charAt(i + 1);
                if (!isSimpleEscape(next)) {
                    return null;
                }
                i += 2;
                if (Character.isLetterOrDigit(next)) {
                    best = flush(run, best);
                } else if (next < 128) {
                    run.append(next);
                } else {
                    best = flush(run, best);
                }
            } else if (c == '(') {
                best = flush(run, best);
                i = skipGroup(regex, i);
            } else if (c == '[') {
                best = flush(run, best);
                i = skipClass(regex, i);
            } else if (c == '?' || c == '*' || c == '+' || c == '{') {
                if (run.length() > 0) {
                    run.setLength(run.length() - 1);
                }
                best = flush(run, best);
                i = c == '{' ? skipBraces(regex, i) : i + 1;
                while (i < n && (regex.charAt(i) == '?' || regex.charAt(i) == '+')) {
                    i++;
                }
            } else if (META.indexOf(c) >= 0 || c < 32 || c > 126) {
                best = flush(run, best);
                i++;
            } else {
                run.append(c);
                i++;
            }
            if (i < 0) {
                return null;
            }
        }
        best = flush(run, best);
        return best.isEmpty() ? null : best.toLowerCase(java.util.Locale.ROOT);
    }

    private static boolean isSimpleEscape(char next) {
        return next < 128 && (!Character.isLetterOrDigit(next) || "dDwWsSbBAzZGhHvVRXtnrfae".indexOf(next) >= 0);
    }

    private static boolean hasInlineFlagGroup(String regex) {
        for (int i = 0; i + 2 < regex.length(); i++) {
            if (regex.charAt(i) == '(' && regex.charAt(i + 1) == '?') {
                char flag = regex.charAt(i + 2);
                if (Character.isLetter(flag) || flag == '-') {
                    return true;
                }
            }
        }
        return false;
    }

    private static String flush(StringBuilder run, String best) {
        String current = run.toString();
        run.setLength(0);
        return current.length() > best.length() ? current : best;
    }

    private static int skipGroup(String regex, int open) {
        int depth = 0;
        for (int i = open; i < regex.length(); i++) {
            char c = regex.charAt(i);
            if (c == '\\') {
                i++;
            } else if (c == '[') {
                i = skipClass(regex, i) - 1;
            } else if (c == '(') {
                depth++;
            } else if (c == ')' && --depth == 0) {
                return i + 1;
            }
        }
        return regex.length();
    }

    private static int skipClass(String regex, int open) {
        int depth = 0;
        for (int i = open; i < regex.length(); i++) {
            char c = regex.charAt(i);
            if (c == '\\') {
                i++;
            } else if (c == '[') {
                depth++;
                if (regex.startsWith("^", i + 1)) {
                    i++;
                }
                if (regex.startsWith("]", i + 1)) {
                    i++;
                }
            } else if (c == ']' && --depth == 0) {
                return i + 1;
            }
        }
        return regex.length();
    }

    private static int skipBraces(String regex, int open) {
        int close = regex.indexOf('}', open);
        return close < 0 ? regex.length() : close + 1;
    }
}
