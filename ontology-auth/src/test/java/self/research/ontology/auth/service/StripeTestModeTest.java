package self.research.ontology.auth.service;

import com.stripe.Stripe;
import com.stripe.exception.StripeException;
import com.stripe.model.Customer;
import com.stripe.model.Event;
import com.stripe.model.Invoice;
import com.stripe.model.PaymentMethod;
import com.stripe.model.Price;
import com.stripe.model.SetupIntent;
import com.stripe.model.Subscription;
import com.stripe.model.testhelpers.TestClock;
import com.stripe.net.Webhook;
import com.stripe.param.CustomerCreateParams;
import com.stripe.param.CustomerUpdateParams;
import com.stripe.param.EventListParams;
import com.stripe.param.InvoiceListParams;
import com.stripe.param.PaymentMethodAttachParams;
import com.stripe.param.PriceCreateParams;
import com.stripe.param.SetupIntentCreateParams;
import com.stripe.param.SubscriptionCreateParams;
import com.stripe.param.testhelpers.TestClockAdvanceParams;
import com.stripe.param.testhelpers.TestClockCreateParams;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.test.util.ReflectionTestUtils;
import self.research.ontology.auth.controller.StripeWebhookController;
import self.research.ontology.auth.model.User;
import self.research.ontology.auth.repository.EmailLogRepository;
import self.research.ontology.auth.repository.StripeEventRepository;
import self.research.ontology.auth.repository.StripeUnmatchedInvoiceRepository;
import self.research.ontology.auth.repository.UserRepository;
import self.research.ontology.auth.repository.WorkspaceRepository;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

@EnabledIfEnvironmentVariable(named = "STRIPE_TEST_SECRET_KEY", matches = "sk_test_.+")
class StripeTestModeTest {

    private static final String WEBHOOK_SECRET = "whsec_local_only";
    private static Price monthly;
    private static Price yearly;

    private final Set<String> delivered = new HashSet<>();
    private UserRepository users;
    private StripeService service;
    private StripeWebhookController webhooks;
    private TestClock clock;
    private User user;
    private String previousKey;

    @BeforeEach
    void setUp() throws Exception {
        previousKey = Stripe.apiKey;
        Stripe.apiKey = System.getenv("STRIPE_TEST_SECRET_KEY");
        if (monthly == null) {
            monthly = price(PriceCreateParams.Recurring.Interval.MONTH, 2000L);
            yearly = price(PriceCreateParams.Recurring.Interval.YEAR, 20000L);
        }
        clock = TestClock.create(TestClockCreateParams.builder()
                .setFrozenTime(Instant.now().getEpochSecond()).setName("ontocode upgrade check").build());
        user = new User();
        user.setId("u-" + UUID.randomUUID());
        user.setUsername("stripe-check");
        user.setEmail("stripe-check@example.com");
        user.setHasUsedFreeTrial(true);
        user.setStripeCustomerId(Customer.create(CustomerCreateParams.builder()
                .setEmail(user.getEmail()).setTestClock(clock.getId())
                .putMetadata("userId", user.getId()).build()).getId());

        users = mock(UserRepository.class);
        when(users.findById(user.getId())).thenReturn(Optional.of(user));
        when(users.findByStripeCustomerId(user.getStripeCustomerId())).thenReturn(Optional.of(user));
        when(users.tryClaimSubscriptionCreationLock(eq(user.getId()), any(), any())).thenReturn(true);
        when(users.markPastDueIfCurrentSubscription(eq(user.getId()), anyString())).thenAnswer(call -> {
            boolean current = call.getArgument(1).equals(user.getStripeSubscriptionId());
            if (current) {
                user.setSubscriptionStatus("past_due");
            }
            return current;
        });
        service = new StripeService(users, mock(WorkspaceRepository.class), mock(WorkspaceService.class),
                mock(EmailService.class), mock(EmailLogRepository.class), mock(StripeUnmatchedInvoiceRepository.class));
        service.subscriptionCreator = new NewSubscriptionCreator(new StripeSubscriptionApi());
        ReflectionTestUtils.setField(service, "priceProMonthly", monthly.getId());
        ReflectionTestUtils.setField(service, "priceProYearly", yearly.getId());
        ReflectionTestUtils.setField(service, "trialPeriodDays", 0L);
        ReflectionTestUtils.setField(service, "webhookSecret", WEBHOOK_SECRET);
        webhooks = new StripeWebhookController(service, mock(StripeEventRepository.class));
    }

