package self.research.ontology.auth.controller;

import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import self.research.ontology.auth.security.ClientIpResolver;
import self.research.ontology.auth.service.PlaygroundService;
import self.research.ontology.auth.service.PlaygroundService.InterestRequest;
import self.research.ontology.auth.service.PlaygroundService.Submission;

import java.net.URI;
import java.util.Map;

@RestController
@RequestMapping("/api/playground")
public class PlaygroundController {

    static final String COOKIE_NAME = "ontocode_pg_interest";
    static final String GUARD_HEADER = "X-Ontocode-Playground";

    private static final Logger log = LoggerFactory.getLogger(PlaygroundController.class);

    private final PlaygroundService service;

    public PlaygroundController(PlaygroundService service) {
        this.service = service;
    }

    @PostMapping("/visit")
    public ResponseEntity<Void> visit(HttpServletRequest request) {
        if (!sameOriginRequest(request)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }
        try {
            boolean counted = service.recordVisit(ClientIpResolver.resolve(request), request.getHeader("User-Agent"));
            return ResponseEntity.status(counted ? HttpStatus.NO_CONTENT : HttpStatus.TOO_MANY_REQUESTS).build();
        } catch (DataAccessException e) {
            log.warn("Playground visit not recorded: {}", e.getClass().getSimpleName());
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).build();
        }
    }

    @PostMapping(value = "/interest", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> interest(
            @RequestBody InterestRequest body,
            @CookieValue(name = COOKIE_NAME, required = false) String cookieId,
            HttpServletRequest request) {
        if (!sameOriginRequest(request)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", "forbidden"));
        }
        long started = System.nanoTime();
        Submission result;
        try {
            result = service.submitInterest(body, ClientIpResolver.resolve(request), cookieId);
        } catch (DataAccessException e) {
            log.warn("Playground interest not saved: {}", e.getClass().getSimpleName());
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of("error", "unavailable"));
        }
        log.info("Playground interest outcome={} ms={}", result.status(), (System.nanoTime() - started) / 1_000_000);
        return respond(result, request);
    }

    private ResponseEntity<Map<String, Object>> respond(Submission result, HttpServletRequest request) {
        return switch (result.status()) {
            case SAVED -> ResponseEntity.status(HttpStatus.CREATED)
                    .header(HttpHeaders.SET_COOKIE, cookie(result.newCookieId(), request).toString())
                    .body(Map.of("status", "saved", "canAddEmail", result.canAddEmail()));
            case ALREADY_SUBMITTED -> ResponseEntity.ok(Map.of("status", "already", "canAddEmail", result.canAddEmail()));
            case IGNORED -> ResponseEntity.status(HttpStatus.CREATED).body(Map.of("status", "saved", "canAddEmail", false));
            case CONSENT_REQUIRED -> error(HttpStatus.BAD_REQUEST, "consent_required");
            case INVALID_EMAIL -> error(HttpStatus.BAD_REQUEST, "invalid_email");
            case INVALID_NOTE -> error(HttpStatus.BAD_REQUEST, "invalid_note");
            case RATE_LIMITED -> error(HttpStatus.TOO_MANY_REQUESTS, "rate_limited");
            case LIST_FULL -> error(HttpStatus.SERVICE_UNAVAILABLE, "list_full");
        };
    }

    private ResponseCookie cookie(String id, HttpServletRequest request) {
        boolean secure = request.isSecure() || "https".equalsIgnoreCase(request.getHeader("X-Forwarded-Proto"));
        return ResponseCookie.from(COOKIE_NAME, id)
                .httpOnly(true)
                .secure(secure)
                .sameSite("Strict")
                .path("/api/playground")
                .maxAge(service.cookieMaxAgeSeconds())
                .build();
    }

    private static ResponseEntity<Map<String, Object>> error(HttpStatus status, String code) {
        return ResponseEntity.status(status).body(Map.of("error", code));
    }

    private static boolean sameOriginRequest(HttpServletRequest request) {
        if (!"1".equals(request.getHeader(GUARD_HEADER))) {
            return false;
        }
        String origin = request.getHeader(HttpHeaders.ORIGIN);
        if (origin == null) {
            return true;
        }
        String host = request.getHeader(HttpHeaders.HOST);
        try {
            return host != null && host.equalsIgnoreCase(URI.create(origin).getAuthority());
        } catch (IllegalArgumentException e) {
            return false;
        }
    }
}
