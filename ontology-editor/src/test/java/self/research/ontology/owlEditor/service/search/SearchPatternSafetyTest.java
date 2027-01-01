package self.research.ontology.owlEditor.service.search;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import java.time.Duration;

import static org.junit.jupiter.api.Assertions.*;

class SearchPatternSafetyTest {

    @ParameterizedTest
    @ValueSource(strings = {"[\\u00C0-\\uFFFD]", "\u1C80", "[a\\u1C85]", "[\\d--\\uFFFD]", "(\\Q\\E?i)[\\u00C0-\\uFFFD]",
            "(?<=\u1C80)a", "x{50}(?i){50}(?i){50}(?i){50}(?i){50}", "((a{100}){100}){100}",
            "x{50}(?i)\\Q\\E{50}(?i)\\Q\\E{50}(?i)\\Q\\E{50}"})
    void patternsThatCouldStallTheServerAreRefusedAtOnce(String pattern) {
        for (boolean wholeWords : new boolean[] {false, true}) {
            assertTimeoutPreemptively(Duration.ofSeconds(5), () -> assertThrows(IllegalArgumentException.class,
                    () -> SearchMatcher.of(pattern, true, false, wholeWords, false)), pattern);
        }
    }

    @Test
    void theSameWideRangeWorksWhenCaseMatters() {
        assertEquals(1, SearchMatcher.of("[\\u00C0-\\uFFFD]", true, true, false, false).find("aé").size());
    }

    @Test
    void plainTextWithARareLetterIsStillFound() {
        for (boolean wholeWords : new boolean[] {false, true}) {
            for (boolean ignoreWhitespace : new boolean[] {false, true}) {
                int found = assertTimeoutPreemptively(Duration.ofSeconds(5), () -> SearchMatcher
                        .of("\u1C80b", false, false, wholeWords, ignoreWhitespace).find("a \u1C80b c").size());
                assertEquals(1, found, wholeWords + " " + ignoreWhitespace);
            }
        }
    }

    @ParameterizedTest
    @CsvSource(delimiter = '~', value = {"[\\w-.]+~A-b.c~0~5", "[a-z-9]+~x-9~0~3", "(foo|bar)(baz)?~a FOObaz~2~8",
            "(?<n>\\d+)\\s*kg~10 KG~0~5", "\\bcell\\b~a Cell b~2~6", "(?<=has )part~has part~4~8", "é+~xÉé~1~3",
            "\\(.*?\\)~a (b) (c)~2~5", "^.{0,200}$~abc~0~3", "[^\\p{L}\\s]~ab 9~3~4", "[\\u0400-\\u04FF]+~a ЖУК~2~5",
            "\\Qa.b\\E~xA.B~1~4", "(?i)abc~xABC~1~4"})
    void ordinarySearchesFindTheSameText(String pattern, String text, int start, int end) {
        assertArrayEquals(new int[] {start, end}, SearchMatcher.regex(pattern).find(text).get(0), pattern);
    }
}
