package self.research.ontology.owlEditor.service;

import java.util.Locale;

final class SimilarText {

    static final int LONGEST = 63;

    private final String text;
    private final int mistakes;
    private final int mistakesInAWholeWord;
    private final long[] latin = new long[128];
    private final long end;

    SimilarText(String text, int mistakes, int mistakesInAWholeWord) {
        this.text = text;
        this.mistakes = mistakes;
        this.mistakesInAWholeWord = mistakesInAWholeWord;
        this.end = 1L << text.length();
        for (int i = 0; i < text.length(); i++) {
            if (text.charAt(i) < latin.length) {
                latin[text.charAt(i)] |= 1L << i;
            }
        }
    }

    boolean startsAWordOf(String names) {
        long same = 0;
        long one = 0;
        long two = 0;
        long hereBefore = 0;
        long sameEarlier = 0;
        long oneEarlier = 0;
        boolean insideAWord = false;
        for (int i = 0; i < names.length(); i++) {
            char letter = Character.toLowerCase(names.charAt(i));
            if (letter == '\n') {
                same = 0;
                one = 0;
                two = 0;
                hereBefore = 0;
                insideAWord = false;
                continue;
            }
            if (!insideAWord) {
                same |= 1;
                one |= 3;
                two |= 7;
            }
            insideAWord = Character.isLetterOrDigit(letter);
            long here = letter < latin.length ? latin[letter] : placesOf(letter);
            long sameBefore = same;
            long oneBefore = one;
            long swapped = hereBefore >>> 1 & here;
            same = (same & here) << 1;
            one = (one & here) << 1 | sameBefore | sameBefore << 1 | same << 1 | (sameEarlier & swapped) << 2;
            two = (two & here) << 1 | oneBefore | oneBefore << 1 | one << 1 | (oneEarlier & swapped) << 2;
            hereBefore = here;
            sameEarlier = sameBefore;
            oneEarlier = oneBefore;
            if (((mistakes == 0 ? same : mistakes == 1 ? one : two) & end) != 0) {
                return true;
            }
        }
        return false;
    }

    private long placesOf(char letter) {
        long places = 0;
        for (int i = text.indexOf(letter); i >= 0; i = text.indexOf(letter, i + 1)) {
            places |= 1L << i;
        }
        return places;
    }

    boolean forgivesWholeWords() {
        return mistakesInAWholeWord > mistakes;
    }

    boolean isLike(String word) {
        return Math.abs(word.length() - text.length()) <= mistakesInAWholeWord && differences(word.toLowerCase(Locale.ROOT)) <= mistakesInAWholeWord;
    }

    private int differences(String word) {
        int[][] steps = new int[word.length() + 1][text.length() + 1];
        for (int row = 0; row <= word.length(); row++) {
            for (int i = 0; i <= text.length(); i++) {
                if (row == 0 || i == 0) {
                    steps[row][i] = row + i;
                    continue;
                }
                boolean equal = word.charAt(row - 1) == text.charAt(i - 1);
                int best = Math.min(steps[row - 1][i - 1] + (equal ? 0 : 1), 1 + Math.min(steps[row - 1][i], steps[row][i - 1]));
                boolean swapped = row > 1 && i > 1 && word.charAt(row - 1) == text.charAt(i - 2) && word.charAt(row - 2) == text.charAt(i - 1);
                steps[row][i] = swapped ? Math.min(best, steps[row - 2][i - 2] + 1) : best;
            }
        }
        return steps[word.length()][text.length()];
    }
}
