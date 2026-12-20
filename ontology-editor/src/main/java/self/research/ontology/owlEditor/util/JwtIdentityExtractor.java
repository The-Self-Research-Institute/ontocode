package self.research.ontology.owlEditor.util;

import self.research.ontology.common.SessionJwt.Claims;
import self.research.ontology.common.SessionJwt;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import lombok.extern.slf4j.Slf4j;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Base64;
import java.util.Map;
import java.util.Optional;

@Slf4j
public final class JwtIdentityExtractor {

    private static final ObjectMapper MAPPER = new ObjectMapper();
    public static final String DESKTOP_LAUNCH_KEY_HEADER = "X-Ontocode-Desktop-Key";
    public static final String DESKTOP_USER = "desktop-user-local";

    private static volatile SecretKey signatureKey;
    private static volatile self.research.ontology.common.db.LoginSessions sessions;

    public static void useSessions(self.research.ontology.common.db.LoginSessions store) {
        sessions = store;
    }

    public static Claims verifiedClaims(String token, SecretKey key) {
        Claims claims = SessionJwt.verify(token, key);
        var store = sessions;
        return store == null ? claims : claims.resolve(store::access);
    }

    public static Map<String, Object> sessionProfile(String token) {
        if (sessions == null) {
            return null;
        }
        return verifiedClaims(token, signatureKey).profile();
    }

    private static volatile byte[] desktopLaunchKey;

    private JwtIdentityExtractor() {
    }

    public static void requireSignature(SecretKey key) {
        sessions = null;
        signatureKey = key;
    }

    public static boolean signatureRequired() {
        return signatureKey != null;
    }

    public static void trustDesktopLaunchKey(String key) {
        desktopLaunchKey = key == null || key.isBlank() ? null : key.getBytes(StandardCharsets.UTF_8);
    }

    public static Optional<String> extractEmail(HttpServletRequest request) {
        String authHeader = request.getHeader("Authorization");
        if (authHeader == null || !authHeader.startsWith("Bearer ")) {
            return desktopUser(request);
        }
        String token = authHeader.substring(7).trim();
        SecretKey key = signatureKey;
        return key != null ? verifiedEmail(token, key) : unverifiedEmail(token);
    }

    private static Optional<String> desktopUser(HttpServletRequest request) {
        byte[] expected = desktopLaunchKey;
        String presented = request.getHeader(DESKTOP_LAUNCH_KEY_HEADER);
        if (expected == null || presented == null) {
            return Optional.empty();
        }
        return MessageDigest.isEqual(expected, presented.getBytes(StandardCharsets.UTF_8))
                ? Optional.of(DESKTOP_USER)
                : Optional.empty();
    }

    private static Optional<String> verifiedEmail(String token, SecretKey key) {
        try {
            Claims claims = verifiedClaims(token, key);
            Object email = claims.get("email");
            String identity = email != null ? email.toString() : claims.getSubject();
            return identity == null || identity.isBlank() ? Optional.empty() : Optional.of(identity);
        } catch (Exception e) {
            log.warn("[Assistant] Rejected a bearer token that failed signature verification: {}", e.getClass().getSimpleName());
            return Optional.empty();
        }
    }

    private static Optional<String> unverifiedEmail(String token) {
        try {
            String[] parts = token.split("\\.");
            if (parts.length < 2) {
                return Optional.empty();
            }
            String payload = new String(Base64.getUrlDecoder().decode(parts[1]));
            @SuppressWarnings("unchecked")
            Map<String, Object> claims = MAPPER.readValue(payload, Map.class);
            Object email = claims.get("email");
            return email != null ? Optional.of(email.toString()) : Optional.empty();
        } catch (Exception e) {
            log.warn("[Assistant] Failed to decode JWT for identity extraction");
            return Optional.empty();
        }
    }

    public static Optional<String> extractUserId(HttpServletRequest request) {
        String authHeader = request.getHeader("Authorization");
        if (authHeader == null || !authHeader.startsWith("Bearer ")) {
            return desktopUser(request);
        }
        String token = authHeader.substring(7).trim();
        SecretKey key = signatureKey;
        return key != null ? verifiedUserId(token, key) : unverifiedUserId(token);
    }

    private static Optional<String> verifiedUserId(String token, SecretKey key) {
        try {
            Claims claims = verifiedClaims(token, key);
            Object userId = claims.get("userId");
            String identity = userId != null ? userId.toString() : null;
            return identity == null || identity.isBlank() ? Optional.empty() : Optional.of(identity);
        } catch (Exception e) {
            log.warn("[Assistant] Rejected a bearer token that failed signature verification: {}", e.getClass().getSimpleName());
            return Optional.empty();
        }
    }

    private static Optional<String> unverifiedUserId(String token) {
        try {
            String[] parts = token.split("\\.");
            if (parts.length < 2) {
                return Optional.empty();
            }
            String payload = new String(Base64.getUrlDecoder().decode(parts[1]));
            @SuppressWarnings("unchecked")
            Map<String, Object> claims = MAPPER.readValue(payload, Map.class);
            Object userId = claims.get("userId");
            return userId != null ? Optional.of(userId.toString()) : Optional.empty();
        } catch (Exception e) {
            log.warn("[Assistant] Failed to decode JWT for identity extraction");
            return Optional.empty();
        }
    }
}
