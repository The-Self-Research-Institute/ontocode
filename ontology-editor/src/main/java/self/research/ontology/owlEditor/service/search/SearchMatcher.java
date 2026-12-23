package self.research.ontology.owlEditor.service.search;

import self.research.ontology.owlEditor.util.SafePatternReader;
import self.research.ontology.owlEditor.util.DeadlineCharSequence;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import com.google.re2j.Matcher;
import com.google.re2j.Pattern;
import com.google.re2j.PatternSyntaxException;
import java.util.concurrent.atomic.AtomicLong;

public final class SearchMatcher {

    public static final int MAX_REGEX_LENGTH = 200;
    public static final int MAX_RANGES_PER_VALUE = 20;
    private static final long MAX_REGEX_STEPS = 5_000;
    private static final long REGEX_BUDGET_NANOS = 200_000_000L;
    private static final long REQUEST_BUDGET_NANOS = 2_000_000_000L;
    private static final String NOT_WORD = "[^\\p{L}\\p{N}_]";

    private final String raw;
    private final Pattern pattern;
    private final Pattern following;
    private final int lead;
    private final boolean regex;
    private final boolean caseSensitive;
    private final boolean wholeWords;
    private final String prefilter;
    private final String regexNeedle;
    private final AtomicLong requestNanosLeft = new AtomicLong(REQUEST_BUDGET_NANOS);

    private SearchMatcher(String raw, Pattern pattern, boolean regex, boolean caseSensitive, boolean wholeWords,
                          String prefilter) {
        this(raw, pattern, pattern, 0, regex, caseSensitive, wholeWords, prefilter);
    }

    private SearchMatcher(String raw, Pattern pattern, Pattern following, int lead, boolean regex,
                          boolean caseSensitive, boolean wholeWords, String prefilter) {
        this.raw = raw;
        this.pattern = pattern;
        this.following = following;
        this.lead = lead;
        this.regex = regex;
        this.caseSensitive = caseSensitive;
        this.wholeWords = wholeWords;
        this.prefilter = regex ? null : prefilter;
        this.regexNeedle = regex && pattern != null ? RegexLiteral.longestRequiredRun(raw) : null;
    }

    public static SearchMatcher plain(String query) {
        String trimmed = query == null ? "" : query.trim();
        return new SearchMatcher(trimmed, null, false, false, false, null);
    }

    public static SearchMatcher regex(String query) {
        return of(query, true, false, false, false);
    }

    public static SearchMatcher of(String query, boolean regex) {
        return regex ? regex(query) : plain(query);
    }

    public static SearchMatcher of(String query, boolean regex, boolean caseSensitive, boolean wholeWords,
                                   boolean ignoreWhitespace) {
        if (!regex && !wholeWords && !ignoreWhitespace) {
            String trimmed = query == null ? "" : query.trim();
            return new SearchMatcher(trimmed, null, false, caseSensitive, false, null);
        }
        String trimmed = query == null ? "" : query.trim();
        if (trimmed.length() > MAX_REGEX_LENGTH) {
            throw new IllegalArgumentException("Search text is longer than " + MAX_REGEX_LENGTH + " characters");
        }
        if (trimmed.isEmpty()) {
            return new SearchMatcher("", null, regex, caseSensitive, false, null);
        }
        String body;
        String prefilter;
        String before = "";
        if (regex) {
            before = SearchRegex.prefix(trimmed);
            body = safe(SearchRegex.linear(trimmed), before, caseSensitive);
            prefilter = trimmed;
        } else if (ignoreWhitespace) {
            StringBuilder quoted = new StringBuilder();
            StringBuilder xpath = new StringBuilder();
            for (int i = 0; i < trimmed.length(); i++) {
                char c = trimmed.charAt(i);
                if (Character.isWhitespace(c)) {
                    continue;
                }
                if (quoted.length() > 0) {
                    quoted.append("\\s*");
                    xpath.append("\\s*");
                }
                quoted.append(Pattern.quote(String.valueOf(c)));
                xpath.append("\\|.-^?*+{}()[]$".indexOf(c) >= 0 ? "\\" + c : String.valueOf(c));
            }
            body = quoted.toString();
            prefilter = xpath.toString();
        } else {
            body = Pattern.quote(trimmed);
            prefilter = null;
        }
        boolean exact = caseSensitive || !regex && SafePatternReader.literal(trimmed, MAX_REGEX_STEPS).canStall(true);
        int flags = exact ? 0 : Pattern.CASE_INSENSITIVE;
        try {
            Pattern.compile(body, flags);
            String tail = "(" + body + ")" + (wholeWords ? "(?:$|" + NOT_WORD + ")" : "");
            String quoted = Pattern.quote(before);
            boolean boundary = wholeWords && before.isEmpty();
            Pattern first = Pattern.compile((boundary ? "(?:^|" + NOT_WORD + ")" : quoted) + tail, flags);
            Pattern following = boundary ? Pattern.compile(NOT_WORD + tail, flags) : first;
            int lead = boundary ? 1 : before.codePointCount(0, before.length());
            return new SearchMatcher(trimmed, first, following, lead, regex, caseSensitive, wholeWords, prefilter);
        } catch (PatternSyntaxException e) {
            throw new IllegalArgumentException("Invalid or unsupported regular expression: " + e.getDescription());
        }
    }