    @AfterEach
    void tearDown() throws Exception {
        try {
            clock.delete();
        } finally {
            Stripe.apiKey = previousKey;
        }
    }

    private static Price price(PriceCreateParams.Recurring.Interval interval, long amount) throws Exception {
        return Price.create(PriceCreateParams.builder().setCurrency("usd").setUnitAmount(amount)
                .setRecurring(PriceCreateParams.Recurring.builder().setInterval(interval).build())
                .setProductData(PriceCreateParams.ProductData.builder().setName("OntoCode upgrade check").build())
                .build());
    }

    private SubscriptionResult subscribe(String testCard) throws Exception {
        SetupIntent setup = SetupIntent.create(SetupIntentCreateParams.builder()
                .setCustomer(user.getStripeCustomerId())
                .setUsage(SetupIntentCreateParams.Usage.OFF_SESSION)
                .addAllowedPaymentMethodType(SetupIntentCreateParams.AllowedPaymentMethodType.CARD)
                .setPaymentMethod(testCard).setConfirm(true).setReturnUrl("https://example.com/return")
                .putMetadata("userId", user.getId()).build());
        return service.createSubscriptionAfterSetup(user, setup.getId(), "PRO", "monthly", null);
    }

    private Subscription live() throws Exception {
        return Subscription.retrieve(user.getStripeSubscriptionId());
    }

    private List<Invoice> invoices() throws Exception {
        return Invoice.list(InvoiceListParams.builder().setCustomer(user.getStripeCustomerId()).build()).getData();
    }

    private void useDefaultCard(String testCard) throws Exception {
        String id = PaymentMethod.retrieve(testCard).attach(PaymentMethodAttachParams.builder()
                .setCustomer(user.getStripeCustomerId()).build()).getId();
        Customer.retrieve(user.getStripeCustomerId()).update(CustomerUpdateParams.builder().setInvoiceSettings(
                CustomerUpdateParams.InvoiceSettings.builder().setDefaultPaymentMethod(id).build()).build());
        if (user.getStripeSubscriptionId() != null) {
            live().update(com.stripe.param.SubscriptionUpdateParams.builder().setDefaultPaymentMethod(id).build());
        }
    }

    private void moveTo(Instant time) throws Exception {
        clock = clock.advance(TestClockAdvanceParams.builder().setFrozenTime(time.getEpochSecond()).build());
        Instant giveUp = Instant.now().plus(Duration.ofMinutes(3));
        while (!"ready".equals(clock.getStatus())) {
            assertTrue(Instant.now().isBefore(giveUp), "test clock did not finish: " + clock.getStatus());
            Thread.sleep(2000);
            clock = TestClock.retrieve(clock.getId());
        }
    }

    private void deliverNewEvents() throws Exception {
        Thread.sleep(3000);
        List<Event> mine = new ArrayList<>();
        for (Event event : Event.list(EventListParams.builder().setLimit(100L).build()).getData()) {
            if (event.toJson().contains(user.getStripeCustomerId()) && delivered.add(event.getId())) {
                mine.add(0, event);
            }
        }
        for (Event event : mine) {
            byte[] body = event.toJson().getBytes(StandardCharsets.UTF_8);
            long now = Instant.now().getEpochSecond();
            String signature = Webhook.Util.computeHmacSha256(WEBHOOK_SECRET,
                    now + "." + new String(body, StandardCharsets.UTF_8));
            assertEquals(200, webhooks.handleWebhook(body, "t=" + now + ",v1=" + signature)
                    .getStatusCode().value(), event.getType());
        }
    }

