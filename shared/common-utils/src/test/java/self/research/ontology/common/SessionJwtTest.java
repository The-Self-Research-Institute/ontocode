package self.research.ontology.common;

import com.auth0.jwt.JWT;
import com.auth0.jwt.algorithms.Algorithm;
import org.junit.jupiter.api.Test;
import javax.crypto.SecretKey;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class SessionJwtTest {
    private static final Instant NOW = Instant.parse("2026-12-17T00:00:00Z");
    private final String secret = randomSecret(48);
    private final SecretKey key = SessionJwt.key(secret);
    private final Algorithm algorithm = Algorithm.HMAC256(key.getEncoded());

    private static String randomSecret(int size) {
        byte[] bytes = new byte[size];
        new SecureRandom().nextBytes(bytes);
        return Base64.getEncoder().encodeToString(bytes);
    }

    private SessionJwt.Claims verify(String token, Instant at, Duration grace) {
        return SessionJwt.verify(token, key, Clock.fixed(at, ZoneOffset.UTC), grace);
    }

    @Test
    void preservesClaimsAndKeyLengths() {
        for (int size : List.of(32, 48, 64)) {
            String value = randomSecret(size);
            String token = SessionJwt.issue(value, Map.of("roles", List.of("ROLE_USER"),
                    "userId", "u", "plan", "PRO", "isAdmin", false, "workspaceId", "w"), "Δ", 60000);
            var claims = SessionJwt.verify(token, SessionJwt.key(value));
            assertEquals("Δ", claims.getSubject());
            assertEquals(List.of("ROLE_USER"), claims.get("roles"));
            assertEquals("u", claims.get("userId"));
            assertEquals("PRO", claims.get("plan"));
            assertEquals(false, claims.get("isAdmin", Boolean.class));
            assertEquals("w", claims.get("workspaceId", String.class));
            assertNull(claims.get("missing"));
            assertFalse(claims.toString().contains(token));
        }
        assertThrows(IllegalArgumentException.class, () -> SessionJwt.key(randomSecret(31)));
        assertThrows(IllegalArgumentException.class, () -> SessionJwt.key("bad!"));
    }

    @Test
    void exactExpiryAndRefreshBoundary() {
        var token = JWT.create().withSubject("owner").withExpiresAt(NOW).sign(algorithm);
        Duration day = Duration.ofHours(24);
        assertEquals("owner", verify(token, NOW, Duration.ZERO).getSubject());
        assertThrows(IllegalArgumentException.class, () -> verify(token, NOW.plusMillis(1), Duration.ZERO));
        assertEquals("owner", verify(token, NOW.plus(day), day).getSubject());
        assertThrows(IllegalArgumentException.class, () -> verify(token, NOW.plus(day).plusMillis(1), day));
        var future = JWT.create().withSubject("owner").withNotBefore(NOW.plusSeconds(1))
                .withExpiresAt(NOW.plusSeconds(60)).sign(algorithm);
        assertThrows(IllegalArgumentException.class, () -> verify(future, NOW, day));
    }

    @Test
    void rejectsUntrustedInputsWithoutLeakingValues() {
        String valid = JWT.create().withSubject("private-marker").withExpiresAt(Instant.now().plusSeconds(60)).sign(algorithm);
        for (String token : List.of(valid + "x", valid + "=", "x.y.z.a.b", "x".repeat(16385),
                JWT.create().withSubject("private-marker").sign(Algorithm.none()),
                JWT.create().withSubject("private-marker").sign(Algorithm.HMAC384(key.getEncoded())),
                JWT.create().withSubject("private-marker").sign(Algorithm.HMAC256(randomSecret(32))),
                JWT.create().withHeader(Map.of("zip", "DEF")).sign(algorithm),
                JWT.create().withHeader(Map.of("crit", List.of("unknown"))).sign(algorithm))) {
            var error = assertThrows(IllegalArgumentException.class, () -> SessionJwt.verify(token, key));
            assertEquals("Invalid or expired token", error.getMessage());
            assertNull(error.getCause());
            assertThrows(IllegalArgumentException.class, () -> SessionJwt.refreshSubject(token, secret));
        }
    }
}
