package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SwrlRuleClientIdGuardTest {

    private final List<String> urls = new ArrayList<>();

    private SwrlRuleClient client() {
        return new SwrlRuleClient((method, url, body, token) -> {
            urls.add(method + " " + url);
            return new SwrlRuleClient.Answer(200, "[]");
        }, "http://swrl", "token");
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {".", "..", "%2e%2e", "a/b", "a\\b", "../admin", " p1"})
    void aBadProjectIdNeverReachesTheRuleService(String id) {
        SwrlRuleClient client = client();

        assertThrows(IllegalArgumentException.class, () -> client.listEmbedded(id, false, null));
        assertThrows(IllegalArgumentException.class, () -> client.listLegacy(id));
        assertThrows(IllegalArgumentException.class, () -> client.markMigrated(id, "r1"));
        assertThrows(IllegalArgumentException.class, () -> client.parse(id, "r", "text"));
        assertTrue(urls.isEmpty(), urls.toString());
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {".", "..", "%2e%2e", "a/b", "../x"})
    void aBadLegacyRuleIdNeverReachesTheRuleService(String legacyId) {
        SwrlRuleClient client = client();

        assertThrows(IllegalArgumentException.class, () -> client.markMigrated("p1", legacyId));
        assertTrue(urls.isEmpty(), urls.toString());
    }

    @Test
    void aValidIdStaysOnItsOwnPathSegment() {
        SwrlRuleClient client = client();

        client.listEmbedded("proj-1a2b3c4d", false, null);
        client.markMigrated("proj-1a2b3c4d", "507f1f77bcf86cd799439011");

        assertEquals(List.of(
                "GET http://swrl/api/swrl/proj-1a2b3c4d/rules/embedded?draft=false",
                "POST http://swrl/api/swrl/proj-1a2b3c4d/rules/legacy/507f1f77bcf86cd799439011/migrated"), urls);
    }
}
