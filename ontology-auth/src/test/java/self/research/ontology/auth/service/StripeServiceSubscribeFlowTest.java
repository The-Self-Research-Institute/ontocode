package self.research.ontology.auth.service;

import com.stripe.Stripe;
import com.stripe.exception.StripeException;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import self.research.ontology.auth.model.User;
import self.research.ontology.auth.repository.EmailLogRepository;
import self.research.ontology.auth.repository.StripeUnmatchedInvoiceRepository;
import self.research.ontology.auth.repository.UserRepository;
import self.research.ontology.auth.repository.WorkspaceRepository;

import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class StripeServiceSubscribeFlowTest {

    private HttpServer server;
    private final Map<String, String> routes = new HashMap<>();
    private final List<String> requests = Collections.synchronizedList(new ArrayList<>());
    private final List<String> bodies = Collections.synchronizedList(new ArrayList<>());
    private final List<String> createKeys = Collections.synchronizedList(new ArrayList<>());
    private String previousBase;
    private String previousKey;
    private UserRepository users;
    private StripeService service;
    private User user;

    @BeforeEach
    void setUp() throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", ex -> {
            String key = ex.getRequestMethod() + " " + ex.getRequestURI().getPath();
            requests.add(key);
            bodies.add(key + " " + URLDecoder.decode(
                    new String(ex.getRequestBody().readAllBytes(), StandardCharsets.UTF_8), StandardCharsets.UTF_8));
            if ("POST /v1/subscriptions".equals(key)) {
                createKeys.add(ex.getRequestHeaders().getFirst("Idempotency-Key"));
            }
            String body = routes.get(key);
            byte[] bytes = (body != null ? body : "{\"error\":{\"message\":\"unrouted\"}}")
                    .getBytes(StandardCharsets.UTF_8);
            ex.getResponseHeaders().add("Content-Type", "application/json");
            ex.sendResponseHeaders(body != null ? 200 : 404, bytes.length);
            ex.getResponseBody().write(bytes);
            ex.close();
        });
        server.start();
        previousBase = Stripe.getApiBase();
        previousKey = Stripe.apiKey;
        Stripe.overrideApiBase("http://127.0.0.1:" + server.getAddress().getPort());
        Stripe.apiKey = "sk_test_fake";

        users = mock(UserRepository.class);
        service = new StripeService(users, mock(WorkspaceRepository.class), mock(WorkspaceService.class),
                mock(EmailService.class), mock(EmailLogRepository.class), mock(StripeUnmatchedInvoiceRepository.class));
        service.subscriptionCreator = new NewSubscriptionCreator(new StripeSubscriptionApi());
        ReflectionTestUtils.setField(service, "priceProMonthly", "price_pro_m");
        ReflectionTestUtils.setField(service, "trialPeriodDays", 0L);

        user = new User();
        user.setId("u1");
        user.setUsername("alice");
        user.setStripeCustomerId("cus_1");
        when(users.findById("u1")).thenReturn(Optional.of(user));
        when(users.tryClaimSubscriptionCreationLock(eq("u1"), any(), any())).thenReturn(true);

        routes.put("GET /v1/setup_intents/seti_1",
                "{\"id\":\"seti_1\",\"object\":\"setup_intent\",\"status\":\"succeeded\","
                        + "\"customer\":\"cus_1\",\"payment_method\":\"pm_1\"}");
        routes.put("GET /v1/customers/cus_1", "{\"id\":\"cus_1\",\"object\":\"customer\"}");
        routes.put("POST /v1/customers/cus_1", "{\"id\":\"cus_1\",\"object\":\"customer\"}");
    }

    @AfterEach
    void tearDown() {
        server.stop(0);
        Stripe.overrideApiBase(previousBase);
        Stripe.apiKey = previousKey;
    }

    private String subscriptionJson(String id, String status, String piStatus) {
        String invoice = piStatus == null ? "null" : "\"in_1\"";
        if (piStatus != null) {
            routes.put("GET /v1/invoices/in_1", "{\"id\":\"in_1\",\"object\":\"invoice\",\"payments\":{"
                    + "\"object\":\"list\",\"data\":[{\"id\":\"inpay_1\",\"object\":\"invoice_payment\","
                    + "\"is_default\":true,\"status\":\"open\",\"payment\":{\"type\":\"payment_intent\","
                    + "\"payment_intent\":{\"id\":\"pi_1\",\"object\":\"payment_intent\",\"status\":\"" + piStatus
                    + "\",\"client_secret\":\"pi_1_secret_fake\"}}}]}}");
        }
        return "{\"id\":\"" + id + "\",\"object\":\"subscription\",\"status\":\"" + status
                + "\",\"customer\":\"cus_1\",\"latest_invoice\":" + invoice + "}";
    }

    private SubscriptionResult subscribe() throws Exception {
        return service.createSubscriptionAfterSetup(user, "seti_1", "PRO", "monthly", null);
    }

    @Test
    void threeDsReturnsRequiresActionWithSecretAndReleasesLock() throws Exception {
        routes.put("POST /v1/subscriptions", subscriptionJson("sub_new", "incomplete", "requires_action"));
        SubscriptionResult result = subscribe();
        assertTrue(result.requiresAction());
        assertEquals("pi_1_secret_fake", result.clientSecret());
        assertEquals("incomplete", result.status());
        assertEquals("sub_new", user.getStripeSubscriptionId());
        verify(users).releaseSubscriptionCreationLock("u1");
    }

    @Test
    void activeSubscriptionDoesNotRequireActionAndReleasesLock() throws Exception {
        routes.put("POST /v1/subscriptions", subscriptionJson("sub_new", "active", "succeeded"));
        SubscriptionResult result = subscribe();
        assertFalse(result.requiresAction());
        assertEquals("active", result.status());
        verify(users).releaseSubscriptionCreationLock("u1");
    }

    @Test
    void declinedCardCancelsNewSubscriptionSavesNothingAndReleasesLock() {
        routes.put("POST /v1/subscriptions", subscriptionJson("sub_new", "incomplete", "requires_payment_method"));
        routes.put("DELETE /v1/subscriptions/sub_new", subscriptionJson("sub_new", "canceled", null));
        CardDeclinedException e = assertThrows(CardDeclinedException.class, this::subscribe);
        assertEquals("Your card was declined. Use a different card and try again.", e.getMessage());
        assertTrue(requests.contains("DELETE /v1/subscriptions/sub_new"));
        verify(users, never()).save(any());
        verify(users).releaseSubscriptionCreationLock("u1");
    }

    @Test
    void staleCancelFailureCreatesNothingAndReleasesLock() {
        user.setStripeSubscriptionId("sub_old");
        routes.put("GET /v1/subscriptions/sub_old", subscriptionJson("sub_old", "incomplete", null));
        assertThrows(IllegalStateException.class, this::subscribe);
        assertFalse(requests.contains("POST /v1/subscriptions"));
        verify(users, never()).save(any());
        verify(users).releaseSubscriptionCreationLock("u1");
    }

    @Test
    void staleIncompleteIsCancelledThenNewIsCreated() throws Exception {
        user.setStripeSubscriptionId("sub_old");
        routes.put("GET /v1/subscriptions/sub_old", subscriptionJson("sub_old", "incomplete", null));
        routes.put("DELETE /v1/subscriptions/sub_old", subscriptionJson("sub_old", "canceled", null));
        routes.put("POST /v1/subscriptions", subscriptionJson("sub_new", "active", "succeeded"));
        SubscriptionResult result = subscribe();
        assertEquals("sub_new", result.subscriptionId());
        assertEquals("sub_new", user.getStripeSubscriptionId());
        assertTrue(requests.indexOf("DELETE /v1/subscriptions/sub_old")
                < requests.indexOf("POST /v1/subscriptions"));
        verify(users).releaseSubscriptionCreationLock("u1");
    }

    @Test
    void failedPaymentLookupSavesNothingAndTheRetryReusesTheSameRequestKey() throws Exception {
        routes.put("POST /v1/subscriptions", subscriptionJson("sub_new", "incomplete", "requires_action"));
        String invoice = routes.remove("GET /v1/invoices/in_1");
        assertThrows(StripeException.class, this::subscribe);
        verify(users, never()).save(any());
        verify(users).releaseSubscriptionCreationLock("u1");

        routes.put("GET /v1/invoices/in_1", invoice);
        assertTrue(subscribe().requiresAction());
        assertEquals(2, createKeys.size());
        assertEquals(createKeys.get(0), createKeys.get(1));
    }

    @Test
    void newSubscriptionAsksStripeForClassicBilling() throws Exception {
        routes.put("POST /v1/subscriptions", subscriptionJson("sub_new", "active", null));
        subscribe();
        assertTrue(bodies.stream().anyMatch(b -> b.startsWith("POST /v1/subscriptions ")
                && b.contains("billing_mode[type]=classic")), bodies.toString());
    }

    @Test
    void cardSetupAllowsCardsOnlyWithTheNewParameter() throws Exception {
        routes.put("POST /v1/setup_intents", "{\"id\":\"seti_2\",\"object\":\"setup_intent\",\"client_secret\":\"s\"}");
        assertEquals("s", service.createSetupIntent(user));
        String sent = bodies.get(bodies.size() - 1);
        assertTrue(sent.contains("allowed_payment_method_types[0]=card"), sent);
        assertFalse(sent.contains("&payment_method_types") || sent.contains(" payment_method_types"), sent);
    }

    @Test
    void yearlyPreviewAndSwitchAskForTheSameChange() throws Exception {
        user.setStripeSubscriptionId("sub_1");
        user.setSubscriptionStatus("active");
        user.setSubscriptionPlanName("PRO");
        user.setBillingInterval("monthly");
        ReflectionTestUtils.setField(service, "priceProYearly", "price_pro_y");
        String subscription = "{\"id\":\"sub_1\",\"object\":\"subscription\",\"status\":\"active\",\"items\":{"
                + "\"object\":\"list\",\"data\":[{\"id\":\"si_1\",\"object\":\"subscription_item\","
                + "\"current_period_end\":4102444800,\"price\":{\"id\":\"price_pro_y\",\"object\":\"price\"}}]}}";
        routes.put("GET /v1/subscriptions/sub_1", subscription);
        routes.put("POST /v1/subscriptions/sub_1", subscription);
        routes.put("POST /v1/invoices/create_preview",
                "{\"object\":\"invoice\",\"amount_due\":18000,\"currency\":\"usd\"}");

        assertEquals(18000L, service.previewIntervalChange(user, "annual").get("amount"));
        String preview = bodies.get(bodies.size() - 1);
        service.changeSubscriptionInterval(user, "annual");
        String change = bodies.stream().filter(b -> b.startsWith("POST /v1/subscriptions/sub_1 "))
                .findFirst().orElseThrow();

        for (String part : List.of("subscription_details[items][0][id]=si_1",
                "subscription_details[items][0][price]=price_pro_y",
                "subscription_details[proration_behavior]=always_invoice",
                "subscription_details[billing_cycle_anchor][type]=now")) {
            assertTrue(preview.contains(part), preview);
        }
        for (String part : List.of("items[0][id]=si_1", "items[0][price]=price_pro_y",
                "proration_behavior=always_invoice", "billing_cycle_anchor[type]=now")) {
            assertTrue(change.contains(part), change);
        }
        assertEquals(LocalDateTime.of(2100, 1, 1, 0, 0), user.getSubscriptionCurrentPeriodEnd());
    }

    @Test
    void lockNotClaimedThrowsAndDoesNotTouchStripeOrReleaseSomeoneElsesLock() {
        when(users.tryClaimSubscriptionCreationLock(eq("u1"), any(), any())).thenReturn(false);
        assertThrows(IllegalStateException.class, this::subscribe);
        assertTrue(requests.isEmpty());
        verify(users, never()).releaseSubscriptionCreationLock(any());
    }
}
