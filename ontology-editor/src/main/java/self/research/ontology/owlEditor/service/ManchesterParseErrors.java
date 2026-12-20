package self.research.ontology.owlEditor.service;

import org.semanticweb.owlapi.manchestersyntax.renderer.ParserException;
import self.research.ontology.common.owl.ManchesterHints;
import self.research.ontology.common.owl.ManchesterNames;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class ManchesterParseErrors {

    private static final Pattern NAME = Pattern.compile(
            "'.*'|<[^>]+>|[\\p{L}_][\\p{L}\\p{N}_.\\-]*(:[\\p{L}\\p{N}_.\\-]*)?");
    private static final Pattern DECIMAL = Pattern.compile("[-+]?\\d*[.,]\\d+([eE][-+]?\\d+)?|[-+]?\\d+[eE][-+]?\\d+");
    private static final Pattern NEGATIVE = Pattern.compile("-\\d+");
    private static final Pattern DATA_FILLER = Pattern.compile(
            "('(?:[^'\\\\]|\\\\.)*'|<[^>]+>|[^\\s()\\[\\]{},']+)\\s+(some|only|value|min|max|exactly)(\\s+\\d+)?\\s*$");
    private static final Set<String> KEYWORDS = Set.of("and", "or", "not", "some", "only", "value", "min", "max",
            "exactly", "self", "that", "inverse");
    private static final Set<String> COUNTS = Set.of("min", "max", "exactly");
    private static final String STRUCTURE = "(){}[],'";
    private static final int LONGEST_PHRASE = 12;
    private static final int REPAIR_DEPTH = 3;
    private static final int FILLER_WINDOW = 512;

    private record Phrase(String text, int end) {
    }

    private record Diagnosis(String message, List<String> fixes, boolean firstWins) {
        static Diagnosis plain(String message) {
            return new Diagnosis(message, List.of(), false);
        }
    }

    private ManchesterParseErrors() {
    }

    static IllegalArgumentException explain(RuntimeException e, ManchesterNames names, String text, boolean draft,
                                            Function<String, RuntimeException> attempt) {
        if (!(e instanceof ParserException parse)) {
            if (String.valueOf(e.getMessage()).contains("negative")) {
                return new IllegalArgumentException("A count can't be negative.", e);
            }
            return e instanceof IllegalArgumentException illegal ? illegal : new IllegalArgumentException(e.getMessage(), e);
        }
        Diagnosis diagnosis = diagnose(parse, names, text, draft);
        String suggestion = suggest(diagnosis, names, draft, attempt, REPAIR_DEPTH);
        return new ManchesterSyntaxError(diagnosis.message(), suggestion, e);
    }

    private static String suggest(Diagnosis diagnosis, ManchesterNames names, boolean draft,
                                  Function<String, RuntimeException> attempt, int depth) {
        List<String> found = new ArrayList<>();
        for (String fix : diagnosis.fixes()) {
            RuntimeException failure = attempt.apply(fix);
            String fixed = failure == null ? fix
                    : depth > 0 && failure instanceof ParserException next
                            ? suggest(diagnose(next, names, fix, draft), names, draft, attempt, depth - 1) : null;
            if (fixed != null && !found.contains(fixed)) {
                if (diagnosis.firstWins()) {
                    return fixed;
                }
                found.add(fixed);
            }
        }
        return found.size() == 1 ? found.get(0) : null;
    }

    private static Diagnosis diagnose(ParserException e, ManchesterNames names, String text, boolean draft) {
        String token = e.getCurrentToken();
        if (e.isIntegerExpected()) {
            return Diagnosis.plain(count(e, token, text));
        }
        Optional<String> ambiguous = token == null ? Optional.empty() : names.ambiguity(token);
        if (ambiguous.isPresent()) {
            return Diagnosis.plain(ambiguous.get());
        }
        if (token == null || !NAME.matcher(token).matches() || KEYWORDS.contains(token.toLowerCase(Locale.ROOT))) {
            return Diagnosis.plain(e.getMessage());
        }
        ManchesterHints hints = new ManchesterHints(names);
        int start = e.getStartPos();
        boolean known = names.knows(token);
        Optional<String> sameButCase = known ? Optional.empty() : hints.caseMatch(token);
        String asClass = names.getOWLClass(token) != null ? token
                : sameButCase.filter(name -> names.getOWLClass(name) != null).orElse(null);
        Diagnosis dataFiller = asClass == null ? null : dataFiller(text, start, token, hints);
        if (dataFiller != null) {
            return dataFiller;
        }
        if (known) {
            return Diagnosis.plain(e.getMessage());
        }
        String shown = token.startsWith("<") ? token : ManchesterNames.quoteAlways(ManchesterNames.unquote(token));
        List<Phrase> phrases = phrases(text, start, names);
        if (!phrases.isEmpty()) {
            String head = text.substring(0, start);
            return new Diagnosis(shown + " isn't a name in this ontology. Names with spaces go in single quotes, like "
                    + ManchesterNames.quoteAlways(phrases.get(0).text()) + ".",
                    phrases.stream().map(p -> head + ManchesterNames.quote(p.text()) + text.substring(p.end())).toList(),
                    false);
        }
        if (sameButCase.isPresent()) {
            return new Diagnosis(shown + " isn't a name in this ontology. Names are case-sensitive: did you mean "
                    + sameButCase.get() + "?", replace(text, start, token, sameButCase.get()), false);
        }
        Optional<String> close = hints.closeMatch(token);
        String where = draft
                ? shown + " isn't in your draft. If it was added to the public ontology after your draft started, "
                        + "include the latest changes or switch off Draft Mode."
                : shown + " isn't a class, property or individual in this ontology.";
        String hint = close.map(name -> " Did you mean " + ManchesterNames.quoteAlways(name) + "?").orElse("");
        return new Diagnosis(where + hint,
                close.map(name -> replace(text, start, token, ManchesterNames.quote(name))).orElse(List.of()), false);
    }

    private static Diagnosis dataFiller(String text, int start, String token, ManchesterHints hints) {
        if (start < 0 || start > text.length()) {
            return null;
        }
        Matcher matcher = DATA_FILLER.matcher(text.substring(Math.max(0, start - FILLER_WINDOW), start));
        if (!matcher.find()) {
            return null;
        }
        String keyword = matcher.group(2);
        boolean counted = COUNTS.contains(keyword);
        if (counted != (matcher.group(3) != null)) {
            return null;
        }
        Optional<ManchesterHints.DataPropertyHint> property = hints.dataProperty(matcher.group(1));
        if (property.isEmpty()) {
            return null;
        }
        String shown = property.get().shown() + " is a data property, so after ";
        if ("value".equals(keyword)) {
            return Diagnosis.plain(shown + "value put a literal value, such as 42 or \"text\".");
        }
        String range = property.get().range();
        List<String> fixes = new ArrayList<>();
        if (text.startsWith(token, start)) {
            String rest = text.substring(start + token.length());
            if (counted) {
                fixes.add(text.substring(0, start).stripTrailing() + rest);
            }
            fixes.add(text.substring(0, start) + range + rest);
        }
        return new Diagnosis(shown + (counted ? "the number" : keyword) + " put a datatype such as " + range
                + (counted ? ", or nothing." : "."), fixes, true);
    }

    private static List<String> replace(String text, int start, String token, String name) {
        if (start < 0 || !text.startsWith(token, start)) {
            return List.of();
        }
        return List.of(text.substring(0, start) + name + text.substring(start + token.length()));
    }

    private static String count(ParserException e, String token, String text) {
        String found = token == null ? "" : token.trim();
        if (DECIMAL.matcher(found).matches()) {
            return "Use a whole number, 0 or more.";
        }
        if (NEGATIVE.matcher(found).matches()) {
            return "A count can't be negative.";
        }
        String before = text.substring(0, Math.max(0, Math.min(e.getStartPos(), text.length()))).trim();
        String keyword = before.substring(before.lastIndexOf(' ') + 1).toLowerCase(Locale.ROOT);
        return COUNTS.contains(keyword) ? "Add a whole number after " + keyword + "." : e.getMessage();
    }

    private static List<Phrase> phrases(String text, int start, ManchesterNames names) {
        List<Phrase> found = new ArrayList<>();
        if (text == null || start < 0 || start >= text.length()) {
            return found;
        }
        List<String> words = new ArrayList<>();
        List<Integer> ends = new ArrayList<>();
        int at = start;
        while (at < text.length() && words.size() < LONGEST_PHRASE && STRUCTURE.indexOf(text.charAt(at)) < 0) {
            int end = at;
            while (end < text.length() && !Character.isWhitespace(text.charAt(end))
                    && STRUCTURE.indexOf(text.charAt(end)) < 0) {
                end++;
            }
            words.add(text.substring(at, end));
            ends.add(end);
            at = end;
            while (at < text.length() && Character.isWhitespace(text.charAt(at))) {
                at++;
            }
        }
        for (int size = words.size(); size >= 2; size--) {
            String candidate = String.join(" ", words.subList(0, size));
            if (names.knows(candidate)) {
                found.add(new Phrase(candidate, ends.get(size - 1)));
            }
        }
        return found;
    }
}
