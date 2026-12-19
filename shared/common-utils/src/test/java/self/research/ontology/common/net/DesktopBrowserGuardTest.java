package self.research.ontology.common.net;

import org.junit.jupiter.api.Test;

import java.util.Map;
import java.util.function.UnaryOperator;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class DesktopBrowserGuardTest {

    private static final String KEY = "launch-key-123";
    private static final String CHROME = "Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/130 Safari/537.36";
    private final DesktopBrowserGuard guard = new DesktopBrowserGuard(KEY);

    private static UnaryOperator<String> headers(String... pairs) {
        Map<String, String> map = new java.util.HashMap<>();
        for (int i = 0; i < pairs.length; i += 2) {
            map.put(pairs[i].toLowerCase(), pairs[i + 1]);
        }
        return name -> map.get(name.toLowerCase());
    }

    @Test
    void theAppWindowWithTheRightKeyIsAllowed() {
        assertTrue(guard.allows("GET", "/api/projects", headers("User-Agent", CHROME, "Origin", "null",
                "X-Ontocode-Desktop-Key", KEY)));
    }

    @Test
    void aWebsiteFetchWithoutTheKeyIsRefused() {
        assertFalse(guard.allows("GET", "/api/projects", headers("User-Agent", CHROME, "Origin", "https://evil.example",
                "Sec-Fetch-Site", "cross-site")));
        assertFalse(guard.allows("POST", "/api/projects/p/delete", headers("User-Agent", CHROME, "Origin", "https://evil.example")));
    }

    @Test
    void aWrongKeyIsRefused() {
        assertFalse(guard.allows("GET", "/api/projects", headers("Origin", "null", "X-Ontocode-Desktop-Key", "nope")));
    }

    @Test
    void aRebindingStyleSameOriginRequestWithoutTheKeyIsRefused() {
        assertFalse(guard.allows("GET", "/api/projects", headers("User-Agent", CHROME, "Sec-Fetch-Site", "same-origin")));
    }

    @Test
    void anOldBrowserThatSendsNeitherOriginNorFetchHeadersIsStillRefused() {
        assertFalse(guard.allows("GET", "/api/projects", headers("User-Agent", CHROME)));
    }

    @Test
    void serverToServerCallsAreAllowedWithoutTheKey() {
        assertTrue(guard.allows("GET", "/api/projects", headers("User-Agent", "Java-http-client/25")));
        assertTrue(guard.allows("POST", "/api/swrl/x", headers("User-Agent", "node")));
        assertTrue(guard.allows("GET", "/api/projects", headers()));
    }

    @Test
    void preflightsAndHealthChecksAreAlwaysAllowed() {
        assertTrue(guard.allows("OPTIONS", "/api/projects", headers("User-Agent", CHROME, "Origin", "https://evil.example")));
        assertTrue(guard.allows("GET", "/actuator/health", headers("User-Agent", CHROME, "Origin", "null")));
        assertFalse(guard.allows("GET", "/actuator/env", headers("User-Agent", CHROME, "Origin", "null")));
    }

    @Test
    void withoutAKeyConfiguredNothingIsBlocked() {
        DesktopBrowserGuard off = new DesktopBrowserGuard(" ");

        assertFalse(off.enabled());
        assertTrue(off.allows("GET", "/api/projects", headers("User-Agent", CHROME, "Origin", "https://evil.example")));
    }

    @Test
    void theKeyHeaderNameIsCaseInsensitive() {
        assertTrue(guard.allows("GET", "/api/projects", headers("User-Agent", CHROME, "x-ontocode-desktop-key", KEY)));
    }
}
