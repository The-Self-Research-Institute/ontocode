package self.research.ontology.auth.controller;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import self.research.ontology.auth.EmbeddedDatabaseSpringTest;
import self.research.ontology.auth.model.Invitation;
import self.research.ontology.auth.model.User;
import self.research.ontology.auth.model.Workspace;
import self.research.ontology.auth.model.Workspace.MemberStatus;
import self.research.ontology.auth.model.Workspace.WorkspaceRole;
import self.research.ontology.auth.repository.InvitationRepository;
import self.research.ontology.auth.repository.UserRepository;
import self.research.ontology.auth.repository.WorkspaceRepository;
import self.research.ontology.auth.service.EmailService;
import self.research.ontology.auth.service.WorkspaceService;

import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static self.research.ontology.auth.controller.AuthTestSupport.signInAs;

@SpringBootTest
class InvitationRolesDbTest extends EmbeddedDatabaseSpringTest {

    @Autowired
    InvitationController controller;

    @Autowired
    WorkspaceService workspaceService;

    @Autowired
    UserRepository users;

    @Autowired
    WorkspaceRepository workspaces;

    @Autowired
    InvitationRepository invitations;

    @Autowired
    JdbcTemplate jdbc;

    @MockitoBean
    EmailService email;

    private String workspaceId;
    private User owner;

    @BeforeEach
    void setUp() {
        for (String table : List.of("project", "workspace", "file_metadata", "invitation", "app_user")) {
            jdbc.update("delete from " + table);
        }
        owner = user("owner");
        User admin = user("admin");
        user("invitee");
        Workspace workspace = workspaceService.createWorkspace(owner.getId(), "Team", "");
        workspace.addMember(admin.getId(), admin.getUsername(), admin.getEmail(), WorkspaceRole.ADMIN);
        workspaces.save(workspace);
        workspaceId = workspace.getWorkspaceId();
    }

    @AfterEach
    void signOut() {
        SecurityContextHolder.clearContext();
    }

    private User user(String name) {
        User user = new User();
        user.setUsername(name);
        user.setEmail(name + "@example.com");
        user.setPassword("$2a$10$dummyhash");
        user.setEnabled(true);
        user.setRoles(Set.of("ROLE_USER"));
        return users.save(user);
    }

    private ResponseEntity<?> invite(String role) {
        signInAs("admin@example.com");
        InvitationController.SendInvitationRequest request = new InvitationController.SendInvitationRequest();
        request.workspaceId = workspaceId;
        request.email = "invitee@example.com";
        request.role = role;
        return controller.sendInvitation(request);
    }

    private Workspace.WorkspaceMember invitee() {
        return workspaces.findByWorkspaceId(workspaceId).orElseThrow().getMemberByEmail("invitee@example.com");
    }

    private Invitation onlyInvitation() {
        assertEquals(1, jdbc.queryForObject("select count(*) from invitation", Integer.class));
        return invitations.findByInviteeEmailAndWorkspaceId("invitee@example.com", workspaceId).orElseThrow();
    }

    @Test
    void aRefusedRoleLeavesNoInvitationAndNoMemberAndSendsNoEmail() {
        for (String role : java.util.Arrays.asList("OWNER", "owner", "BOSS", "", null)) {
            assertEquals(HttpStatus.BAD_REQUEST, invite(role).getStatusCode(), String.valueOf(role));
        }

        assertEquals(0, jdbc.queryForObject("select count(*) from invitation", Integer.class));
        assertNull(invitee());
        verify(email, never()).sendInvitationEmail(any());
    }

    @Test
    void anAllowedInvitationIsSavedOnceAndGivesExactlyThatRole() {
        assertEquals(HttpStatus.OK, invite("viewer").getStatusCode());
        assertEquals("VIEWER", onlyInvitation().getRole());

        signInAs("invitee@example.com");
        assertEquals(HttpStatus.OK, controller.acceptInvitation(onlyInvitation().getInvitationToken()).getStatusCode());

        assertEquals(WorkspaceRole.VIEWER, invitee().getRole());
        assertEquals(MemberStatus.ACTIVE, invitee().getStatus());
        assertEquals("ACCEPTED", onlyInvitation().getStatus());
    }

    private HttpStatusCode resendAs(String who) {
        signInAs(who);
        InvitationController.ResendInvitationRequest request = new InvitationController.ResendInvitationRequest();
        request.workspaceId = workspaceId;
        request.email = "invitee@example.com";
        return controller.resendInvitation(request).getStatusCode();
    }

    @Test
    void onlyAnOwnerOrAdminCanBringBackACancelledInvitation() {
        User viewer = user("viewer");
        Workspace workspace = workspaces.findByWorkspaceId(workspaceId).orElseThrow();
        workspace.setMaxMembers(10);
        workspace.addMember(viewer.getId(), viewer.getUsername(), viewer.getEmail(), WorkspaceRole.VIEWER);
        workspaces.save(workspace);
        assertEquals(HttpStatus.OK, invite("ADMIN").getStatusCode());
        controller.cancelInvitation(onlyInvitation().getInvitationToken());

        assertEquals(HttpStatus.FORBIDDEN, resendAs("viewer@example.com"));
        assertEquals("CANCELLED", onlyInvitation().getStatus());

        assertEquals(HttpStatus.OK, resendAs("admin@example.com"));
        assertEquals("PENDING", onlyInvitation().getStatus());
    }

    @Test
    void anOldOwnerInvitationIsRefusedAndCanBeReplacedByAnOrdinaryOne() {
        Invitation old = new Invitation();
        old.setInvitationToken("old-token");
        old.setInviteeEmail("invitee@example.com");
        old.setWorkspaceId(workspaceId);
        old.setWorkspaceName("Team");
        old.setInvitedBy("admin");
        old.setInvitedByEmail("admin@example.com");
        old.setRole("OWNER");
        invitations.save(old);

        signInAs("invitee@example.com");
        assertEquals(HttpStatus.BAD_REQUEST, controller.acceptInvitation("old-token").getStatusCode());
        assertEquals("PENDING", onlyInvitation().getStatus());
        assertNull(invitee());

        assertEquals(HttpStatus.OK, invite("MEMBER").getStatusCode());
        signInAs("invitee@example.com");
        assertEquals(HttpStatus.OK, controller.acceptInvitation("old-token").getStatusCode());

        assertEquals(WorkspaceRole.MEMBER, invitee().getRole());
        assertEquals(owner.getId(), workspaces.findByWorkspaceId(workspaceId).orElseThrow().getOwnerId());
    }
}
