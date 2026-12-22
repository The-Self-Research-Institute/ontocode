package self.research.ontology.owlEditor.service.search;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SearchMatcherBudgetTest {

    private static final String CATASTROPHIC = "(.*a){16}x";
    private static final String ADVERSARIAL = "a".repeat(32);

    private static SearchMatcher regex(String pattern) {
        return SearchMatcher.of(pattern, true, false, false, false);
    }

    private static List<List<Integer>> spans(SearchMatcher matcher, String text) {
        return matcher.find(text).stream().map(r -> List.of(r[0], r[1])).toList();
    }

    @Test
    void nestedRepetitionCompletesWithinTheDefaultBudget() {
        SearchMatcher matcher = regex(CATASTROPHIC);

        long started = System.nanoTime();
        assertEquals(List.of(), matcher.find(ADVERSARIAL));
        long elapsedMillis = (System.nanoTime() - started) / 1_000_000;

        assertTrue(elapsedMillis < 1500, "took " + elapsedMillis + " ms");
    }

    @Test
    void theTimeoutMessageIsClearForTheUser() {
        SearchMatcher matcher = regex(CATASTROPHIC);

        matcher.limitRequestBudget(0);
        SearchMatcher.SearchTimeoutException e =
                assertThrows(SearchMatcher.SearchTimeoutException.class, () -> matcher.find(ADVERSARIAL));

        assertEquals("Regular expression took too long to evaluate", e.getMessage());
    }

    @Test
    void slowValuesShareOneBudgetSoTheWholeSearchStopsAtTheFirstTimeout() {
        SearchMatcher matcher = regex(CATASTROPHIC);
        matcher.limitRequestBudget(1L);
        assertThrows(SearchMatcher.SearchTimeoutException.class, () -> matcher.find("a".repeat(100_000)));

        long started = System.nanoTime();
        int refused = 0;
        for (int i = 0; i < 1000; i++) {
            try {
                matcher.find(ADVERSARIAL);
            } catch (SearchMatcher.SearchTimeoutException e) {
                refused++;
            }
        }
        long elapsedMillis = (System.nanoTime() - started) / 1_000_000;

        assertEquals(1000, refused);
        assertTrue(elapsedMillis < 1500, "1000 values took " + elapsedMillis + " ms");
    }

    @Test
    void aPatternThatFailsFastNeverUsesUpTheBudget() {
        SearchMatcher matcher = regex("^Pers");

        for (int i = 0; i < 50_000; i++) {
            matcher.find("Other " + i);
        }

        assertEquals(1, matcher.find("Person").size());
    }

    @Test
    void ordinaryRegexResultsAreUnchanged() {
        assertEquals(List.of(List.of(0, 3), List.of(4, 7)), spans(regex("[a-z]{3}"), "abc def"));
        assertEquals(List.of(List.of(1, 2)), spans(regex("(?<=a)bc?"), "abbc"));
        assertEquals(List.of(List.of(1, 3)), spans(regex("(?<=a)a+"), "aaa"));
        assertEquals(List.of(List.of(1, 2), List.of(2, 3)), spans(regex("(?<=a)a"), "aaa"));
        assertEquals(List.of(List.of(0, 11)), spans(regex("\\Q[A-Z&&[^B]]\\E"), "[A-Z&&[^B]]"));
        assertEquals(List.of(List.of(0, 5)), spans(regex("COLOU?R"), "color"));
    }

    @Test
    void unsafeBackreferencesAreRejectedAndUnicodeBoundariesArePreserved() {
        assertThrows(IllegalArgumentException.class, () -> regex("(word)\\1"));
        assertEquals(List.of(List.of(5, 8)), spans(SearchMatcher.of("cat", true, false, true, false), "écat cat"));
        assertEquals(List.of(), spans(regex("(a+)+b"), "a".repeat(50_000)));
    }

    @Test
    void wholeWordSearchFindsMatchesAfterOrLongerThanARejectedOne() {
        assertEquals(List.of(List.of(8, 17)), spans(whole("cell cell", false), "subcell cell cell"));
        assertEquals(List.of(List.of(5, 10)), spans(whole("cell|cells", true), "stem cells"));
        assertEquals(List.of(List.of(0, 8)), spans(whole("(cat|catalyst)", true), "catalyst"));
        assertEquals(List.of(List.of(0, 3)), spans(whole("[a-z]+?", true), "cat"));
        assertThrows(IllegalArgumentException.class, () -> whole("a)(b", true));
    }

    @Test
    void supportedSearchesGiveTheSameResultsAsTheJavaEngine() {
        java.util.Random random = new java.util.Random(20261222);
        List<String> patterns = List.of("a", "ab", "a b", "a|ab", "ab|a", "a*", "a+?", "[ab]+", "(a|b) ?", "^a", "b$",
                "a.b", "(?:ab)+", "[^a]", "\\w+", "\\ba", "(?<=a)b", "(?<=a )b*", "(?<=:)a", "\\p{L}+", "\ud83d\ude00a?");
        List<String> alphabet = List.of("a", "b", " ", "_", ":", "A", "\u00e9", "\ud83d\ude00");
        for (int i = 0; i < 20_000; i++) {
            StringBuilder text = new StringBuilder();
            for (int n = random.nextInt(9); n >= 0; n--) {
                text.append(alphabet.get(random.nextInt(alphabet.size())));
            }
            String pattern = patterns.get(random.nextInt(patterns.size()));
            boolean wholeWords = random.nextBoolean();
            boolean caseSensitive = random.nextBoolean();
            assertEquals(javaSpans(pattern, caseSensitive, wholeWords, text.toString()),
                    spans(SearchMatcher.of(pattern, true, caseSensitive, wholeWords, false), text.toString()),
                    pattern + " on [" + text + "] whole=" + wholeWords + " case=" + caseSensitive);
        }
    }

    @Test
    void patternsTheEngineWouldReadDifferentlyAreRefused() {
        for (String pattern : List.of("[a[bc]]", "[\\w&&\\D]", "foo(?=bar)", "(?!x)a", "(?<!x)a", "a(?<=a)")) {
            assertThrows(IllegalArgumentException.class, () -> regex(pattern), pattern);
        }
        assertEquals(List.of(List.of(3, 10)), spans(regex("(?<=GO:)\\d+"), "GO:0008150"));
        assertEquals(List.of(List.of(0, 1)), spans(regex("[]a]"), "]"));
    }

    private static SearchMatcher whole(String pattern, boolean regex) {
        return SearchMatcher.of(pattern, regex, false, true, false);
    }

    private static List<List<Integer>> javaSpans(String pattern, boolean caseSensitive, boolean wholeWords, String text) {
        String body = wholeWords ? "(?<![\\p{L}\\p{N}_])(?:" + pattern + ")(?![\\p{L}\\p{N}_])" : pattern;
        var matcher = java.util.regex.Pattern.compile(body, java.util.regex.Pattern.UNICODE_CASE
                | (caseSensitive ? 0 : java.util.regex.Pattern.CASE_INSENSITIVE)).matcher(text);
        List<List<Integer>> found = new java.util.ArrayList<>();
        while (matcher.find()) {
            if (matcher.end() > matcher.start()) {
                found.add(List.of(matcher.start(), matcher.end()));
            }
        }
        return found;
    }

    @Test
    void plainSearchKeepsMatchingTextLiterally() {
        SearchMatcher matcher = SearchMatcher.of("a.b", false, false, false, false);

        assertEquals(List.of(List.of(0, 3)), spans(matcher, "a.b axb"));
        assertEquals(List.of(List.of(0, 3)), spans(SearchMatcher.of("A.B", false, false, false, false), "a.b"));
    }

    @Test
    void caseSensitiveSearchStillDistinguishesCase() {
        assertEquals(List.of(), spans(SearchMatcher.of("Cat", false, true, false, false), "cat"));
        assertEquals(List.of(List.of(0, 3)), spans(SearchMatcher.of("Cat", false, true, false, false), "Cat"));
    }

    @Test
    void wholeWordSearchSkipsMatchesInsideLongerWords() {
        SearchMatcher matcher = SearchMatcher.of("cat", false, false, true, false);

        assertEquals(List.of(List.of(7, 10)), spans(matcher, "concat cat category"));
    }

    @Test
    void ignoreWhitespaceSearchFindsTextSplitByBlanks() {
        SearchMatcher matcher = SearchMatcher.of("has part", false, false, false, true);

        assertEquals(List.of(List.of(0, 9)), spans(matcher, "has  part"));
        assertEquals(List.of(List.of(0, 7)), spans(matcher, "haspart"));
    }

    @Test
    void quotedCharactersInAPlainSearchAreNeverTreatedAsRegex() {
        SearchMatcher matcher = SearchMatcher.of("(a+)+b", false, false, true, false);

        assertEquals(List.of(), spans(matcher, ADVERSARIAL));
        assertEquals(List.of(List.of(0, 6)), spans(matcher, "(a+)+b"));
    }
}
