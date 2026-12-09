package self.research.ontology.auth.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import self.research.ontology.auth.model.User;
import self.research.ontology.auth.model.Workspace;
import self.research.ontology.auth.repository.FileMetadataRepository;
import self.research.ontology.auth.repository.InvitationRepository;
import self.research.ontology.auth.repository.ProjectRepository;
import self.research.ontology.auth.repository.UserRepository;
import self.research.ontology.auth.repository.WorkspaceRepository;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class WorkspaceAccessStateTest {

    WorkspaceRepository workspaceRepo;
    UserRepository users;
    SystemSettingsService settings;
    WorkspaceService service;
    WorkspaceBillingStatusResolver resolver;
    User owner;
    Workspace workspace;

    @BeforeEach
    void setUp() {
        workspaceRepo = mock(WorkspaceRepository.class);
        users = mock(UserRepository.class);
        settings = mock(SystemSettingsService.class);
        PlanFeatureConfigService plans = mock(PlanFeatureConfigService.class);
        when(plans.getAllByPlanId()).thenReturn(Map.of());
        service = new WorkspaceService(workspaceRepo, users, mock(ProjectRepository.class),
                mock(FileMetadataRepository.class), plans, settings, mock(InvitationRepository.class),
                mock(ProjectService.class));
        resolver = new WorkspaceBillingStatusResolver(service, users, settings);
        owner = new User();
        owner.setId("o1");
        owner.setEmail("owner@example.com");
        owner.setSubscriptionPlanName("PRO");
        workspace = new Workspace();
        workspace.setWorkspaceId("w1");
        workspace.setOwnerId("o1");
        workspace.setSubscriptionPlan("PRO");
        when(workspaceRepo.findByOwnerId("o1")).thenReturn(List.of(workspace));
        when(users.findById("o1")).thenReturn(Optional.of(owner));
    }

    @Test
    void paidPlanWithEmptyStatusIsNotTreatedAsPaid() {
        owner.setSubscriptionStatus(null);
        service.syncWorkspacesToOwnerPlan(owner);
        assertEquals("INCOMPLETE", workspace.getBillingStatus());
        assertFalse(workspace.isCollaborationEnabled());
    }

    @Test
    void paidPlanWithBlankStatusIsNotTreatedAsPaid() {
        owner.setSubscriptionStatus("  ");
        service.syncWorkspacesToOwnerPlan(owner);
        assertEquals("INCOMPLETE", workspace.getBillingStatus());
    }

    @Test
    void freePlanWithEmptyStatusStaysActiveAndWithoutCollaboration() {
        owner.setSubscriptionPlanName(null);
        owner.setSubscriptionStatus(null);
        service.syncWorkspacesToOwnerPlan(owner);
        assertEquals("ACTIVE", workspace.getBillingStatus());
        assertFalse(workspace.isCollaborationEnabled());
    }

    @Test
    void activePaidPlanEnablesCollaboration() {
        owner.setSubscriptionStatus("active");
        service.syncWorkspacesToOwnerPlan(owner);
        assertTrue(workspace.isCollaborationEnabled());
    }

    @Test
    void ownersEndedPeriodExpiresTheWorkspaceEvenIfItsOwnCopyIsStale() {
        workspace.setBillingStatus("ACTIVE");
        workspace.setSubscriptionCurrentPeriodEnd(LocalDateTime.now(ZoneOffset.UTC).plusDays(20));
        owner.setSubscriptionCurrentPeriodEnd(LocalDateTime.now(ZoneOffset.UTC).minusDays(2));
        assertEquals("EXPIRED", resolver.resolve(workspace));
    }

    @Test
    void ownersFreshPeriodKeepsTheWorkspaceActiveEvenIfItsCopyIsStale() {
        workspace.setBillingStatus("ACTIVE");
        workspace.setSubscriptionCurrentPeriodEnd(LocalDateTime.now(ZoneOffset.UTC).minusDays(2));
        owner.setSubscriptionCurrentPeriodEnd(LocalDateTime.now(ZoneOffset.UTC).plusDays(20));
        assertEquals("ACTIVE", resolver.resolve(workspace));
    }
}
