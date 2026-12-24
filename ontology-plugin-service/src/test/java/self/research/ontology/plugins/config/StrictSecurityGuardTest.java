package self.research.ontology.plugins.config;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;

class StrictSecurityGuardTest {

    @Test
    void strictModeRefusesToStartWithTheseSettings1() {
        assertThrows(IllegalStateException.class, () -> new StrictSecurityGuard(true, false, "", "custom-token"));
    }

    @Test
    void strictModeRefusesToStartWithTheseSettings2() {
        assertThrows(IllegalStateException.class, () -> new StrictSecurityGuard(true, false, "secret", "ontocode-internal"));
    }

    @Test
    void strictModeStartsWhenEverythingIsConfigured() {
        assertDoesNotThrow(() -> new StrictSecurityGuard(true, false, "secret", "custom-token"));
    }

    @Test
    void thePublicDefaultTokenIsRefusedEvenWithoutStrictMode() {
        assertThrows(IllegalStateException.class, () -> new StrictSecurityGuard(false, false, "", "ontocode-internal"));
    }

    @Test
    void theDesktopAppAlsoNeedsARealToken() {
        assertThrows(IllegalStateException.class, () -> new StrictSecurityGuard(true, true, "", "ontocode-internal"));
    }

    @Test
    void aRealTokenStartsWithoutStrictMode() {
        assertDoesNotThrow(() -> new StrictSecurityGuard(false, false, "", "custom-token"));
    }

    @Test
    void aRealTokenStartsTheDesktopApp() {
        assertDoesNotThrow(() -> new StrictSecurityGuard(true, true, "", "custom-token"));
    }
}
