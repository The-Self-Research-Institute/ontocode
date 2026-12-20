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
    void aCatastrophicPatternIsStoppedByTheDefaultBudgetWithoutAnyTuning() {
        SearchMatcher matcher = regex(CATASTROPHIC);

        long started = System.nanoTime();
        assertThrows(SearchMatcher.SearchTimeoutException.class, () -> matcher.find(ADVERSARIAL));
        long elapsedMillis = (System.nanoTime() - started) / 1_000_000;

        assertTrue(elapsedMillis < 1500, "took " + elapsedMillis + " ms");
    }

    @Test
    void theTimeoutMessageIsClearForTheUser() {
        SearchMatcher matcher = regex(CATASTROPHIC);

        SearchMatcher.SearchTimeoutException e =
                assertThrows(SearchMatcher.SearchTimeoutException.class, () -> matcher.find(ADVERSARIAL));

        assertEquals("Regular expression took too long to evaluate", e.getMessage());
    }

    @Test
    void slowValuesShareOneBudgetSoTheWholeSearchStopsAtTheFirstTimeout() {
        SearchMatcher matcher = regex(CATASTROPHIC);
        matcher.limitRequestBudget(300_000_000L);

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
        assertEquals(List.of(List.of(0, 5)), spans(regex("COLOU?R"), "color"));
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
