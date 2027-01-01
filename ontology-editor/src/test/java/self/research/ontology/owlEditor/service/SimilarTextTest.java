package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.util.Random;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SimilarTextTest {

    @ParameterizedTest
    @CsvSource({
            "mitocondrion, 1, mitochondrion, true, true", "mitocondrion, 1, Mitochondrion organization, true, false", "kinases, 1, protein kinase, true, false",
            "haemoglobin, 1, hemoglobin complex, true, false", "mitochondira, 1, mitochondria, true, true", "mitohcondira, 1, mitochondria, false, false", "mitohcondira, 2, mitochondria, true, true",
            "kinases, 1, lipase, false, false", "kinase, 1, '', false, false", "cancer, 1, promoter-enhancer loop, false, false",
            "12, 0, interleukin-12, true, false", "12, 0, interleukin-13, false, false"})
    void wordsWithAFewDifferentLettersAreFound(String typed, int mistakes, String name, boolean startsAWord, boolean isTheName) {
        SimilarText similar = new SimilarText(typed, mistakes, mistakes);

        assertEquals(startsAWord, similar.startsAWordOf(name));
        assertEquals(isTheName, similar.isLike(name));
    }

    @Test
    void lettersOfTwoDifferentNamesAreNeverPutTogether() {
        assertFalse(new SimilarText("abcdef", 1, 1).startsAWordOf("abc\ndef"));
        assertTrue(new SimilarText("abcdef", 1, 1).startsAWordOf("abc\nabcdf x"));
    }

    @Test
    void theLongestTextWorksAndLettersOfOtherAlphabetsToo() {
        String text = "\u03b1\u4e2d\u00e9".repeat(SimilarText.LONGEST / 3);

        assertTrue(new SimilarText(text, 2, 2).startsAWordOf(text.replaceFirst("\u4e2d", "x")));
        assertTrue(new SimilarText(text, 2, 2).isLike(text.replaceFirst("\u4e2d", "x")));
        assertFalse(new SimilarText(text, 2, 2).startsAWordOf(text.substring(3)));
    }

    @Test
    void agreesWithASlowCheckOnRandomTexts() {
        Random random = new Random(7);
        int found = 0;
        int same = 0;
        for (int i = 0; i < 40_000; i++) {
            String typed = letters(random, 3 + random.nextInt(7));
            String name = i % 2 == 0 ? letters(random, random.nextInt(16)) : letters(random, random.nextInt(3)) + "-" + changed(random, typed);
            int mistakes = random.nextInt(3);
            boolean expected = startsAWordOf(typed, name, mistakes);
            found += expected ? 1 : 0;
            same += changes(typed, name) <= mistakes ? 1 : 0;
            assertEquals(expected, new SimilarText(typed, mistakes, mistakes).startsAWordOf(name), typed + " / " + name + " / " + mistakes);
            assertEquals(changes(typed, name) <= mistakes, new SimilarText(typed, mistakes, mistakes).isLike(name), typed + " / " + name + " / " + mistakes);
        }
        assertTrue(found > 5_000 && found < 35_000 && same > 500, found + " found, " + same + " the same");
    }

    private static String letters(Random random, int length) {
        return random.ints(length, 'a', 'd').collect(StringBuilder::new, StringBuilder::appendCodePoint, StringBuilder::append).toString();
    }

    private static String changed(Random random, String text) {
        StringBuilder changed = new StringBuilder(text);
        for (int i = random.nextInt(4); i > 0 && !changed.isEmpty(); i--) {
            int at = random.nextInt(changed.length());
            changed.replace(at, at + random.nextInt(2), letters(random, random.nextInt(2)));
        }
        return changed.toString();
    }

    private static boolean startsAWordOf(String typed, String name, int mistakes) {
        for (int from = 0; from < name.length(); from++) {
            boolean insideAWord = from > 0 && Character.isLetterOrDigit(name.charAt(from - 1));
            for (int to = from + 1; !insideAWord && to <= name.length(); to++) {
                if (changes(typed, name.substring(from, to)) <= mistakes) {
                    return true;
                }
            }
        }
        return false;
    }

    private static int changes(String one, String other) {
        return changes(one, other, new Integer[one.length() + 1][other.length() + 1], one.length(), other.length());
    }

    private static int changes(String one, String other, Integer[][] known, int i, int j) {
        if (i == 0 || j == 0) {
            return i + j;
        }
        if (known[i][j] == null) {
            int best = 1 + Math.min(changes(one, other, known, i - 1, j), changes(one, other, known, i, j - 1));
            best = Math.min(best, changes(one, other, known, i - 1, j - 1) + (one.charAt(i - 1) == other.charAt(j - 1) ? 0 : 1));
            if (i > 1 && j > 1 && one.charAt(i - 1) == other.charAt(j - 2) && one.charAt(i - 2) == other.charAt(j - 1)) {
                best = Math.min(best, 1 + changes(one, other, known, i - 2, j - 2));
            }
            known[i][j] = best;
        }
        return known[i][j];
    }
}
