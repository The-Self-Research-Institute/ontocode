package self.research.ontology.common.security;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class SegmentIdsTest {

    @ParameterizedTest
    @ValueSource(strings = {"proj-1a2b3c4d", "p1", "P1", "DEMO", "P--child", "legacy-id", "some_project.v2",
            "507f1f77bcf86cd799439011", "P 1", "projet-été", "a..b", "a.b"})
    void acceptsIdsThatCanBeRealProjectOrRuleIds(String id) {
        assertEquals(id, SegmentIds.require(id, "project id"));
    }

    @Test
    void acceptsAGeneratedUuid() {
        String id = UUID.randomUUID().toString();
        assertEquals(id, SegmentIds.require(id, "project id"));
    }

    @Test
    void acceptsTheLongestAllowedId() {
        String id = "a".repeat(128);
        assertEquals(id, SegmentIds.require(id, "project id"));
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {" ", "  ", ".", "..", "...", ".hidden", "%2e%2e", "%2E%2E", "%2f", "a%2fb", "a/b", "/a",
            "a/", "../x", "x/..", "a\\b", "\\a", "..\\x", "a\0b", "a\nb", "a\tb", "\u007f", " lead"})
    void rejectsEverythingThatCouldChangeTheRequestPath(String id) {
        IllegalArgumentException thrown = assertThrows(IllegalArgumentException.class,
                () -> SegmentIds.require(id, "project id"));
        assertEquals("Invalid project id", thrown.getMessage());
    }

    @Test
    void rejectsAnIdLongerThanTheLimit() {
        assertThrows(IllegalArgumentException.class, () -> SegmentIds.require("a".repeat(129), "project id"));
    }

    @Test
    void namesWhatWasRejectedWithoutEchoingTheValue() {
        IllegalArgumentException thrown = assertThrows(IllegalArgumentException.class,
                () -> SegmentIds.require("../secret", "rule id"));
        assertEquals("Invalid rule id", thrown.getMessage());
    }
}
