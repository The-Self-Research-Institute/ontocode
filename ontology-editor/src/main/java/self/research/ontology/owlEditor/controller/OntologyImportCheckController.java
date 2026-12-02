package self.research.ontology.owlEditor.controller;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import self.research.ontology.owlEditor.config.CallerIdentity;
import self.research.ontology.owlEditor.service.AssistantProviderRateLimiter;
import self.research.ontology.owlEditor.service.ImportAddressCheck;

import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/ontology/metadata")
public class OntologyImportCheckController {

    private final ImportAddressCheck checks;

    public OntologyImportCheckController(ImportAddressCheck checks) {
        this.checks = checks;
    }

    @PostMapping("/{projectId}/imports/check")
    public ResponseEntity<Map<String, Object>> check(@PathVariable String projectId,
                                                     @RequestBody(required = false) Map<String, String> body,
                                                     HttpServletRequest request) {
        AssistantProviderRateLimiter.Decision decision = checks.admit(callerKey(request));
        if (!decision.allowed()) {
            Map<String, Object> busy = new LinkedHashMap<>();
            busy.put("status", "rate_limited");
            busy.put("tone", "warn");
            busy.put("message", "Too many checks in a short time. Try again in "
                    + decision.retryAfterSeconds() + " seconds.");
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                    .header(HttpHeaders.RETRY_AFTER, Long.toString(decision.retryAfterSeconds()))
                    .body(busy);
        }
        return ResponseEntity.ok(checks.check(body == null ? null : body.get("importIri")));
    }

    private static String callerKey(HttpServletRequest request) {
        CallerIdentity caller = CallerIdentity.of(request);
        if (caller.userId() != null && !caller.userId().isBlank()) {
            return "user:" + caller.userId();
        }
        if (caller.email() != null && !caller.email().isBlank()) {
            return "email:" + caller.email();
        }
        return "address:" + request.getRemoteAddr();
    }
}
