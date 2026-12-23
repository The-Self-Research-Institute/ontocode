package self.research.ontology.auth.service;

import com.stripe.exception.ApiConnectionException;
import com.stripe.model.Invoice;
import com.stripe.model.Price;
import com.stripe.model.Subscription;
import com.stripe.model.SubscriptionItem;
import com.stripe.model.SubscriptionItemCollection;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import self.research.ontology.auth.model.User;
import self.research.ontology.auth.repository.EmailLogRepository;
import self.research.ontology.auth.repository.StripeUnmatchedInvoiceRepository;
import self.research.ontology.auth.repository.UserRepository;
import self.research.ontology.auth.repository.WorkspaceRepository;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class StripeRenewalHandlersTest {

    private static final long NEXT_MONTH = Instant.now().plusSeconds(30L * 86400).getEpochSecond();
    private static final LocalDateTime OLD_END = LocalDateTime.of(2026, 11, 8, 0, 0);

    UserRepository users;
    WorkspaceService workspaces;
    SubscriptionStripeApi stripe;
    StripeService service;
    EmailService email;
    EmailLogRepository emailLogs;
    User user;

    @BeforeEach
    void setUp() {
        users = mock(UserRepository.class);
        workspaces = mock(WorkspaceService.class);
        stripe = mock(SubscriptionStripeApi.class);
        email = mock(EmailService.class);
        emailLogs = mock(EmailLogRepository.class);
        service = new StripeService(users, mock(WorkspaceRepository.class), workspaces, email, emailLogs,
                mock(StripeUnmatchedInvoiceRepository.class));
        service.renewalGuard = new StripeRenewalGuard(stripe);
        user = new User();
        user.setId("u1");
        user.setUsername("alice");
        user.setEmail("alice@example.com");
        user.setStripeCustomerId("cus_1");
        user.setStripeSubscriptionId("sub_1");
        user.setSubscriptionStatus("active");
        user.setSubscriptionCurrentPeriodEnd(OLD_END);
        when(users.findByStripeCustomerId("cus_1")).thenReturn(Optional.of(user));
        when(users.findById("u1")).thenReturn(Optional.of(user));
    }

    private Subscription live(String id, String status, Long periodEnd) {
        Subscription s = new Subscription();
        s.setId(id);
        s.setStatus(status);
        Price price = new Price();
        price.setId("price_1");
        SubscriptionItem item = new SubscriptionItem();
        item.setPrice(price);
        item.setCurrentPeriodEnd(periodEnd);
        SubscriptionItemCollection items = new SubscriptionItemCollection();
        items.setData(List.of(item));
        s.setItems(items);
        s.setCustomer("cus_1");
        s.setMetadata(Map.of("userId", "u1"));
        return s;
    }

    private Invoice paidInvoice(String subscriptionId) {
        Invoice invoice = new Invoice();
        invoice.setId("in_1");
        invoice.setCustomer("cus_1");
        StripeFields.setSubscriptionId(invoice, subscriptionId);
        invoice.setAmountPaid(2000L);
        invoice.setPeriodEnd(Instant.now().minusSeconds(86400).getEpochSecond());
        return invoice;
    }

    @Test
    void renewalMovesPeriodEndToLiveFutureDateNotTheInvoicesPastDate() throws Exception {
        when(stripe.retrieve("sub_1")).thenReturn(live("sub_1", "active", NEXT_MONTH));
        service.handleInvoicePaymentSucceeded(paidInvoice("sub_1"));
        assertEquals(LocalDateTime.ofInstant(Instant.ofEpochSecond(NEXT_MONTH), ZoneOffset.UTC),
                user.getSubscriptionCurrentPeriodEnd());
        assertEquals("active", user.getSubscriptionStatus());
    }

    @Test
    void failedStripeLookupFailsTheEventSoItIsRetriedAndChangesNothing() throws Exception {
        when(stripe.retrieve("sub_1")).thenThrow(new ApiConnectionException("down"));
        assertThrows(IllegalStateException.class, () -> service.handleInvoicePaymentSucceeded(paidInvoice("sub_1")));
        assertEquals(OLD_END, user.getSubscriptionCurrentPeriodEnd());
        verify(users, never()).save(any());
    }

    @Test
    void latePaidEventForCancelledSubscriptionDoesNotReviveTheUser() throws Exception {
        user.setStripeSubscriptionId(null);
        user.setSubscriptionStatus("canceled");
        when(users.findByStripeSubscriptionId("sub_old")).thenReturn(Optional.of(user));
        when(stripe.retrieve("sub_old")).thenReturn(live("sub_old", "canceled", NEXT_MONTH));
        service.handleInvoicePaymentSucceeded(paidInvoice("sub_old"));
        assertEquals("canceled", user.getSubscriptionStatus());
        assertEquals(OLD_END, user.getSubscriptionCurrentPeriodEnd());
    }

    @Test
    void paidInvoiceForAnotherSubscriptionDoesNotTouchTheCurrentOne() throws Exception {
        when(stripe.retrieve("sub_other")).thenReturn(live("sub_other", "active", NEXT_MONTH));
        service.handleInvoicePaymentSucceeded(paidInvoice("sub_other"));
        assertEquals("sub_1", user.getStripeSubscriptionId());
        assertEquals(OLD_END, user.getSubscriptionCurrentPeriodEnd());
    }

    @Test
    void periodEndMissingFromTheLiveSubscriptionIsNeverReplacedByAPastDate() throws Exception {
        when(stripe.retrieve("sub_1")).thenReturn(live("sub_1", "active", null));
        service.handleInvoicePaymentSucceeded(paidInvoice("sub_1"));
        assertEquals(OLD_END, user.getSubscriptionCurrentPeriodEnd());
    }

    @Test
    void deletionOfAnOldSubscriptionLeavesTheNewOneAndItsAutoRenewAlone() {
        user.setAutoRenewEnabled(true);
        service.handleSubscriptionDeleted(live("sub_old", "canceled", NEXT_MONTH));
        assertEquals("sub_1", user.getStripeSubscriptionId());
        assertEquals("active", user.getSubscriptionStatus());
        assertEquals(true, user.isAutoRenewEnabled());
        assertNull(user.getSubscriptionCanceledAt());
    }

    @Test
    void deletionOfTheCurrentSubscriptionCancelsIt() {
        service.handleSubscriptionDeleted(live("sub_1", "canceled", NEXT_MONTH));
        assertNull(user.getStripeSubscriptionId());
        assertEquals("canceled", user.getSubscriptionStatus());
    }

    @Test
    void cancellationEmailShowsTheRealEndDate() {
        when(emailLogs.reserve(any())).thenReturn(true);
        service.handleSubscriptionDeleted(live("sub_1", "canceled", 1798675200L));
        verify(email).sendSubscriptionCancelledEmail("alice@example.com", "alice", "PRO", "December 31, 2026");
    }

    @Test
    void lateUpdatedEventAppliesTheLiveStateNotTheStalePayload() throws Exception {
        when(stripe.retrieve("sub_1")).thenReturn(live("sub_1", "active", NEXT_MONTH));
        service.handleSubscriptionUpdated(live("sub_1", "past_due", null));
        assertEquals("active", user.getSubscriptionStatus());
        assertEquals(LocalDateTime.ofInstant(Instant.ofEpochSecond(NEXT_MONTH), ZoneOffset.UTC),
                user.getSubscriptionCurrentPeriodEnd());
    }

    @Test
    void updatedEventForOldCancelledSubscriptionIsIgnored() throws Exception {
        when(stripe.retrieve("sub_old")).thenReturn(live("sub_old", "canceled", NEXT_MONTH));
        service.handleSubscriptionUpdated(live("sub_old", "canceled", NEXT_MONTH));
        assertEquals("sub_1", user.getStripeSubscriptionId());
        assertEquals("active", user.getSubscriptionStatus());
    }

    private Invoice newApiInvoice(String nestedSubscriptionId) {
        Invoice invoice = new Invoice();
        invoice.setId("in_2");
        invoice.setCustomer("cus_1");
        invoice.setAmountPaid(2000L);
        return invoice;
    }

    @Test
    void renewalInvoiceWithoutAnySubscriptionFieldUsesTheUsersCurrentSubscription() throws Exception {
        when(stripe.retrieve("sub_1")).thenReturn(live("sub_1", "active", NEXT_MONTH));
        service.handleInvoicePaymentSucceeded(newApiInvoice(null));
        assertEquals(LocalDateTime.ofInstant(Instant.ofEpochSecond(NEXT_MONTH), ZoneOffset.UTC),
                user.getSubscriptionCurrentPeriodEnd());
    }

    @Test
    void createdEventWithoutPeriodEndTakesItFromTheLiveSubscription() throws Exception {
        when(stripe.retrieve("sub_1")).thenReturn(live("sub_1", "active", NEXT_MONTH));
        service.handleSubscriptionCreated(live("sub_1", "active", null));
        assertEquals(LocalDateTime.ofInstant(Instant.ofEpochSecond(NEXT_MONTH), ZoneOffset.UTC),
                user.getSubscriptionCurrentPeriodEnd());
    }
}
