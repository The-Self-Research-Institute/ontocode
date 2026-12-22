package self.research.ontology.owlEditor.util;

import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ContactEmailTest {

    private static final Pattern OLD = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");

    @Test
    void acceptsOrdinaryAddresses() {
        for (String address : List.of("a@b.co", "first.last+tag@mail.example.co.uk", "x@y.z.w", "a@b..c", "é@ü.de")) {
            assertTrue(ContactEmail.isValid(address), address);
        }
    }

    @Test
    void rejectsMalformedAddresses() {
        for (String address : List.of("", "@", "a@", "@b.co", "a@b", "a@.co", "a@b.", "a@@b.co", "a@b@c.co", "a b@c.co",
                "a@b .co", "a@b.co\n", "a@b.c\to", "a@.", "a@..", "a@b.c@d")) {
            assertFalse(ContactEmail.isValid(address), address);
        }
        assertFalse(ContactEmail.isValid(null));
    }

    @Test
    void agreesWithTheOldPatternOnEveryShortStringOverAnAwkwardAlphabet() {
        char[] alphabet = {'a', 'b', '.', '@', ' ', '\t', '\n', '\u00e9'};
        List<String> level = new ArrayList<>(List.of(""));
        int checked = 0;
        for (int length = 0; length <= 6; length++) {
            for (String candidate : level) {
                assertEquals(OLD.matcher(candidate).matches(), ContactEmail.isValid(candidate), "[" + candidate + "]");
                checked++;
            }
            if (length == 6) {
                break;
            }
            List<String> next = new ArrayList<>(level.size() * alphabet.length);
            for (String prefix : level) {
                for (char c : alphabet) {
                    next.add(prefix + c);
                }
            }
            level = next;
        }
        assertEquals(299_593, checked);
    }

    @Test
    void staysLinearOnCraftedInput() {
        List<String> crafted = List.of(
                "a@" + "a.".repeat(500_000),
                "a@" + ".".repeat(1_000_000),
                "a".repeat(1_000_000) + "@",
                "@".repeat(1_000_000),
                "a@" + "b".repeat(1_000_000));
        long started = System.nanoTime();
        for (String input : crafted) {
            ContactEmail.isValid(input);
        }
        assertTrue((System.nanoTime() - started) / 1_000_000 < 500);
    }
}
