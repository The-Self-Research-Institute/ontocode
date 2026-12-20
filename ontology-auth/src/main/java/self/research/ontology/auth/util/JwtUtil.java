package self.research.ontology.auth.util;

import self.research.ontology.common.SessionJwt.Claims;
import self.research.ontology.common.SessionJwt;
import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.stereotype.Component;
import org.springframework.security.core.GrantedAuthority;

import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

@Component
public class JwtUtil {
    @org.springframework.beans.factory.annotation.Autowired
    private self.research.ontology.auth.service.AuthSessions sessions;



    @Value("${jwt.secret}")
    private String SECRET_KEY;

    @Value("${jwt.expiration}")
    private long EXPIRATION_TIME; // in milliseconds

    @PostConstruct
    public void validateSecrets() {
        if (SECRET_KEY == null || SECRET_KEY.isBlank()) {
            throw new IllegalStateException(
                "[SECURITY] jwt.secret (JWT_SECRET) must be set. " +
                "Generate one with: openssl rand -base64 48");
        }
        byte[] decoded;
        try {
            decoded = java.util.Base64.getDecoder().decode(SECRET_KEY);
        } catch (Exception e) {
            throw new IllegalStateException(
                "[SECURITY] jwt.secret is not valid Base64. " +
                "Generate one with: openssl rand -base64 48");
        }
        if (decoded.length < 32) {
            throw new IllegalStateException(
                "[SECURITY] jwt.secret must decode to at least 256 bits (32 bytes). " +
                "Current length: " + decoded.length + " bytes.");
        }
    }

    public String extractEmail(String token) {
        return extractClaim(token, Claims::getSubject);
    }

    /**
     * Extract the email (subject) from a token that may already be expired.
     * Used exclusively by the refresh endpoint so that a token expiring between
     * the last 60-second client-side check and the actual refresh call does not
     * produce a hard 401 and force the user out.
     */
    public String extractEmailAllowExpired(String token) {
        if (sessions != null) {
            throw new IllegalArgumentException("Refresh credential required");
        }
        return SessionJwt.refreshSubject(token, SECRET_KEY);
    }

    public Date extractExpiration(String token) {
        return extractClaim(token, Claims::getExpiration);
    }

    public <T> T extractClaim(String token, Function<Claims, T> claimsResolver) {
        final Claims claims = extractAllClaims(token);
        return claimsResolver.apply(claims);
    }

    private Claims extractAllClaims(String token) {
        return sessions != null ? sessions.verify(token, SECRET_KEY) : SessionJwt.verify(token, SessionJwt.key(SECRET_KEY));
    }

    private Boolean isTokenExpired(String token) {
        return extractExpiration(token).before(new Date());
    }

    public Object issuedProfile() {
        return sessions == null ? Map.of() : sessions.issuedProfile();
    }

    public String generateToken(UserDetails userDetails, String email) {
        return generateToken(userDetails, email, null);
    }

    public String generateToken(UserDetails userDetails, String email, String userId) {
        return generateToken(userDetails, email, userId, null);
    }

    public String generateToken(UserDetails userDetails, String email, String userId, String planName) {
        Map<String, Object> claims = new HashMap<>();
        List<String> roles = userDetails.getAuthorities().stream()
                .map(GrantedAuthority::getAuthority)
                .collect(Collectors.toList());
        claims.put("roles", roles);
        claims.put("email", email);
        claims.put("isAdmin", roles.contains("ROLE_ADMIN"));
        if (userId != null) {
            claims.put("userId", userId);
        }
        // Include plan so downstream services can enforce access without a DB call
        claims.put("plan", planName != null ? planName.toUpperCase() : "FREE");
        claims.put("username", userDetails.getUsername());
        return createToken(claims, email);
    }

    // Overloaded method for workspace-scoped tokens
    public String generateToken(String username, Map<String, Object> additionalClaims) {
        return createToken(additionalClaims, username);
    }

    private String createToken(Map<String, Object> claims, String subject) {
        if (sessions != null) {
            return sessions.issue(SECRET_KEY, claims, subject);
        }
        return SessionJwt.issue(SECRET_KEY, claims, subject, EXPIRATION_TIME);
    }

    public Boolean validateToken(String token, UserDetails userDetails) {
        final String email = extractEmail(token);
        // During transition, we check if the subject matches the UserDetails username (which will now be the email)
        return (email.equals(userDetails.getUsername()) && !isTokenExpired(token));
    }

}
