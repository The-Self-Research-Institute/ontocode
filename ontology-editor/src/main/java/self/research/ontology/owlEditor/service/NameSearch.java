package self.research.ontology.owlEditor.service;

import self.research.ontology.common.ResultCells;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class NameSearch {

    enum Fit { NO, PART, WHOLE }

    static final int NO_MATCH = -1;
    static final String BY_WORDS = "words";
    static final String BY_SPELLING = "spelling";
    private static final int OTHER_NAME = 1;
    private static final int PART_OF_A_NAME = 2;
    private static final int RETIRED = 4;
    private static final int LONGEST_COUNTED = 1023;
    private static final int LETTERS_FOR_ONE_MISTAKE = 4;
    private static final int LETTERS_FOR_ONE_IN_A_WHOLE_WORD = 3;
    private static final int LETTERS_FOR_TWO_MISTAKES = 9;

    private static final Pattern SPACES = Pattern.compile("[\\s\\p{Z}]+");
    private static final Pattern EDGES = Pattern.compile("^[\\s\\p{Z}\\p{C}]+|[\\s\\p{Z}\\p{C}]+$");
    private static final Pattern QUOTED = Pattern.compile("^(?:\"(.+)\"|'(.+)'|<(.+)>|\u201c(.+)\u201d|\u2018(.+)\u2019|\u201e(.+)\u201c|\u00ab(.+)\u00bb)$");
    private static final Pattern CODE = Pattern.compile("([a-z][a-z0-9.]*)[\\s:_-]+(\\d\\w*)");
    private static final Pattern PREFIXED = Pattern.compile("[\\w.-]*:([^\\s/#]+)");
    private static final Pattern DIGIT = Pattern.compile("\\p{N}");
    private static final Pattern BETWEEN_WORDS = Pattern.compile("[^\\p{L}\\p{M}\\p{N}]+|(?<=[\u03b1-\u03c9])(?![\u03b1-\u03c9])|(?<![\u03b1-\u03c9])(?=[\u03b1-\u03c9])");
    private static final String[] GREEK = ("alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma "
            + "sigma tau upsilon phi chi psi omega").split(" ");

    private interface Way {
        boolean mayFit(String lowerNames);

        Fit in(String name);
    }

    private record ByText(String typed, String start, String lower) implements Way {
        @Override
        public boolean mayFit(String lowerNames) {
            return lowerNames.contains(lower);
        }

        @Override
        public Fit in(String name) {
            return fit(name, start, typed);
        }
    }

    private record ByWords(List<String> words) implements Way {
        @Override
        public boolean mayFit(String lowerNames) {
            return words.stream().allMatch(lowerNames::contains);
        }

        @Override
        public Fit in(String name) {
            String lower = inSmallLetters(name);
            return !mayFit(lower) ? Fit.NO : wordsOf(lower).equals(words) ? Fit.WHOLE : Fit.PART;
        }
    }

    private record BySpelling(List<SimilarText> words) implements Way {
        @Override
        public boolean mayFit(String lowerNames) {
            return words.stream().allMatch(word -> word.startsAWordOf(lowerNames)
                    || word.forgivesWholeWords() && wordsOf(lowerNames).stream().anyMatch(word::isLike));
        }

        @Override
        public Fit in(String name) {
            if (!mayFit(name)) {
                return Fit.NO;
            }
            List<String> named = wordsOf(inSmallLetters(name));
            return named.size() == words.size() && words.stream().allMatch(word -> named.stream().anyMatch(word::isLike)) ? Fit.WHOLE : Fit.PART;
        }
    }

    private static final Comparator<String> LONGEST_FIRST = Comparator.comparing(String::length).reversed().thenComparing(Comparator.naturalOrder());

    private final String told;
    private final String text;
    private final Way way;
    private final boolean wholeAddress;
    private final String code;
    private final String afterPrefix;

    private NameSearch(String told, String text, Way way) {
        this.told = told;
        this.text = text;
        this.way = way;
        this.wholeAddress = text.indexOf('/') >= 0 || text.indexOf('#') >= 0;
        Matcher spelled = CODE.matcher(text);
        this.code = !wholeAddress && spelled.matches() ? spelled.group(1) + "_" + spelled.group(2) : text;
        Matcher prefixed = PREFIXED.matcher(text);
        this.afterPrefix = !wholeAddress && prefixed.matches() ? prefixed.group(1) : text;
    }

    static String inSmallLetters(String names) {
        return names.toLowerCase(Locale.ROOT).replace("i\u0307", "i");
    }

    static List<NameSearch> waysToFind(String typed) {
        String cleaned = cleaned(typed);
        String text = inSmallLetters(ResultCells.normalizeFilter(cleaned));
        List<NameSearch> ways = new ArrayList<>();
        if (text.isEmpty()) {
            return ways;
        }
        ways.add(new NameSearch(null, text, new ByText(cleaned, cleaned.substring(0, Math.min(cleaned.length(), ResultCells.MAX_FILTER_LENGTH)), text)));
        List<String> words = wordsOf(text);
        if (!words.isEmpty() && !words.equals(List.of(text))) {
            ways.add(new NameSearch(BY_WORDS, text, new ByWords(words)));
        }
        List<SimilarText> similar = words.stream().filter(word -> word.length() <= SimilarText.LONGEST)
                .map(word -> new SimilarText(word, mistakesIn(word, words.size()), mistakesInAWholeWord(word, words.size()))).toList();
        if (similar.size() == words.size() && words.stream().anyMatch(word -> mistakesInAWholeWord(word, words.size()) > 0)) {
            ways.add(new NameSearch(BY_SPELLING, text, new BySpelling(similar)));
        }
        return ways;
    }

    private static int mistakesIn(String word, int words) {
        if (word.length() < LETTERS_FOR_ONE_MISTAKE || word.length() == LETTERS_FOR_ONE_MISTAKE && words == 1 || DIGIT.matcher(word).find()) {
            return 0;
        }
        return word.length() < LETTERS_FOR_TWO_MISTAKES ? 1 : 2;
    }

    private static int mistakesInAWholeWord(String word, int words) {
        boolean isShort = word.length() == LETTERS_FOR_ONE_IN_A_WHOLE_WORD && words > 1 && !DIGIT.matcher(word).find();
        return isShort ? 1 : mistakesIn(word, words);
    }

    private static String cleaned(String typed) {
        String text = EDGES.matcher(SPACES.matcher(typed == null ? "" : typed).replaceAll(" ")).replaceAll("");
        Matcher quoted = QUOTED.matcher(text);
        if (quoted.matches()) {
            for (int group = 1; group <= quoted.groupCount(); group++) {
                text = quoted.group(group) == null ? text : quoted.group(group);
            }
        }
        return text;
    }

    String told() {
        return told;
    }

    int rank(String label, String iri, String otherNames, boolean retired) {
        String localName = SparqlRows.localName(iri);
        Fit own = told != null && label.equals(localName) ? Fit.NO : way.in(label);
        if (told == null && own != Fit.WHOLE) {
            own = better(own, afterPrefix.equalsIgnoreCase(localName) ? Fit.WHOLE : fit(wholeAddress ? iri : localName, code, code));
        }
        Fit other = own == Fit.WHOLE || otherNames == null || !way.mayFit(otherNames) ? Fit.NO : best(otherNames);
        if (own == Fit.NO && other == Fit.NO) {
            return NO_MATCH;
        }
        int group = (own.compareTo(other) >= 0 ? 0 : OTHER_NAME) + (own == Fit.WHOLE || other == Fit.WHOLE ? 0 : PART_OF_A_NAME)
                + (retired ? RETIRED : 0);
        int later = label.regionMatches(true, 0, text, 0, text.length()) ? 0 : 1;
        return (group * 2 + later) * (LONGEST_COUNTED + 1) + Math.min(LONGEST_COUNTED, label.length());
    }

    static boolean isWhole(int rank) {
        return (rank / (2 * (LONGEST_COUNTED + 1)) & PART_OF_A_NAME) == 0;
    }

    static boolean isByAnotherName(int rank) {
        return (rank / (2 * (LONGEST_COUNTED + 1)) & OTHER_NAME) != 0;
    }

    String fitting(String otherNames) {
        return otherNames.lines().max(Comparator.comparing(way::in)).orElse(null);
    }

    private Fit best(String otherNames) {
        Fit best = Fit.NO;
        for (int from = 0; from < otherNames.length() && best != Fit.WHOLE; ) {
            int end = otherNames.indexOf('\n', from);
            String name = otherNames.substring(from, end < 0 ? otherNames.length() : end);
            best = better(best, way.in(name));
            from = end < 0 ? otherNames.length() : end + 1;
        }
        return best;
    }

    private static Fit better(Fit one, Fit other) {
        return other.compareTo(one) > 0 ? other : one;
    }

    private static Fit fit(String name, String part, String whole) {
        if (!ResultCells.containsIgnoreCase(name, 0, part)) {
            return Fit.NO;
        }
        return name.strip().equalsIgnoreCase(whole) ? Fit.WHOLE : Fit.PART;
    }

    private static List<String> wordsOf(String text) {
        return BETWEEN_WORDS.splitAsStream(text).filter(word -> !word.isEmpty())
                .map(word -> word.length() == 1 && word.charAt(0) >= '\u03b1' && word.charAt(0) <= '\u03c9' ? GREEK[word.charAt(0) - '\u03b1'] : word)
                .distinct().sorted(LONGEST_FIRST).toList();
    }
}
