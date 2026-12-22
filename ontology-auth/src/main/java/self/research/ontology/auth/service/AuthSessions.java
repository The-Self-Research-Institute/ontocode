package self.research.ontology.auth.service;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import self.research.ontology.common.SessionJwt;
import self.research.ontology.common.db.LoginSessions;

import java.security.SecureRandom;
import java.time.Duration;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

@Service
public class AuthSessions {
    private static final String COOKIE = "__Host-ontocode-refresh";
    private static final String LOCAL = "ontocode-refresh-local";
    private static final String ROTATING = AuthSessions.class.getName() + ".rotating";
    private static final SecureRandom RANDOM = new SecureRandom();
    private final LoginSessions sessions;
    private final HttpServletRequest request;
    private final HttpServletResponse response;

    public AuthSessions(LoginSessions sessions, HttpServletRequest request, HttpServletResponse response) {
        this.sessions = sessions;
        this.request = request;
        this.response = response;
    }

    @Scheduled(fixedDelay = 600000)
    public void prune() {
        sessions.prune();
    }

    private boolean nativeClient() {
        return "vscode".equals(request.getHeader("X-Session-Client")) && request.getHeader("Origin") == null
                && request.getHeader("Sec-Fetch-Site") == null;
    }

    private boolean local() {
        String name = request.getServerName();
        return !request.isSecure() && ("localhost".equals(name) || "127.0.0.1".equals(name) || "::1".equals(name));
    }

    private void requireBrowser() {
        String site = request.getHeader("Sec-Fetch-Site");
        String origin = request.getHeader("Origin");
        if ((origin != null || "same-site".equals(site))
                && !self.research.ontology.common.BrowserOrigin.allowed(origin, request.getServerName())) {
            throw new IllegalArgumentException("Invalid session origin");
        }
        if (!"web".equals(request.getHeader("X-Session-Client")) || !("same-origin".equals(site) || "same-site".equals(site))) {
            throw new IllegalArgumentException("Invalid session request");
        }
    }

    public boolean validSessionClient() {
        try {
            validateIssuance();
            return true;
        } catch (IllegalArgumentException rejected) {
            return false;
        }
    }

    private void validateIssuance() {
        if (!nativeClient() && (request.getHeader("Origin") != null || request.getHeader("Sec-Fetch-Site") != null
                || request.getHeader("X-Session-Client") != null)) {
            requireBrowser();
        }
    }

    private String refreshCredential() {
        if (nativeClient()) {
            return request.getHeader("X-Session-Refresh");
        }
        requireBrowser();
        if (request.getCookies() != null) {
            for (Cookie cookie : request.getCookies()) {
                if (cookie.getName().equals(local() ? LOCAL : COOKIE)) {
                    return cookie.getValue();
                }
            }
        }
        return null;
    }

    private void deliver(String value) {
        if (nativeClient()) {
            if (!value.isEmpty()) {
                response.setHeader("X-Session-Refresh", value);
            }
            return;
        }
        if (request.getHeader("X-Session-Client") == null) {
            return;
        }
        response.addHeader(HttpHeaders.SET_COOKIE, ResponseCookie.from(local() ? LOCAL : COOKIE, value)
                .httpOnly(true).secure(!local()).sameSite("Strict").path("/")
                .maxAge(value.isEmpty() ? Duration.ZERO : Duration.ofHours(24)).build().toString());
    }

    public Map<String, Object> beginRefresh() {
        Map<String, Object> profile = sessions.refresh(refreshCredential());
        String expected = request.getHeader("X-Session-Subject");
        if (expected != null && !expected.equals(profile.get("sessionSubject"))) {
            throw new IllegalArgumentException("Session changed");
        }
        request.setAttribute(ROTATING, profile);
        return profile;
    }

    public Object issuedProfile() {
        return request.getAttribute("issuedProfile");
    }

    public void logout(String secret) {
        String credential = refreshCredential();
        if (credential != null) {
            String expected = request.getHeader("X-Session-Subject");
            if (expected != null && !expected.equals(sessions.refresh(credential).get("sessionSubject"))) {
                throw new IllegalArgumentException("Session changed");
            }
            sessions.revoke(credential);
        }
        String header = request.getHeader("Authorization");
        if (header != null && header.startsWith("Bearer ")) {
            try {
                var claims = SessionJwt.verify(header.substring(7), SessionJwt.key(secret));
                sessions.revokeAccess(claims.getSubject(), claims.get("sid", String.class));
            } catch (IllegalArgumentException invalid) {
                response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
            }
        }
        deliver("");
    }

    public SessionJwt.Claims verify(String token, String secret) {
        return SessionJwt.verify(token, SessionJwt.key(secret)).resolve(sessions::access);
    }

    public String issue(String secret, Map<String, Object> claims, String email) {
        Map<String, Object> profile = new HashMap<>(claims);
        profile.put("sub", email);
        profile.put("email", email);
        String user = (String) profile.get("userId");
        if (user == null || user.isBlank()) {
            throw new IllegalArgumentException("Missing account");
        }
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        UUID sid = UUID.randomUUID();
        Object rotating = request.getAttribute(ROTATING);
        UUID subject;
        String path = request.getRequestURI();
        if (rotating instanceof Map<?, ?> previous) {
            if (!user.equals(previous.get("userId"))) {
                throw new IllegalArgumentException("Session changed");
            }
            subject = UUID.fromString((String) previous.get("sessionSubject"));
            String next = randomCredential();
            sessions.rotate(subject, UUID.fromString((String) previous.get("sid")), sid, refreshCredential(), next, profile);
            deliver(next);
        } else if (path.endsWith("/login") || path.endsWith("/verify") || path.endsWith("/verify-email")) {
            validateIssuance();
            subject = UUID.randomUUID();
            String next = randomCredential();
            sessions.create(subject, sid, next, profile);
            deliver(next);
        } else {
            String bearer = request.getHeader("Authorization");
            if (bearer == null || !bearer.startsWith("Bearer ")) {
                throw new IllegalArgumentException("Session required");
            }
            var current = verify(bearer.substring(7), secret);
            if (!user.equals(current.get("userId"))) {
                throw new IllegalArgumentException("Session changed");
            }
            subject = UUID.fromString(current.get("sessionSubject", String.class));
            sessions.switchProfile(subject, UUID.fromString(current.get("sid", String.class)), sid, profile);
        }
        Map<String, Object> issued = new HashMap<>(profile);
        issued.put("sessionSubject", subject.toString());
        request.setAttribute("issuedProfile", issued);
        return SessionJwt.issue(secret, Map.of("sid", sid.toString()), subject.toString(), 900000L);
    }

    private static String randomCredential() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }
}
