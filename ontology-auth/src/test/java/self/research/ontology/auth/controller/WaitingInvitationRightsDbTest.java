package self.research.ontology.auth.controller;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import self.research.ontology.auth.EmbeddedDatabaseSpringTest;
import self.research.ontology.auth.model.Invitation;
import self.research.ontology.auth.model.Project;
import self.research.ontology.auth.model.User;
import self.research.ontology.auth.model.Workspace;
import self.research.ontology.auth.model.Workspace.WorkspaceMember;
import self.research.ontology.auth.model.Workspace.WorkspaceRole;
import self.research.ontology.auth.repository.InvitationRepository;
import self.research.ontology.auth.repository.ProjectRepository;
import self.research.ontology.auth.repository.UserRepository;
import self.research.ontology.auth.repository.WorkspaceRepository;
import self.research.ontology.auth.service.EmailService;
import self.research.ontology.auth.service.ProjectService;
import self.research.ontology.auth.service.WorkspaceBillingService;
import self.research.ontology.auth.service.WorkspaceService;

import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static self.research.ontology.auth.controller.AuthTestSupport.signInAs;

@SpringBootTest
class WaitingInvitationRightsDbTest extends EmbeddedDatabaseSpringTest {

    @Autowired
    InvitationController invitationController;

    @Autowired
    WorkspaceController workspaceController;

    @Autowired
    WorkspaceMemberController memberController;

    @Autowired
    WorkspaceBillingService billing;

    @Autowired
    WorkspaceService workspaceService;

    @Autowired
    ProjectService projectService;

    @Autowired
    UserRepository users;

    @Autowired
    WorkspaceRepository workspaces;

    @Autowired
    ProjectRepository projects;

    @Autowired
    InvitationRepository invitations;

    @Autowired
    JdbcTemplate jdbc;

    @MockitoBean
    EmailService email;

    private String workspaceId;
    private Project shared;
    private User owner;
    private User member;
    private User invitee;

