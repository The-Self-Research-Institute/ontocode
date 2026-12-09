package self.research.ontology.owlEditor.controller;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import self.research.ontology.owlEditor.config.CallerIdentity;
import self.research.ontology.owlEditor.config.EditorApiAuthInterceptor;
import self.research.ontology.owlEditor.service.HealthBatchQueue;
import self.research.ontology.owlEditor.service.ProjectAuthorization;

import java.util.List;
import java.util.Map;
import java.util.Optional;

@RestController
@RequestMapping("/api/ontology/health-report/batch")
@CrossOrigin(originPatterns = "*")
public class HealthBatchController {
    private static final String DESKTOP_USER = "desktop";
    private final HealthBatchQueue queue;
    private final ProjectAuthorization authorization;

    public HealthBatchController(HealthBatchQueue queue, ProjectAuthorization authorization) {
        this.queue = queue;
        this.authorization = authorization;
    }

    @PostMapping
    public ResponseEntity<?> start(@RequestBody(required = false) StartBatch body, HttpServletRequest request) {
        var caller = caller(request);
        if (caller.isEmpty()) return refusal(request);
        List<String> ids = body == null || body.projectIds() == null ? List.of() : body.projectIds();
        var progress = queue.start(userKey(caller.get()), ids,
                project -> authorization.noAccessTo(caller.get(), project).isEmpty(), body == null ? null : body.checks());
        return ResponseEntity.accepted().cacheControl(CacheControl.noStore()).body(progress);
    }

    @GetMapping("/checks")
    public ResponseEntity<?> checks(HttpServletRequest request) {
        if (caller(request).isEmpty()) return refusal(request);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(Map.of("checks", queue.availableChecks()));
    }

    @GetMapping
    public ResponseEntity<?> progress(HttpServletRequest request) {
        var caller = caller(request);
        if (caller.isEmpty()) return refusal(request);
        return answer(queue.current(userKey(caller.get())));
    }

    @DeleteMapping
    public ResponseEntity<?> stop(HttpServletRequest request) {
        var caller = caller(request);
        if (caller.isEmpty()) return refusal(request);
        return answer(queue.stop(userKey(caller.get())));
    }

    @ExceptionHandler(HealthBatchQueue.BatchError.class)
    public ResponseEntity<Map<String, String>> batchError(HealthBatchQueue.BatchError e) {
        return ResponseEntity.status(e.httpStatus()).cacheControl(CacheControl.noStore())
                .body(Map.of("code", e.code(), "message", e.getMessage()));
    }

    private Optional<CallerIdentity> caller(HttpServletRequest request) {
        var caller = identity(request);
        if (authorization.unauthenticated(caller).isPresent() || remoteDesktop(request)) return Optional.empty();
        return Optional.of(caller);
    }

    private ResponseEntity<?> refusal(HttpServletRequest request) {
        if (remoteDesktop(request)) return ResponseEntity.status(403).build();
        var denial = authorization.unauthenticated(identity(request));
        if (denial.isPresent()) return denial.get().toResponse();
        return ResponseEntity.status(403).build();
    }

    private static CallerIdentity identity(HttpServletRequest request) {
        return new CallerIdentity(
                (String) request.getAttribute(EditorApiAuthInterceptor.VERIFIED_USER_ID_ATTRIBUTE),
                (String) request.getAttribute(EditorApiAuthInterceptor.VERIFIED_EMAIL_ATTRIBUTE));
    }

    private boolean remoteDesktop(HttpServletRequest request) {
        return authorization.isDesktopMode()
                && !List.of("127.0.0.1", "::1", "0:0:0:0:0:0:0:1").contains(request.getRemoteAddr());
    }

    private static String userKey(CallerIdentity caller) {
        return caller.userId() == null ? DESKTOP_USER : caller.userId();
    }

    private static ResponseEntity<?> answer(Optional<HealthBatchQueue.Progress> progress) {
        return progress.<ResponseEntity<?>>map(found -> ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(found))
                .orElseGet(() -> ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build());
    }

    public record StartBatch(List<String> projectIds, List<String> checks) {
    }
}
