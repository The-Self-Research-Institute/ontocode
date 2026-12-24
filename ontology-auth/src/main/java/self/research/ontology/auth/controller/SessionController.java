package self.research.ontology.auth.controller;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;
import self.research.ontology.auth.service.AuthSessions;

@RestController
public class SessionController {
    private final AuthSessions sessions;
    private final String secret;

    public SessionController(AuthSessions sessions, @Value("${jwt.secret}") String secret) {
        this.sessions = sessions;
        this.secret = secret;
    }

    @GetMapping("/api/auth/csrf")
    public ResponseEntity<?> csrf(HttpServletRequest request, org.springframework.security.web.csrf.CsrfToken token) {
        String origin = request.getHeader("Origin");
        if (!"web".equals(request.getHeader("X-Session-Client"))
                || (origin != null && !self.research.ontology.common.BrowserOrigin.allowed(origin, request.getServerName()))) {
            return ResponseEntity.status(403).build();
        }
        return ResponseEntity.ok().header("Cache-Control", "no-store").body(java.util.Map.of("token", token.getToken()));
    }

    @GetMapping("/api/auth/session")
    public ResponseEntity<?> profile(HttpServletRequest request) {
        String value = request.getHeader("Authorization");
        if (value == null || !value.startsWith("Bearer ")) {
            return ResponseEntity.status(401).build();
        }
        try {
            return ResponseEntity.ok().header("Cache-Control", "no-store")
                    .body(sessions.verify(value.substring(7), secret).profile());
        } catch (IllegalArgumentException rejected) {
            return ResponseEntity.status(401).build();
        }
    }

    @PostMapping("/api/auth/logout")
    public ResponseEntity<Void> logout() {
        try {
            sessions.logout(secret);
            return ResponseEntity.noContent().build();
        } catch (IllegalArgumentException rejected) {
            return ResponseEntity.status(403).build();
        }
    }
}
