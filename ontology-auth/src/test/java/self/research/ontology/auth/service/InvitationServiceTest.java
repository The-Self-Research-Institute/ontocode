package self.research.ontology.auth.service;

import org.junit.jupiter.api.Test;
import self.research.ontology.auth.model.Invitation;
import self.research.ontology.auth.model.Workspace;
import self.research.ontology.auth.repository.InvitationRepository;
import self.research.ontology.auth.repository.WorkspaceRepository;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class InvitationServiceTest {

    @Test
    void invitingTheSamePersonAgainUsesTheNewRoleNotTheOneOfTheWaitingInvitation() {
        InvitationRepository invitations = mock(InvitationRepository.class);
        WorkspaceRepository workspaces = mock(WorkspaceRepository.class);
        Invitation waiting = new Invitation();
        waiting.setInvitationToken("tok");
        waiting.setRole("OWNER");
        when(workspaces.findByWorkspaceId("w1")).thenReturn(Optional.of(new Workspace()));
        when(invitations.findByInviteeEmailAndWorkspaceIdAndStatus("new@x.org", "w1", "PENDING"))
                .thenReturn(Optional.of(waiting));
        when(invitations.save(any())).thenAnswer(call -> call.getArgument(0));

        Invitation again = new InvitationService(invitations, workspaces, mock(EmailService.class))
                .createInvitation("w1", "new@x.org", "MEMBER", "admin", "admin@x.org");

        assertEquals("MEMBER", again.getRole());
        assertEquals("tok", again.getInvitationToken());
    }
}