    @Test
    void payRenewFailRecoverAndCancel() throws Exception {
        assertEquals("active", subscribe("pm_card_visa").status());
        assertEquals("classic", live().getBillingMode().getType());
        LocalDateTime firstEnd = user.getSubscriptionCurrentPeriodEnd();
        assertNotNull(firstEnd);
        deliverNewEvents();

        moveTo(Instant.ofEpochSecond(StripeFields.periodEnd(live())).plus(Duration.ofHours(3)));
        deliverNewEvents();
        assertEquals("active", user.getSubscriptionStatus());
        assertTrue(user.getSubscriptionCurrentPeriodEnd().isAfter(firstEnd));
        assertEquals(2, invoices().stream().filter(i -> "paid".equals(i.getStatus())).count());

        useDefaultCard("pm_card_chargeCustomerFail");
        moveTo(Instant.ofEpochSecond(StripeFields.periodEnd(live())).plus(Duration.ofHours(3)));
        deliverNewEvents();
        assertEquals("past_due", user.getSubscriptionStatus());

        useDefaultCard("pm_card_visa");
        invoices().stream().filter(i -> "open".equals(i.getStatus())).findFirst().orElseThrow().pay();
        deliverNewEvents();
        assertEquals("active", user.getSubscriptionStatus());

        service.disableAutoRenew(user);
        assertTrue(live().getCancelAtPeriodEnd());
        service.enableAutoRenew(user);
        assertFalse(live().getCancelAtPeriodEnd());

        service.cancelSubscriptionImmediately(user);
        assertEquals("canceled", live().getStatus());
        deliverNewEvents();
        assertEquals("canceled", user.getSubscriptionStatus());
        assertNull(user.getStripeSubscriptionId());
    }

    @Test
    void declinedCardThenGoodCardPaysOnce() throws Exception {
        assertThrows(CardDeclinedException.class, () -> subscribe("pm_card_chargeCustomerFail"));
        assertNull(user.getStripeSubscriptionId());
        assertEquals("active", subscribe("pm_card_visa").status());
        assertEquals(1, invoices().stream().filter(i -> "paid".equals(i.getStatus())).count());
    }

    @Test
    void cardNeedingBankApprovalReturnsTheBrowserCode() throws Exception {
        String card = PaymentMethod.retrieve("pm_card_authenticationRequired").attach(
                PaymentMethodAttachParams.builder().setCustomer(user.getStripeCustomerId()).build()).getId();
        SubscriptionResult result = service.subscriptionCreator.resultFor(service.subscriptionCreator.create(user,
                SubscriptionCreateParams.builder().setCustomer(user.getStripeCustomerId())
                        .setPaymentBehavior(SubscriptionCreateParams.PaymentBehavior.ALLOW_INCOMPLETE)
                        .addItem(SubscriptionCreateParams.Item.builder().setPrice(monthly.getId()).build())
                        .setDefaultPaymentMethod(card), "bank-approval-" + UUID.randomUUID()));
        assertEquals("incomplete", result.status());
        assertTrue(result.requiresAction());
        assertTrue(result.clientSecret().startsWith("pi_"));
    }

    @Test
    void yearlyPreviewMatchesTheChargeAndTwoClicksAtOncePayOnce() throws Exception {
        assertEquals("active", subscribe("pm_card_visa").status());
        long quoted = (Long) service.previewIntervalChange(user, "annual").get("amount");
        User secondClick = new User();
        secondClick.setId(user.getId());
        secondClick.setUsername(user.getUsername());
        secondClick.setStripeCustomerId(user.getStripeCustomerId());
        secondClick.setStripeSubscriptionId(user.getStripeSubscriptionId());
        secondClick.setSubscriptionStatus("active");
        secondClick.setSubscriptionPlanName("PRO");
        secondClick.setBillingInterval(user.getBillingInterval());

        long paidBefore = totalPaid();
        List<CompletableFuture<Void>> clicks = Stream.of(user, secondClick)
                .map(clicker -> CompletableFuture.runAsync(() -> {
                    try {
                        service.changeSubscriptionInterval(clicker, "annual");
                    } catch (StripeException e) {
                        throw new CompletionException(e);
                    }
                })).toList();
        long succeeded = clicks.stream().filter(click -> click.handle((done, error) -> error == null).join()).count();
        assertTrue(succeeded >= 1);
        assertEquals(paidBefore + quoted, totalPaid());
        assertEquals(yearly.getId(), live().getItems().getData().get(0).getPrice().getId());
    }

    private long totalPaid() throws Exception {
        return invoices().stream().mapToLong(Invoice::getAmountPaid).sum();
    }
}
