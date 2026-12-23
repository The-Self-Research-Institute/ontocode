package self.research.ontology.owlEditor.controller;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import self.research.ontology.owlEditor.config.CallerIdentity;
import self.research.ontology.owlEditor.config.EditorApiAuthInterceptor;
import self.research.ontology.owlEditor.service.AccessDeniedApiException;
import self.research.ontology.owlEditor.service.AccessDenial;
import self.research.ontology.owlEditor.service.BusyException;
import self.research.ontology.owlEditor.service.HealthReportService;
import self.research.ontology.owlEditor.service.HealthLabelGuard;
import self.research.ontology.owlEditor.service.HealthShaclReportService;
import self.research.ontology.owlEditor.service.ProjectAuthorization;

@RestController
@RequestMapping("/api/ontology/{projectId}/health-report")
@CrossOrigin(originPatterns = "*")
public class HealthReportController {

    private final HealthReportService reports;
    private final ProjectAuthorization authorization;
    private final HealthLabelGuard labels;
    private final HealthShaclReportService shaclReports;

    public HealthReportController(HealthReportService reports, ProjectAuthorization authorization, HealthLabelGuard labels,
                                  HealthShaclReportService shaclReports) {
        this.reports = reports;
        this.authorization = authorization;
        this.labels = labels;
        this.shaclReports = shaclReports;
    }

    @PostMapping
    public ResponseEntity<?> start(@PathVariable String projectId, HttpServletRequest request,
                                   @RequestBody(required = false) StartRequest options,
                                   @RequestParam(defaultValue = "SAVED") HealthReportService.Scope scope,
                                   @RequestParam(required = false) String prId) {
        var caller = authorize(request, projectId);
        boolean retry = options != null && options.retryFailed();
        var checks = options == null ? null : options.checks();
        return respond(projectId, scope == HealthReportService.Scope.SAVED
                ? reports.start(projectId, caller.userId(), retry, checks)
                : reports.startScoped(projectId, caller.userId(), scope, prId, retry, checks), false);
    }

    @PostMapping("/{reportId}/stop")
    public ResponseEntity<?> stop(@PathVariable String projectId, @PathVariable String reportId,
                                  @RequestParam(defaultValue = "SAVED") HealthReportService.Scope scope,
                                  @RequestParam(required = false) String prId, HttpServletRequest request) {
        var caller = authorize(request, projectId);
        return respond(projectId, reports.stop(projectId, caller.userId(), scope, prId, reportId), true);
    }

    @PostMapping(consumes = MediaType.APPLICATION_FORM_URLENCODED_VALUE)
    public ResponseEntity<?> startFromForm(@PathVariable String projectId, HttpServletRequest request,
                                           @RequestParam(defaultValue = "SAVED") HealthReportService.Scope scope,
                                           @RequestParam(required = false) String prId) {
        return start(projectId, request, null, scope, prId);
    }

    @GetMapping("/latest")
    public ResponseEntity<?> latest(@PathVariable String projectId, HttpServletRequest request,
                                    @RequestParam(defaultValue = "SAVED") HealthReportService.Scope scope,
                                    @RequestParam(required = false) String prId) {
        var caller = authorize(request, projectId);
        return respond(projectId, scope == HealthReportService.Scope.SAVED ? reports.latest(projectId)
                : reports.latestScoped(projectId, caller.userId(), scope, prId), true);
    }

    @GetMapping("/{reportId}")
    public ResponseEntity<?> read(@PathVariable String projectId, @PathVariable String reportId,
                                  @RequestParam(required = false) String cursor,
                                  @RequestParam(defaultValue = "50") int limit,
                                  @RequestParam(required = false) HealthReportService.Severity severity,
                                  @RequestParam(required = false) String code,
                                  @RequestParam(defaultValue = "SAVED") HealthReportService.Scope scope,
                                  @RequestParam(required = false) String prId, HttpServletRequest request) {
        var caller = authorize(request, projectId);
        return respond(projectId, scope == HealthReportService.Scope.SAVED ? reports.read(projectId, reportId, cursor, limit, severity, code)
                : reports.readScoped(projectId, caller.userId(), scope, prId, reportId, cursor, limit, severity, code), false);
    }

    @GetMapping("/{reportId}/ids")
    public ResponseEntity<?> ids(@PathVariable String projectId, @PathVariable String reportId,
                                 @RequestParam(defaultValue = "SAVED") HealthReportService.Scope scope,
                                 @RequestParam(required = false) String prId, HttpServletRequest request) {
        var caller = authorize(request, projectId);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(reports.ids(projectId, caller.userId(), scope, prId, reportId));
    }

