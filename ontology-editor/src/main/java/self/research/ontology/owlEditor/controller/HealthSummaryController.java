package self.research.ontology.owlEditor.controller;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import self.research.ontology.owlEditor.config.CallerIdentity;
import self.research.ontology.owlEditor.config.EditorApiAuthInterceptor;
import self.research.ontology.owlEditor.service.HealthSavedSummaries;
import self.research.ontology.owlEditor.service.ProjectAuthorization;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/ontology/health-report")
@CrossOrigin(originPatterns = "*")
public class HealthSummaryController {
    private final HealthSavedSummaries summaries;
    private final ProjectAuthorization authorization;

    public HealthSummaryController(HealthSavedSummaries summaries, ProjectAuthorization authorization) {
        this.summaries = summaries;
        this.authorization = authorization;
    }

    @GetMapping("/summaries")
    public ResponseEntity<?> summaries(@RequestParam List<String> projectIds, HttpServletRequest request) {
        var caller = new CallerIdentity(
                (String) request.getAttribute(EditorApiAuthInterceptor.VERIFIED_USER_ID_ATTRIBUTE),
                (String) request.getAttribute(EditorApiAuthInterceptor.VERIFIED_EMAIL_ATTRIBUTE));
        var denied = authorization.unauthenticated(caller);
        if (denied.isPresent()) return denied.get().toResponse();
        if (authorization.isDesktopMode() && !List.of("127.0.0.1", "::1", "0:0:0:0:0:0:0:1").contains(request.getRemoteAddr())) {
            return ResponseEntity.status(403).build();
        }
        var ids = new LinkedHashSet<>(projectIds);
        if (ids.size() > 50) {
            return ResponseEntity.badRequest().body(Map.of("code", "TOO_MANY_PROJECTS", "message", "Use up to 50 projects."));
        }
        var hits = new ArrayList<HealthSavedSummaries.Summary>();
        for (var project : summaries.candidates(ids)) {
            if (authorization.noAccessTo(caller, project).isPresent()) continue;
            summaries.latest(project).ifPresent(hits::add);
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(Map.of("summaries", hits));
    }
}
