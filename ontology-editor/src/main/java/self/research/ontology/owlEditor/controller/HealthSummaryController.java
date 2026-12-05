package self.research.ontology.owlEditor.controller;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import self.research.ontology.owlEditor.config.CallerIdentity;
import self.research.ontology.owlEditor.config.EditorApiAuthInterceptor;
import self.research.ontology.owlEditor.service.HealthReportService;
import self.research.ontology.owlEditor.service.ProjectAuthorization;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/ontology/health-report")
@CrossOrigin(originPatterns = "*")
public class HealthSummaryController {
    private final HealthReportService reports;
    private final ProjectAuthorization authorization;

    public HealthSummaryController(HealthReportService reports, ProjectAuthorization authorization) {
        this.reports = reports;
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
        var hits = new ArrayList<Summary>();
        for (var project : reports.retainedSavedProjects(ids)) {
            if (authorization.noAccessTo(caller, project).isPresent()) continue;
            try {
                var page = reports.latest(project);
                hits.add(new Summary(project, page.reportId(), page.status(), page.revision(),
                        count(page, HealthReportService.Severity.WARNING), count(page, HealthReportService.Severity.INFO),
                        count(page, HealthReportService.Severity.ERROR),
                        page.status() == HealthReportService.Status.COMPLETE, page.checkedAt()));
            } catch (HealthReportService.ReportError e) {
                if (e.httpStatus() != 404) throw e;
            }
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(Map.of("summaries", hits));
    }

    private static Integer count(HealthReportService.Page page, HealthReportService.Severity severity) {
        var total = page.totalsBySeverity().get(severity);
        return total == null ? null : total.count();
    }

    record Summary(String projectId, String reportId, HealthReportService.Status status, String revision,
                   Integer warnings, Integer info, Integer errors, boolean exact, Instant checkedAt) {}
}
