package self.research.ontology.auth.service;

import org.junit.jupiter.api.Test;
import org.springframework.http.ResponseEntity;
import self.research.ontology.auth.model.Project;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ProjectUploadGuardTest {

    private static Project projectWithMember(String role) {
        Project project = new Project();
        project.setOwnerId("owner");
        project.addMember("member", "member", "member@example.org", role);
        return project;
    }

    @Test
    void aDraftEditorIsRefusedWithAViewOnlyAnswer() {
        ResponseEntity<?> answer = ProjectUploadGuard.draftEditorBlock(projectWithMember("DRAFT_EDITOR"), "member")
                .orElseThrow();
        assertEquals(403, answer.getStatusCode().value());
        Map<?, ?> body = (Map<?, ?>) answer.getBody();
        assertEquals(true, body.get("viewOnly"));
        assertEquals(true, body.get("draftAllowed"));
        assertEquals(ProjectUploadGuard.DRAFT_EDITOR_MESSAGE, body.get("error"));
    }

    @Test
    void editorsAdminsViewersAndStrangersAreNotJudgedByThisGuard() {
        for (String role : new String[] {"EDITOR", "ADMIN", "VIEWER"}) {
            assertTrue(ProjectUploadGuard.draftEditorBlock(projectWithMember(role), "member").isEmpty(), role);
        }
        assertTrue(ProjectUploadGuard.draftEditorBlock(projectWithMember("DRAFT_EDITOR"), "stranger").isEmpty());
        assertTrue(ProjectUploadGuard.draftEditorBlock(projectWithMember("DRAFT_EDITOR"), null).isEmpty());
        assertTrue(ProjectUploadGuard.draftEditorBlock(null, "member").isEmpty());
    }

    @Test
    void theOwnerIsNeverRefusedEvenIfListedAsADraftEditor() {
        Project project = projectWithMember("DRAFT_EDITOR");
        project.addMember("owner", "owner", "owner@example.org", "DRAFT_EDITOR");
        assertTrue(ProjectUploadGuard.draftEditorBlock(project, "owner").isEmpty());
    }
}
