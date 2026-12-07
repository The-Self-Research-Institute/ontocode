package self.research.ontology.auth.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionTemplate;
import self.research.ontology.auth.model.StripeUnmatchedInvoice;
import self.research.ontology.auth.model.User;
import self.research.ontology.auth.model.Workspace;
import self.research.ontology.auth.repository.JdbcStripeUnmatchedInvoiceRepository;
import self.research.ontology.auth.repository.JdbcUserRepository;
import self.research.ontology.auth.repository.JdbcWorkspaceRepository;
import self.research.ontology.common.db.testing.EmbeddedTestDatabase;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class BillingJobsTest {

    private final JdbcTemplate jdbc = EmbeddedTestDatabase.jdbc();
    private final TransactionTemplate tx = EmbeddedTestDatabase.transactions();
    private final JdbcUserRepository users = new JdbcUserRepository(jdbc);
    private final JdbcWorkspaceRepository workspaces = new JdbcWorkspaceRepository(jdbc, tx);
    private final JdbcStripeUnmatchedInvoiceRepository unmatched = new JdbcStripeUnmatchedInvoiceRepository(jdbc);

    @BeforeEach
    void clean() {
        for (String table : List.of("workspace_member", "workspace", "stripe_unmatched_invoice", "app_user")) {
            jdbc.update("delete from " + table);
        }
    }

    private User user(String name, String subscriptionId) {
        User u = new User();
        u.setUsername(name);
        u.setEmail(name + "@example.com");
        u.setPassword("hash");
        u.setRoles(Set.of("ROLE_USER"));
        u.setEnabled(true);
        u.setStripeSubscriptionId(subscriptionId);
        return users.save(u);
    }

    private Workspace workspace(String id, String plan, String status, LocalDateTime periodEnd) {
        Workspace w = new Workspace();
        w.setWorkspaceId(id);
        w.setOwnerId("owner");
        w.setName(id);
        w.setSubscriptionPlan(plan);
        w.setBillingStatus(status);
        w.setSubscriptionCurrentPeriodEnd(periodEnd);
        return workspaces.save(w);
    }

    @Test
    void sameInvoiceReportedTwiceIsStoredOnce() {
        for (int i = 0; i < 2; i++) {
            unmatched.insert(StripeUnmatchedInvoice.builder().invoiceId("in_same").amountPaid(2000L).build());
        }
        assertEquals(1, unmatched.findRecent(10).size());
    }

    @Test
    void unmatchedInvoicesWithoutAnIdAreStillAllKept() {
        unmatched.insert(StripeUnmatchedInvoice.builder().amountPaid(1L).build());
        unmatched.insert(StripeUnmatchedInvoice.builder().amountPaid(2L).build());
        assertEquals(2, unmatched.findRecent(10).size());
    }

    @Test
    void usersWithASubscriptionArePagedByIdAndOthersAreSkipped() {
        user("a", "sub_a");
        user("b", null);
        user("c", "sub_c");
        user("d", "");
        List<String> first = users.findIdsWithStripeSubscription(null, 1);
        assertEquals(1, first.size());
        List<String> second = users.findIdsWithStripeSubscription(first.get(0), 5);
        assertEquals(1, second.size());
        assertEquals(0, users.findIdsWithStripeSubscription(second.get(0), 5).size());
    }

    @Test
    void reconcilerChecksEveryUserWithASubscriptionOnceAndSurvivesFailures() {
        StripeService stripe = mock(StripeService.class);
        List<User> all = new ArrayList<>();
        for (int i = 0; i < 5; i++) {
            all.add(user("u" + i, "sub_" + i));
        }
        when(stripe.syncStatusFromStripe(any())).thenAnswer(inv -> {
            if ("u1".equals(((User) inv.getArgument(0)).getUsername())) throw new IllegalStateException("boom");
            return "active";
        });
        SubscriptionReconciler reconciler = new SubscriptionReconciler(users, stripe, true, 0);
        assertEquals(5, reconciler.reconcileAll());
        verify(stripe, times(5)).syncStatusFromStripe(any());
    }

    @Test
    void expiryJobOnlyExpiresActivePaidWorkspacesWhoseDateHasPassed() {
        SubscriptionRenewalService service = new SubscriptionRenewalService();
        ReflectionTestUtils.setField(service, "workspaceRepository", workspaces);
        ReflectionTestUtils.setField(service, "expiryCheckEnabled", true);
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        workspace("past", "PRO", "ACTIVE", now.minusDays(1));
        workspace("future", "PRO", "ACTIVE", now.plusDays(1));
        workspace("free", "FREE", "ACTIVE", now.minusDays(1));
        workspace("already", "PRO", "EXPIRED", now.minusDays(5));

        service.checkAndMarkExpiredSubscriptions();

        assertEquals("EXPIRED", workspaces.findByWorkspaceId("past").orElseThrow().getBillingStatus());
        assertEquals("ACTIVE", workspaces.findByWorkspaceId("future").orElseThrow().getBillingStatus());
        assertEquals("ACTIVE", workspaces.findByWorkspaceId("free").orElseThrow().getBillingStatus());
    }
}
