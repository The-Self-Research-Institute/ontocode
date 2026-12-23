package self.research.ontology.owlEditor.service;

import java.util.Optional;

record DataFillerTail(String subject, String keyword, boolean hasCount) {

    private static final String[] KEYWORDS = {"some", "only", "value", "min", "max", "exactly"};
    private static final String DELIMITERS = "()[]{},'";

    static Optional<DataFillerTail> parse(String window) {
        int end = skipSpaceBack(window, window.length());
        int keywordEnd = end;
        boolean hasCount = false;
        int digits = end;
        while (digits > 0 && isDigit(window.charAt(digits - 1))) {
            digits--;
        }
        if (digits < end) {
            if (digits == 0 || !isSpace(window.charAt(digits - 1))) {
                return Optional.empty();
            }
            hasCount = true;
            keywordEnd = skipSpaceBack(window, digits);
        }
        String keyword = keywordEndingAt(window, keywordEnd);
        if (keyword == null) {
            return Optional.empty();
        }
        int keywordStart = keywordEnd - keyword.length();
        if (keywordStart == 0 || !isSpace(window.charAt(keywordStart - 1))) {
            return Optional.empty();
        }
        int subjectEnd = skipSpaceBack(window, keywordStart);
        if (subjectEnd == 0) {
            return Optional.empty();
        }
        int subjectStart = subjectStart(window, subjectEnd);
        if (subjectStart < 0) {
            return Optional.empty();
        }
        return Optional.of(new DataFillerTail(window.substring(subjectStart, subjectEnd), keyword, hasCount));
    }

    private static int subjectStart(String text, int end) {
        char last = text.charAt(end - 1);
        if (last == '\'') {
            return quotedStart(text, end - 1);
        }
        int plain = plainStart(text, end);
        if (last == '>') {
            int iri = iriStart(text, end - 1);
            if (iri >= 0 && iri < plain) {
                return iri;
            }
        }
        return plain;
    }

    private static int plainStart(String text, int end) {
        int start = end;
        while (start > 0 && !isSpace(text.charAt(start - 1)) && DELIMITERS.indexOf(text.charAt(start - 1)) < 0) {
            start--;
        }
        return start == end ? -1 : start;
    }

    private static int iriStart(String text, int close) {
        int start = -1;
        for (int i = close - 1; i >= 0; i--) {
            char c = text.charAt(i);
            if (c == '>') {
                break;
            }
            if (c == '<' && i < close - 1) {
                start = i;
            }
        }
        return start;
    }

    private static int quotedStart(String text, int close) {
        if (isEscaped(text, close)) {
            return -1;
        }
        int previousClose = -1;
        for (int i = close - 1; i >= 0; i--) {
            if (text.charAt(i) == '\'' && !isEscaped(text, i)) {
                previousClose = i;
                break;
            }
        }
        if (previousClose >= 0) {
            return previousClose;
        }
        for (int i = 0; i < close; i++) {
            if (text.charAt(i) == '\'') {
                return i;
            }
        }
        return -1;
    }

    private static boolean isEscaped(String text, int index) {
        int slashes = 0;
        for (int i = index - 1; i >= 0 && text.charAt(i) == '\\'; i--) {
            slashes++;
        }
        return slashes % 2 == 1;
    }

    private static String keywordEndingAt(String text, int end) {
        for (String keyword : KEYWORDS) {
            if (end >= keyword.length() && text.startsWith(keyword, end - keyword.length())) {
                return keyword;
            }
        }
        return null;
    }

    private static int skipSpaceBack(String text, int from) {
        int i = from;
        while (i > 0 && isSpace(text.charAt(i - 1))) {
            i--;
        }
        return i;
    }

    private static boolean isDigit(char c) {
        return c >= '0' && c <= '9';
    }

    private static boolean isSpace(char c) {
        return c == ' ' || c == '\t' || c == '\n' || c == '\u000B' || c == '\f' || c == '\r';
    }
}
