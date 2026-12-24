package self.research.ontology.owlEditor.service.search;

import java.util.regex.Pattern;

final class SearchRegex {
    private static final Pattern PREFIX = Pattern.compile("^\\(\\?<=([\\p{L}\\p{N} _:/#,;@=-]+)\\)");
    private static final Pattern SUBTRACT = Pattern.compile("\\[([A-Za-z])-([A-Za-z])&&\\[\\^(\\]?[A-Za-z]+)\\]\\]");

    private SearchRegex() {}

    static String prefix(String source) {
        var m = PREFIX.matcher(source);
        return m.find() ? m.group(1) : "";
    }

    static String linear(String source) {
        var before = PREFIX.matcher(source);
        if (before.find()) {
            if (source.indexOf('|') >= 0) {
                throw unsupported();
            }
            source = source.substring(before.end());
        }
        var subtraction = SUBTRACT.matcher(source);
        StringBuilder result = new StringBuilder();
        int classStart = -1;
        for (int i = 0; i < source.length(); i++) {
            char c = source.charAt(i);
            if (classStart < 0 && c == '[' && subtraction.region(i, source.length()).lookingAt()) {
                String excluded = subtraction.group(3);
                int start = result.length();
                result.append('[');
                for (char letter = subtraction.group(1).charAt(0); letter <= subtraction.group(2).charAt(0); letter++) {
                    if (excluded.indexOf(letter) < 0) {
                        result.append(letter);
                    }
                }
                if (result.length() == start + 1) {
                    throw unsupported();
                }
                result.append(']');
                i = subtraction.end() - 1;
                continue;
            }
            if (classStart >= 0) {
                if (c == '[' || source.startsWith("&&", i)) {
                    throw unsupported();
                }
                if (c == ']' && i > classStart) {
                    classStart = -1;
                }
            } else if (c == '[') {
                classStart = source.startsWith("^", i + 1) ? i + 2 : i + 1;
            } else if (source.startsWith("(?=", i) || source.startsWith("(?!", i) || source.startsWith("(?<=", i)
                    || source.startsWith("(?<!", i)) {
                throw unsupported();
            }
            if (c != '\\' || i + 1 == source.length()) {
                result.append(c);
                continue;
            }
            char next = source.charAt(++i);
            if (next == 'u' && i + 4 < source.length()) {
                String hex = source.substring(i + 1, i + 5);
                if (!hex.chars().allMatch(ch -> Character.digit(ch, 16) >= 0)) {
                    throw unsupported();
                }
                result.append("\\x{").append(hex).append('}');
                i += 4;
            } else if (next == 'Q') {
                int end = source.indexOf("\\E", i + 1);
                if (end < 0) {
                    end = source.length();
                }
                source.substring(i + 1, end).codePoints().forEach(ch ->
                        result.append("\\x{").append(Integer.toHexString(ch)).append('}'));
                i = end + 1;
            } else {
                result.append('\\').append(next);
            }
        }
        return result.toString();
    }

    private static IllegalArgumentException unsupported() {
        return new IllegalArgumentException("Unsupported regular expression. Use a simpler pattern.");
    }
}
