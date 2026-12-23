package self.research.ontology.owlEditor.util;

import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class SafePatternReader {
    public static final long MAX_FOLDED = 1_000_000;

    public record Safe(String text, long steps, boolean ignoresCase, boolean foldLoops, long folded, int members) {
        public long foldedWhen(boolean ignoringCase) {
            return ignoringCase || ignoresCase ? folded : 0;
        }

        public boolean canStall(boolean ignoringCase) {
            return (ignoringCase || ignoresCase) && (foldLoops || folded > MAX_FOLDED);
        }
    }

    public static final class Refused extends RuntimeException {
        Refused() {
            super(null, null, false, false);
        }
    }

    private static final int MAX_DEPTH = 100;
    private static final int SET = -1;
    private static final int LOOP_START = 0x1C80;
    private static final int LOOP_END = 0x1C88;
    private static final int FOLD_START = 0x41;
    private static final int FOLD_END = 0x1E943;
    private static final Pattern REPEAT = Pattern.compile("\\{(\\d{1,4})(?:(,)(\\d{0,4}))?\\}");
    private static final Pattern FLAGS = Pattern.compile("\\(\\?((?:[ims]+(?:-[ims]+)?|-[ims]+))([:)])");
    private static final Pattern NAMED = Pattern.compile("\\(\\?<[A-Za-z][A-Za-z0-9]*>");
    private static final Pattern PROPERTY = Pattern.compile("[pP](?:\\{([A-Za-z_]+)\\}|([LMNPSZC]))");
    private static final Pattern HEX = Pattern.compile("x(?:\\{([0-9A-Fa-f]{1,6})\\}|([0-9A-Fa-f]{2}))|u([0-9A-Fa-f]{4})");
    private static final Map<String, String> ASCII = Map.of("Lower", "a-z", "Upper", "A-Z", "Alpha", "A-Za-z",
            "Digit", "0-9", "Alnum", "A-Za-z0-9");
    private static final Map<Character, Integer> CONTROLS = Map.of('n', 0x0A, 't', 0x09, 'r', 0x0D, 'f', 0x0C,
            'a', 0x07, 'e', 0x1B);

    private final String source;
    private final long maxSteps;
    private final StringBuilder out = new StringBuilder();
    private int at;
    private boolean ignoresCase;
    private boolean foldLoops;
    private long folded;
    private int members;

    private SafePatternReader(String source, long maxSteps) {
        this.source = source;
        this.maxSteps = maxSteps;
    }

    public static Safe read(String source, long maxSteps) {
        var reader = new SafePatternReader(source, maxSteps);
        long steps = reader.alternatives(0);
        if (reader.at < source.length()) throw new Refused();
        return reader.result(steps);
    }

    public static Safe literal(String source, long maxSteps) {
        var reader = new SafePatternReader(source, maxSteps);
        source.codePoints().forEach(reader::character);
        return reader.result(reader.bounded(source.length()));
    }

    private Safe result(long steps) {
        return new Safe(out.toString(), steps, ignoresCase, foldLoops, folded, members);
    }

    private long alternatives(int depth) {
        if (depth > MAX_DEPTH) throw new Refused();
        long steps = 0;
        while (at < source.length() && source.charAt(at) != ')') {
            if (source.charAt(at) == '|') {
                out.append('|');
                at++;
                steps = bounded(steps + 1);
            } else {
                steps = bounded(steps + part(depth));
            }
        }
        return steps;
    }

    private long part(int depth) {
        char c = source.charAt(at);
        if (c == '(') {
            Matcher flags = match(FLAGS);
            if (flags != null) {
                ignoresCase |= flags.group(1).split("-", 2)[0].contains("i");
                out.append("(?").append(flags.group(1)).append(flags.group(2));
                return flags.group(2).equals(")") ? 0 : group(depth);
            }
            if (match(NAMED) == null) {
                at++;
                if (source.startsWith("?:", at)) at += 2;
                else if (source.startsWith("?", at)) throw new Refused();
            }
            out.append("(?:");
            return group(depth);
        }
        if (c == '^' || c == '$') {
            at++;
            out.append(c);
            return 1;
        }
        if (c == '.') {
            at++;
            out.append(c);
        } else if (c == '[') {
            at++;
            characterClass();
        } else if (c == '\\') {
            at++;
            if (at >= source.length()) throw new Refused();
            char next = source.charAt(at);
            if (next == 'Q') return quoted();
            if ("bBAz".indexOf(next) >= 0) {
                at++;
                if (source.startsWith("{", at)) throw new Refused();
                out.append('\\').append(next);
                return 1;
            }
            int value = escaped(false);
            if (value != SET) character(value);
        } else if ("*+?{".indexOf(c) >= 0) {
            throw new Refused();
        } else {
            character(codePoint());
        }
        return repeated(1);
    }

    private long group(int depth) {
        long inner = alternatives(depth + 1);
        if (!source.startsWith(")", at)) throw new Refused();
        at++;
        out.append(')');
        return repeated(inner + 2);
    }

    private long quoted() {
        int start = at + 1;
        int end = source.indexOf("\\E", start);
        String text = source.substring(start, end < 0 ? source.length() : end);
        if (text.isEmpty()) throw new Refused();
        at = end < 0 ? source.length() : end + 2;
        text.codePoints().forEach(this::character);
        return text.length() + repeated(1);
    }

    private long repeated(long steps) {
        if (at >= source.length()) return steps;
        char c = source.charAt(at);
        long total;
        if ("*+?".indexOf(c) >= 0) {
            at++;
            out.append(c);
            total = steps + 1;
        } else if (c == '{') {
            Matcher repeat = match(REPEAT);
            if (repeat == null) throw new Refused();
            out.append(repeat.group());
            long times = Long.parseLong(repeat.group(1));
            if (repeat.group(2) != null) {
                times = repeat.group(3).isEmpty() ? times + 1 : Math.max(times, Long.parseLong(repeat.group(3)));
            }
            total = (steps + 1) * Math.max(1, times);
        } else {
            return steps;
        }
        if (source.startsWith("?", at)) {
            at++;
            out.append('?');
        }
        if (at < source.length() && "*+?{".indexOf(source.charAt(at)) >= 0) throw new Refused();
        return bounded(total);
    }

    private void characterClass() {
        out.append('[');
        if (source.startsWith("^", at)) {
            at++;
            out.append('^');
        }
        if (source.startsWith("--", at)) throw new Refused();
        boolean first = true;
        boolean afterDash = false;
        while (first || !source.startsWith("]", at)) {
            members++;
            int low = member(first);
            first = false;
            boolean dash = source.startsWith("-", at) && !source.startsWith("-]", at);
            if (afterDash && dash) throw new Refused();
            afterDash = false;
            if (low != SET) {
                int high = low;
                if (dash) {
                    at++;
                    high = member(false);
                    if (high < low) throw new Refused();
                    dash = source.startsWith("-", at) && !source.startsWith("-]", at);
                }
                range(low, high);
            }
            if (dash) {
                at++;
                range('-', '-');
                afterDash = true;
            }
        }
        at++;
        out.append(']');
    }

    private int member(boolean first) {
        if (at >= source.length() || source.startsWith("&&", at) || source.charAt(at) == '[') throw new Refused();
        char c = source.charAt(at);
        if (c == '-' && !first && !source.startsWith("-]", at)) throw new Refused();
        if (c != '\\') return codePoint();
        at++;
        return escaped(true);
    }

    private int escaped(boolean inClass) {
        if (at >= source.length()) throw new Refused();
        char c = source.charAt(at);
        if ("dDwWsS".indexOf(c) >= 0) {
            at++;
            out.append('\\').append(c);
            return SET;
        }
        if (c == 'p' || c == 'P') {
            property(inClass, c == 'P');
            return SET;
        }
        if (c == 'x' || c == 'u') {
            int value = hex();
            if (value <= 0xFFFF && Character.isHighSurrogate((char) value) && source.startsWith("\\u", at)) {
                at++;
                int low = hex();
                if (low > 0xFFFF || !Character.isLowSurrogate((char) low)) throw new Refused();
                return Character.toCodePoint((char) value, (char) low);
            }
            return whole(value);
        }
        Integer control = CONTROLS.get(c);
        if (control != null) {
            at++;
            return control;
        }
        int value = codePoint();
        if (Character.isLetterOrDigit(value)) throw new Refused();
        return value;
    }

    private void property(boolean inClass, boolean negated) {
        Matcher property = match(PROPERTY);
        if (property == null) throw new Refused();
        String name = property.group(1) != null ? property.group(1) : property.group(2);
        String ascii = ASCII.get(name);
        if (ascii == null) {
            out.append(negated ? "\\P{" : "\\p{").append(name).append('}');
        } else if (inClass) {
            if (negated) throw new Refused();
            out.append(ascii);
        } else {
            out.append(negated ? "[^" : "[").append(ascii).append(']');
        }
    }

    private int hex() {
        Matcher hex = match(HEX);
        if (hex == null) throw new Refused();
        String digits = hex.group(1) != null ? hex.group(1) : hex.group(2) != null ? hex.group(2) : hex.group(3);
        return Integer.parseInt(digits, 16);
    }

    private int codePoint() {
        int value = source.codePointAt(at);
        at += Character.charCount(value);
        return whole(value);
    }

    private static int whole(int value) {
        if (value > Character.MAX_CODE_POINT || value >= 0xD800 && value <= 0xDFFF) throw new Refused();
        return value;
    }

    private void character(int value) {
        range(whole(value), value);
    }

    private void range(int low, int high) {
        out.append("\\x{").append(Integer.toHexString(low)).append('}');
        if (high > low) out.append("-\\x{").append(Integer.toHexString(high)).append('}');
        if (low <= FOLD_START && high >= FOLD_END) return;
        foldLoops |= low <= LOOP_END && high >= LOOP_START;
        folded += Math.max(1, Math.min(high, FOLD_END) - Math.max(low, FOLD_START) + 1L);
    }

    private Matcher match(Pattern pattern) {
        Matcher matcher = pattern.matcher(source).region(at, source.length());
        if (!matcher.lookingAt()) return null;
        at = matcher.end();
        return matcher;
    }

    private long bounded(long steps) {
        if (steps > maxSteps) throw new Refused();
        return steps;
    }
}