    private static String safe(String source, String before, boolean caseSensitive) {
        try {
            var safe = SafePatternReader.read(source, MAX_REGEX_STEPS);
            if (!safe.canStall(!caseSensitive)
                    && !SafePatternReader.literal(before, MAX_REGEX_STEPS).canStall(!caseSensitive)) {
                return safe.text();
            }
        } catch (SafePatternReader.Refused e) {
            throw new IllegalArgumentException("Invalid or unsupported regular expression. Use a simpler pattern.", e);
        }
        throw new IllegalArgumentException("This regular expression is too broad to ignore case. Turn on Case sensitive or use a smaller range.");
    }

    void limitRequestBudget(long nanos) {
        requestNanosLeft.set(nanos);
    }

    public boolean isWholeWords() {
        return wholeWords;
    }

    public boolean isCaseSensitive() {
        return caseSensitive;
    }

    public String prefilterRegex() {
        return prefilter;
    }

    public String regexNeedle() {
        return regexNeedle;
    }

    public boolean isEmpty() {
        return raw.isEmpty();
    }

    public boolean isRegex() {
        return regex;
    }

    public String raw() {
        return raw;
    }

    public String lowerNeedle() {
        return raw.toLowerCase(Locale.ROOT);
    }

    public List<int[]> find(String text) {
        List<int[]> ranges = new ArrayList<>();
        if (raw.isEmpty() || text == null || text.isEmpty()) {
            return ranges;
        }
        if (pattern == null) {
            int len = raw.length();
            int from = 0;
            while (ranges.size() < MAX_RANGES_PER_VALUE && from + len <= text.length()) {
                if (text.regionMatches(!caseSensitive, from, raw, 0, len)) {
                    ranges.add(new int[] {from, from + len});
                    from += len;
                } else {
                    from++;
                }
            }
            return ranges;
        }
        long left = requestNanosLeft.get();
        if (left <= 0) {
            throw new SearchTimeoutException();
        }
        long started = System.nanoTime();
        try {
            DeadlineCharSequence timed = new DeadlineCharSequence(text,
                    started + Math.min(REGEX_BUDGET_NANOS, left), SearchTimeoutException::new);
            Matcher matcher = pattern.matcher(timed);
            Matcher next = following == pattern ? matcher : following.matcher(timed);
            int from = 0;
            while (ranges.size() < MAX_RANGES_PER_VALUE && from < text.length() && matcher.find(from)) {
                int start = matcher.start(1);
                int end = matcher.end(1);
                if (end > start && (!wholeWords || start == 0 || !word(text.codePointBefore(start)))) {
                    ranges.add(new int[] {start, end});
                }
                int resume = end > start || end >= text.length() ? end : text.offsetByCodePoints(end, 1);
                from = text.offsetByCodePoints(resume, -Math.min(lead, text.codePointCount(0, resume)));
                matcher = next;
                if (end >= text.length()) {
                    break;
                }
            }
            return ranges;
        } finally {
            requestNanosLeft.addAndGet(started - System.nanoTime());
        }
    }

    private static boolean word(int c) {
        return c == '_' || Character.isLetterOrDigit(c) || Character.getType(c) == Character.LETTER_NUMBER
                || Character.getType(c) == Character.OTHER_NUMBER;
    }

    public static final class SearchTimeoutException extends RuntimeException {
        public SearchTimeoutException() {
            super("Regular expression took too long to evaluate");
        }
    }
}
