package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Optional;
import java.util.Random;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class DataFillerTailTest {

    private static final Pattern OLD = Pattern.compile(
            "('(?:[^'\\\\]|\\\\.)*'|<[^>]+>|[^\\s()\\[\\]{},']+)\\s+(some|only|value|min|max|exactly)(\\s+\\d+)?\\s*$");

    private static Optional<DataFillerTail> old(String window) {
        Matcher matcher = OLD.matcher(window);
        if (!matcher.find()) {
            return Optional.empty();
        }
        return Optional.of(new DataFillerTail(matcher.group(1), matcher.group(2), matcher.group(3) != null));
    }

    private static void same(String window) {
        assertEquals(old(window), DataFillerTail.parse(window), "[" + window + "]");
    }

    @Test
    void readsPlainQuotedAndIriSubjects() {
        assertEquals(new DataFillerTail("hasAge", "some", false), DataFillerTail.parse("Person and hasAge some ").orElseThrow());
        assertEquals(new DataFillerTail("'has age'", "min", true), DataFillerTail.parse("x or 'has age' min 3").orElseThrow());
        assertEquals(new DataFillerTail("<http://ex.org/a b>", "value", false),
                DataFillerTail.parse("<http://ex.org/a b> value").orElseThrow());
        assertEquals(new DataFillerTail("ex:p", "exactly", true), DataFillerTail.parse("ex:p   exactly   12  ").orElseThrow());
    }

    @Test
    void refusesWhatTheOldPatternRefused() {
        for (String window : List.of("", "some", "  some", "p some x", "p somex", "psome", "p 5", "p min5", "p (some",
                "p ) some", "p 'unclosed some", "p some 5 6", "P SOME", "p some\u0085x")) {
            same(window);
        }
    }

    @Test
    void agreesWithTheOldPatternOnGeneratedWindows() {
        String[] pieces = {"some", "min", "only", "value", "max", "exactly", "5", "42", " ", "  ", "\t", "'", "\\", "<", ">",
                "a", "b c", "'x y'", "'x\\' y'", "<i j>", "<i>", "(", ")", ",", "x", "ex:p", "somesome", "'", "\\\\"};
        Random random = new Random(20261220L);
        for (int i = 0; i < 400_000; i++) {
            StringBuilder window = new StringBuilder();
            int count = 1 + random.nextInt(8);
            for (int j = 0; j < count; j++) {
                window.append(pieces[random.nextInt(pieces.length)]);
            }
            same(window.toString());
        }
    }

    @Test
    void staysLinearOnCraftedWindows() {
        List<String> crafted = List.of(
                "a ".repeat(250) + "some",
                "a".repeat(500_000) + " some",
                " ".repeat(500_000) + "some",
                "'" + "\\'".repeat(250_000) + " some",
                "<" + "a ".repeat(250_000) + " some",
                "a some ".repeat(100_000) + "5",
                "'a' ".repeat(100_000) + "min 7");
        long started = System.nanoTime();
        for (String window : crafted) {
            DataFillerTail.parse(window);
        }
        assertTrue((System.nanoTime() - started) / 1_000_000 < 1_000);
    }
}
