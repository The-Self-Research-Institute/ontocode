package self.research.ontology.owlEditor.controller;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import self.research.ontology.owlEditor.config.CallerIdentity;
import self.research.ontology.owlEditor.config.EditorApiAuthInterceptor;
import self.research.ontology.owlEditor.service.HealthLabelGuard;
import self.research.ontology.owlEditor.service.HealthReportService;
import self.research.ontology.owlEditor.service.OntologyMutationService.MutationOp;
import self.research.ontology.owlEditor.service.ProjectAuthorization;
import self.research.ontology.owlEditor.service.ProjectWriteLockRegistry;
import self.research.ontology.owlEditor.service.SparqlQueryContext;
import self.research.ontology.owlEditor.service.WorkspaceOwnershipService;

import java.util.IllformedLocaleException;
import java.util.List;
import java.util.Locale;
import java.util.Map;

@RestController
@RequestMapping("/api/ontology/{projectId}/health-report")
@CrossOrigin(originPatterns = "*")
public class HealthReportFixController {

    private final HealthReportService reports;
    private final ProjectAuthorization authorization;
    private final WorkspaceOwnershipService ownership;
    private final ProjectWriteLockRegistry locks;
    private final HealthLabelGuard labels;
    private final OntologyCrudController mutations;

    public HealthReportFixController(HealthReportService reports, ProjectAuthorization authorization,
                                     WorkspaceOwnershipService ownership, ProjectWriteLockRegistry locks,
                                     HealthLabelGuard labels, OntologyCrudController mutations) {
        this.reports = reports;
        this.authorization = authorization;
        this.ownership = ownership;
        this.locks = locks;
        this.labels = labels;
        this.mutations = mutations;
    }

    @PostMapping("/{reportId}/issues/{issueId}/fix")
    public ResponseEntity<?> fix(@PathVariable String projectId, @PathVariable String reportId,
                                 @PathVariable String issueId, @RequestBody LabelInput input,
                                 @RequestParam(defaultValue = "false") boolean draft,
                                 HttpServletRequest request) {
        var caller = new CallerIdentity(
                (String) request.getAttribute(EditorApiAuthInterceptor.VERIFIED_USER_ID_ATTRIBUTE),
                (String) request.getAttribute(EditorApiAuthInterceptor.VERIFIED_EMAIL_ATTRIBUTE));
        boolean desktop = authorization.isDesktopMode();
        if (desktop && !List.of("127.0.0.1", "::1", "0:0:0:0:0:0:0:1").contains(request.getRemoteAddr())) {
            return failure(403, "FIX_FORBIDDEN", "Desktop edits require a local connection.");
        }
        var denied = authorization.noAccessTo(caller, projectId);
        if (denied.isPresent()) return denied.get().toResponse();
        if (!desktop && (caller.userId() == null || ownership.isViewerInProject(caller.userId(), projectId)
                || (!draft && ownership.isDraftEditorInProject(caller.userId(), projectId)))) {
            return failure(403, "FIX_FORBIDDEN", "You cannot edit the saved ontology.");
        }
        String value = input.value() == null ? "" : input.value().strip();
        if (value.isEmpty() || value.length() > 512) {
            return failure(400, "INVALID_LABEL", "Enter a label from 1 to 512 characters.");
        }
        String language;
        try {
            language = input.language() == null || input.language().isBlank() ? null
                    : new Locale.Builder().setLanguageTag(input.language().strip()).build().toLanguageTag();
        } catch (IllformedLocaleException e) {
            return failure(400, "INVALID_LABEL", "Enter a valid language tag.");
        }
        try {
            if (desktop && !draft) {
                reports.labelFix(projectId, reportId, issueId, caller.userId(), false);
                labels.prepareDesktop(projectId);
            }
            return locks.runExclusive(projectId, () -> apply(projectId, reportId, issueId, request, desktop, draft, caller.userId(), value, language));
        } catch (HealthReportService.ReportError e) {
            return failure(e.httpStatus(), e.code(), e.getMessage());
        } catch (Exception e) {
            return failure(500, "FIX_FAILED", "The label could not be applied.");
        }
    }

    private ResponseEntity<?> apply(String projectId, String reportId, String issueId, HttpServletRequest request,
                                    boolean desktop, boolean editDraft, String userId, String value, String language) {
        var finding = reports.labelFix(projectId, reportId, issueId, userId, editDraft);
        String caller = SparqlQueryContext.getUserId();
        boolean draft = SparqlQueryContext.wantsDraft();
        SparqlQueryContext.clear();
        try {
            if (!labels.canAdd(projectId, finding.entityIri(), desktop && !editDraft, editDraft ? userId : null)) {
                return failure(409, "STALE_REPORT", "The entity changed. Check the ontology again.");
            }
        } finally {
            SparqlQueryContext.setUserId(caller);
            SparqlQueryContext.setWantsDraft(draft);
        }

        var op = new MutationOp("addAnnotation", finding.entityIri(), null, null, HealthLabelGuard.LABEL, value,
                null, null, null, null, null, null, language, null, null);
        var mutation = new OntologyCrudController.MutationRequest(List.of(op), null, null, null);
        var response = mutations.mutate(projectId, mutation, editDraft, request);
        if (!response.getStatusCode().is2xxSuccessful()) return response;

        reports.markFixed(reportId);
        var body = new java.util.LinkedHashMap<String, Object>();
        body.put("applied", true);
        body.put("scope", editDraft ? "DRAFT" : "SAVED");
        body.put("revision", reports.revisionAfterFix(projectId, userId, editDraft, finding.revision()));
        if (response.getBody() instanceof Map<?, ?> applied) {
            body.put("undoable", Boolean.TRUE.equals(applied.get("undoable")));
            if (applied.get("changeSetId") instanceof String id) body.put("changeSetId", id);
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }

    private static ResponseEntity<?> failure(int code, String error, String message) {
        return ResponseEntity.status(code).cacheControl(CacheControl.noStore()).body(Map.of("code", error, "message", message));
    }

    public record LabelInput(String value, String language) {
    }
}
