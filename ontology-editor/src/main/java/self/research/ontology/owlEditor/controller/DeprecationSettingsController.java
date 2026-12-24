package self.research.ontology.owlEditor.controller;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import self.research.ontology.owlEditor.config.CallerIdentity;
import self.research.ontology.owlEditor.repository.ProjectAccessRepository;
import self.research.ontology.owlEditor.service.AccessDenial;
import self.research.ontology.owlEditor.service.ProjectAuthorization;
import self.research.ontology.owlEditor.service.ProjectMetadataService;
import self.research.ontology.owlEditor.service.WorkspaceOwnershipService;

import java.util.List;
import java.util.Map;
import java.util.Optional;

@RestController
@RequestMapping("/api/ontology/projects")
@CrossOrigin
public class DeprecationSettingsController {

    private final ProjectMetadataService metadataService;
    private final ProjectAuthorization authorization;
    private final WorkspaceOwnershipService ownership;
    private final ProjectAccessRepository projectAccess;

    public DeprecationSettingsController(ProjectMetadataService metadataService,
                                         ProjectAuthorization authorization,
                                         WorkspaceOwnershipService ownership,
                                         ProjectAccessRepository projectAccess) {
        this.metadataService = metadataService;
        this.authorization = authorization;
        this.ownership = ownership;
        this.projectAccess = projectAccess;
    }

    @GetMapping("/{projectId}/deprecation-settings")
    public ResponseEntity<Map<String, Object>> getSettings(@PathVariable String projectId, CallerIdentity caller) {
        Optional<AccessDenial> denial = authorization.noAccessTo(caller, projectId);
        if (denial.isPresent()) {
            return denial.get().toResponse();
        }
        return ResponseEntity.ok(Map.of(
                "projectId", projectId,
                "replacedByProperty", metadataService.getReplacedByProperty(projectId),
                "canChange", canChange(caller, projectId)
        ));
    }

    @PutMapping("/{projectId}/deprecation-settings")
    public ResponseEntity<Map<String, Object>> updateSettings(@PathVariable String projectId,
                                                              @RequestBody DeprecationSettingsRequest request,
                                                              CallerIdentity caller) {
        Optional<AccessDenial> denial = authorization.noAccessTo(caller, projectId);
        if (denial.isPresent()) {
            return denial.get().toResponse();
        }
        if (!canChange(caller, projectId)) {
            return AccessDenial.forbidden("Only the project owner or an admin can do this").toResponse();
        }
        if (request == null || !metadataService.setReplacedByProperty(projectId, request.replacedByProperty())) {
            return ResponseEntity.badRequest().body(Map.of(
                    "success", false,
                    "error", "Choose dcterms:isReplacedBy or IAO:replaced_by"
            ));
        }
        return ResponseEntity.ok(Map.of(
                "success", true,
                "replacedByProperty", request.replacedByProperty()
        ));
    }

    private boolean canChange(CallerIdentity caller, String projectId) {
        if (authorization.notOwnerOf(caller, projectId).isEmpty()) {
            return true;
        }
        String userId = caller.userId();
        if (userId == null) {
            return false;
        }
        if (ownership.isViewerInProject(userId, projectId) || ownership.isDraftEditorInProject(userId, projectId)) {
            return false;
        }
        return ownership.isUserOwnerOfProject(userId, projectId)
                || ownership.isUserAdminOfProject(userId, projectId)
                || projectAccess.hasMemberRole(parentOf(projectId), userId, List.of("ADMIN"));
    }

    private static String parentOf(String projectId) {
        return projectId.contains("--") ? projectId.substring(0, projectId.indexOf("--")) : projectId;
    }

    public record DeprecationSettingsRequest(String replacedByProperty) {}
}