    @GetMapping("/{reportId}/shacl")
    public ResponseEntity<?> shacl(@PathVariable String projectId, @PathVariable String reportId,
                                   @RequestParam(defaultValue = "SAVED") HealthReportService.Scope scope,
                                   @RequestParam(required = false) String prId,
                                   @RequestParam(defaultValue = "ttl") String format, HttpServletRequest request) {
        var caller = authorize(request, projectId);
        if ("csv".equals(format)) {
            return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                    .body(new CsvReport("health-report-" + reportId + ".csv",
                            shaclReports.csv(projectId, caller.userId(), scope, prId, reportId)));
        }
        if (!"ttl".equals(format)) {
            return ResponseEntity.badRequest().cacheControl(CacheControl.noStore())
                    .body(new ErrorBody("BAD_FORMAT", "INVALID", "The format must be csv or ttl.", null));
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(new ShaclReport("shacl-report-" + reportId + ".ttl",
                        shaclReports.turtle(projectId, caller.userId(), scope, prId, reportId)));
    }

    @GetMapping("/working-copy")
    public ResponseEntity<?> workingCopy(@PathVariable String projectId, HttpServletRequest request) {
        authorize(request, projectId);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(reports.workingCopy(projectId));
    }

    private CallerIdentity authorize(HttpServletRequest request, String projectId) {
        var caller = new CallerIdentity(
                (String) request.getAttribute(EditorApiAuthInterceptor.VERIFIED_USER_ID_ATTRIBUTE),
                (String) request.getAttribute(EditorApiAuthInterceptor.VERIFIED_EMAIL_ATTRIBUTE));
        if (authorization.isDesktopMode() && !caller.signedIn()) {
            String remote = request.getRemoteAddr();
            if (!"127.0.0.1".equals(remote) && !"0:0:0:0:0:0:0:1".equals(remote) && !"::1".equals(remote)) {
                throw new AccessDeniedApiException(AccessDenial.unauthenticated());
            }
        }
        authorization.noAccessTo(caller, projectId).ifPresent(denial -> {
            throw new AccessDeniedApiException(denial);
        });
        return caller;
    }

    private ResponseEntity<HealthReportService.Page> respond(String projectId, HealthReportService.Page page, boolean lookup) {
        if (authorization.isDesktopMode()) page = labels.suppressUnsavedFixes(projectId, page);
        var response = ResponseEntity.status(page.retryAfterSeconds() != null && !lookup ? 202 : 200);
        if (page.retryAfterSeconds() != null) {
            response.header(HttpHeaders.RETRY_AFTER, page.retryAfterSeconds().toString());
        }
        return response.cacheControl(CacheControl.noStore()).body(page);
    }

    @ExceptionHandler(AccessDeniedApiException.class)
    public ResponseEntity<java.util.Map<String, Object>> accessDenied(AccessDeniedApiException e) {
        return e.denial().toResponse();
    }

    @ExceptionHandler(HealthReportService.ReportError.class)
    public ResponseEntity<ErrorBody> reportError(HealthReportService.ReportError e) {
        return error(e.httpStatus(), e.code(), e.status(), e.getMessage(), e.retryAfterSeconds());
    }

    @ExceptionHandler(BusyException.class)
    public ResponseEntity<ErrorBody> busy(BusyException e) {
        return error(429, "HEALTH_REPORT_BUSY", "BUSY", "The health check is busy. Try again shortly.",
                (int) Math.max(1, e.retryAfterSeconds()));
    }

    private static ResponseEntity<ErrorBody> error(int httpStatus, String code, String status,
                                                  String message, Integer retryAfterSeconds) {
        var response = ResponseEntity.status(httpStatus);
        if (retryAfterSeconds != null) {
            response.header(HttpHeaders.RETRY_AFTER, retryAfterSeconds.toString());
        }
        return response.cacheControl(CacheControl.noStore()).body(new ErrorBody(code, status, message, retryAfterSeconds));
    }

    public record ShaclReport(String filename, String turtle) {
    }

    public record CsvReport(String filename, String csv) {
    }

    public record StartRequest(boolean retryFailed, java.util.List<String> checks) {
    }

    public record ErrorBody(String code, String status, String message, Integer retryAfterSeconds) {
    }
}