    @BeforeEach
    void setUp() {
        for (String table : List.of("project", "workspace", "file_metadata", "invitation", "app_user")) {
            jdbc.update("delete from " + table);
        }
        owner = user("owner");
        member = user("member");
        invitee = user("invitee");
        workspaceId = workspaceService.createWorkspace(owner.getId(), "Team", "").getWorkspaceId();
        workspaceService.addMember(workspaceId, member.getId(), WorkspaceRole.MEMBER);
        shared = projectService.createProject(workspaceId, owner.getId(), owner.getUsername(), owner.getEmail(), "Shared", "d");
        projectService.shareWithAllWorkspaceMembers(shared, workspace());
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

    private Workspace workspace() {
        return workspaces.findByWorkspaceId(workspaceId).orElseThrow();
    }

    private String inviteAsAdmin() {
        return invite("ADMIN");
    }

    private String invite(String role) {
        signInAs("owner@example.com");
        InvitationController.SendInvitationRequest request = new InvitationController.SendInvitationRequest();
        request.workspaceId = workspaceId;
        request.email = "Invitee@example.com";
        request.role = role;
        assertEquals(HttpStatus.OK, invitationController.sendInvitation(request).getStatusCode());
        return invitation().getInvitationToken();
    }

    private Invitation invitation() {
        return invitations.findByInviteeEmailAndWorkspaceId("Invitee@example.com", workspaceId).orElseThrow();
    }

    private void linkWaitingRowToTheUserAsOlderVersionsDid() {
        Workspace workspace = workspace();
        workspace.getMemberByEmail("invitee@example.com").setUserId(invitee.getId());
        workspaces.save(workspace);
    }

    private void assertNoRights() {
        assertFalse(workspaceService.hasAccess(workspaceId, invitee.getId()));
        assertNull(workspaceService.getMemberRole(workspaceId, invitee.getId()));
        assertFalse(projectService.hasAccess(shared.getProjectId(), invitee.getId()));
        assertThrows(SecurityException.class, () -> projectService.createProject(workspaceId, invitee.getId(),
                "invitee", "invitee@example.com", "Mine", "d"));

        signInAs("invitee@example.com");
        assertEquals(HttpStatus.FORBIDDEN, workspaceController.getWorkspace(workspaceId).getStatusCode());
        assertEquals(HttpStatus.FORBIDDEN, memberController.removeMember(workspaceId, member.getId()).getStatusCode());
        assertEquals(HttpStatus.FORBIDDEN, memberController.updateMemberRole(workspaceId, member.getId(),
                Map.of("role", "VIEWER")).getStatusCode());
        assertEquals(WorkspaceRole.MEMBER, workspace().getMember(member.getId()).getRole());
    }

    @Test
    void aWaitingAdminHasNoRightsAndCheckingThemDoesNotLinkTheAccount() {
        inviteAsAdmin();

        assertNoRights();

        assertNull(workspace().getMemberByEmail("invitee@example.com").getUserId());
    }

    @Test
    void aWaitingRowThatIsAlreadyLinkedGivesNoRightsEither() {
        inviteAsAdmin();
        linkWaitingRowToTheUserAsOlderVersionsDid();

        assertNoRights();
        assertThrows(IllegalArgumentException.class,
                () -> workspaceService.transferOwnership(workspaceId, owner.getId(), invitee.getId()));
        assertEquals(owner.getId(), workspace().getOwnerId());
    }

    @Test
    void theInvitedPersonIsStillAskedToAcceptAndGetsTheRoleAfterwards() {
        String token = inviteAsAdmin();
        linkWaitingRowToTheUserAsOlderVersionsDid();

        signInAs("invitee@example.com");
        ResponseEntity<?> asked = billing.selectWorkspace(workspaceId);
        assertEquals(HttpStatus.FORBIDDEN, asked.getStatusCode());
        assertEquals(true, ((Map<?, ?>) asked.getBody()).get("requiresInvitationAcceptance"));
        assertEquals(token, ((Map<?, ?>) asked.getBody()).get("invitationToken"));

        assertEquals(HttpStatus.OK, invitationController.acceptInvitation(token).getStatusCode());

        assertTrue(workspaceService.hasAccess(workspaceId, invitee.getId()));
        assertEquals(WorkspaceRole.ADMIN, workspaceService.getMemberRole(workspaceId, invitee.getId()));
        assertTrue(projectService.hasAccess(shared.getProjectId(), invitee.getId()));
        ResponseEntity<?> opened = billing.selectWorkspace(workspaceId);
        assertEquals(Map.of("error", "Session required"), opened.getBody());
        assertEquals(3, workspace().getMembers().size());
    }

    @Test
    void someoneWithoutAnInvitationIsNotToldAboutOne() {
        inviteAsAdmin();
        user("outsider");

        signInAs("outsider@example.com");
        ResponseEntity<?> refused = billing.selectWorkspace(workspaceId);

        assertEquals(HttpStatus.FORBIDDEN, refused.getStatusCode());
        assertFalse(((Map<?, ?>) refused.getBody()).containsKey("invitationToken"));
    }

    @Test
    void theInvitedPersonSeesTheWorkspaceInTheListButNotTheOtherMembers() {
        inviteAsAdmin();

        signInAs("invitee@example.com");
        Map<?, ?> listed = onlyListedWorkspace();
        List<?> visible = (List<?>) listed.get("members");
        assertEquals(1, visible.size());
        assertEquals("PENDING", ((Map<?, ?>) visible.get(0)).get("status"));
        assertEquals(3, listed.get("memberCount"));

        signInAs("member@example.com");
        assertEquals(3, ((List<?>) onlyListedWorkspace().get("members")).size());
    }

    private Map<?, ?> onlyListedWorkspace() {
        Object body = workspaceController.getUserWorkspaces().getBody();
        List<?> list = (List<?>) (body instanceof Map<?, ?> map ? map.get("workspaces") : body);
        assertEquals(1, list.size());
        return (Map<?, ?>) list.get(0);
    }

    @Test
    void theInvitedPersonCanDeclineAndTheSeatIsFreeAgain() {
        String token = inviteAsAdmin();
        assertNotNull(workspace().getPendingMemberByToken(token));

        signInAs("invitee@example.com");
        assertEquals(HttpStatus.OK, invitationController.cancelInvitation(token).getStatusCode());

        assertEquals("CANCELLED", invitation().getStatus());
        assertNull(workspace().getMemberByEmail("invitee@example.com"));
        assertEquals(2, workspace().getMembers().size());
        assertTrue(workspaceService.getUserWorkspaces(invitee.getId()).isEmpty());
        assertTrue(invitationController.acceptInvitation(token).getStatusCode().isError());
        assertNull(workspace().getMemberByEmail("invitee@example.com"));
    }

    @Test
    void nobodyElseCanDeclineForThemAndAnAcceptedInvitationStaysAccepted() {
        String token = invite("MEMBER");

        signInAs("member@example.com");
        assertEquals(HttpStatus.FORBIDDEN, invitationController.cancelInvitation(token).getStatusCode());
        assertEquals("PENDING", invitation().getStatus());

        signInAs("invitee@example.com");
        assertEquals(HttpStatus.OK, invitationController.acceptInvitation(token).getStatusCode());
        assertEquals(HttpStatus.FORBIDDEN, invitationController.cancelInvitation(token).getStatusCode());
        assertEquals("ACCEPTED", invitation().getStatus());
    }

    @Test
    void removingAWaitingPersonAlsoClearsProjectAccessFromBefore() {
        inviteAsAdmin();
        linkWaitingRowToTheUserAsOlderVersionsDid();
        Project project = projects.findByWorkspaceId(workspaceId).get(0);
        project.addMember(invitee.getId(), "invitee", "invitee@example.com", "EDITOR");
        projects.save(project);

        workspaceService.removeMember(workspaceId, invitee.getId());

        assertNull(workspace().getMemberByEmail("invitee@example.com"));
        assertFalse(projects.findByWorkspaceId(workspaceId).get(0).hasMember(invitee.getId()));
    }

    @Test
    void aMemberSavedWithoutAStatusKeepsTheirRights() {
        jdbc.update("update workspace_member set status = null");

        assertTrue(workspaceService.hasAccess(workspaceId, member.getId()));
        assertEquals(WorkspaceRole.MEMBER, workspaceService.getMemberRole(workspaceId, member.getId()));
        for (WorkspaceMember saved : workspace().getMembers()) {
            assertNotNull(workspace().getMember(saved.getUserId()));
        }
    }
}
