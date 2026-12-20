package self.research.ontology.auth.service;

import java.util.Map;
import java.util.Optional;

import org.springframework.http.ResponseEntity;

import self.research.ontology.auth.model.Project;

public final class ProjectUploadGuard {

    static final String DRAFT_EDITOR_MESSAGE = "Your role on this project is Draft Editor. "
            + "You can make changes in your own draft and raise a pull request, "
            + "but uploading files is restricted to editors and above. "
            + "Contact the project owner to request edit permissions.";

    private ProjectUploadGuard() {
    }

    public static Optional<ResponseEntity<?>> draftEditorBlock(Project project, String userId) {
        if (project == null || userId == null || userId.equals(project.getOwnerId())) {
            return Optional.empty();
        }
        Project.ProjectMember member = project.getMember(userId);
        if (member == null || !"DRAFT_EDITOR".equalsIgnoreCase(member.getRole())) {
            return Optional.empty();
        }
        return Optional.of(ResponseEntity.status(403).body(Map.of(
                "error", DRAFT_EDITOR_MESSAGE,
                "viewOnly", true,
                "draftAllowed", true)));
    }
}
