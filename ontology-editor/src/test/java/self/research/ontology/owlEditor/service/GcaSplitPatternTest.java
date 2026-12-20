package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Duration;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;

class GcaSplitPatternTest {

    private static Pattern pattern(String name) {
        return (Pattern) ReflectionTestUtils.getField(OntologyMetadataService.class, name);
    }

    @Test
    void andSplitsEveryMember() {
        assertArrayEquals(new String[] {"A", "B", "C"}, pattern("AND_SPLIT").split("A and B and C"));
    }

    @Test
    void andIsCaseInsensitiveAndTabsCount() {
        assertArrayEquals(new String[] {"A", "B"}, pattern("AND_SPLIT").split("A AND\tB"));
    }

    @Test
    void wordsContainingAndAreNotSplit() {
        assertEquals(1, pattern("AND_SPLIT").split("A android B").length);
        assertEquals(1, pattern("AND_SPLIT").split("Band B").length);
    }

    @Test
    void orSplitsEveryMember() {
        assertArrayEquals(new String[] {"A", "B", "C"}, pattern("OR_SPLIT").split("A or B OR C"));
        assertEquals(1, pattern("OR_SPLIT").split("A color B").length);
    }

    @Test
    void aLongRunOfSpacesIsSplitInLinearTime() {
        String text = "A" + " ".repeat(1_000_000) + "B";

        assertTimeoutPreemptively(Duration.ofMillis(300), () -> {
            assertEquals(1, pattern("AND_SPLIT").split(text).length);
            assertEquals(1, pattern("OR_SPLIT").split(text).length);
        });
    }
}
