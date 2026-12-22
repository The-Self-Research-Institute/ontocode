package self.research.ontology.auth.controller;

import com.stripe.Stripe;
import com.stripe.model.Event;
import com.stripe.model.Invoice;
import com.stripe.model.Subscription;
import com.stripe.net.ApiResource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentMatcher;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import self.research.ontology.auth.model.StripeEvent;
import self.research.ontology.auth.repository.JdbcStripeEventRepository;
import self.research.ontology.auth.service.StripeFields;
import self.research.ontology.auth.service.StripeService;
import self.research.ontology.common.db.testing.EmbeddedTestDatabase;

import java.time.LocalDateTime;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class StripeWebhookRetryTest {

    private final JdbcTemplate jdbc = EmbeddedTestDatabase.jdbc();
    private final JdbcStripeEventRepository events = new JdbcStripeEventRepository(jdbc);
    private final StripeService stripe = mock(StripeService.class);
    private final StripeWebhookController controller = new StripeWebhookController(stripe, events);

    @BeforeEach
    void clean() {
        jdbc.update("delete from stripe_event");
    }

    private Event invoiceEvent(String id) {
        String json = "{\"id\":\"" + id + "\",\"object\":\"event\",\"type\":\"invoice.paid\","
                + "\"api_version\":\"2099-01-01\",\"data\":{\"object\":{\"id\":\"in_1\",\"object\":\"invoice\"}}}";
        return ApiResource.GSON.fromJson(json, Event.class);
    }

    private ResponseEntity<String> deliver(Event event) throws Exception {
        when(stripe.constructWebhookEvent(any(), any())).thenReturn(event);
        return controller.handleWebhook(new byte[0], "sig");
    }

    @Test
    void failedProcessingAnswersServerErrorSoStripeRetries() throws Exception {
        doThrow(new IllegalStateException("db down")).when(stripe).handleInvoicePaymentSucceeded(any());
        ResponseEntity<String> response = deliver(invoiceEvent("evt_a"));
        assertEquals(500, response.getStatusCode().value());
        assertEquals("failed", events.findByStripeEventId("evt_a").orElseThrow().getStatus());
    }

    @Test
    void redeliveryOfFailedEventRunsAgainAndSucceeds() throws Exception {
        doThrow(new IllegalStateException("db down")).doNothing().when(stripe).handleInvoicePaymentSucceeded(any());
        assertEquals(500, deliver(invoiceEvent("evt_b")).getStatusCode().value());
        assertEquals(200, deliver(invoiceEvent("evt_b")).getStatusCode().value());
        StripeEvent stored = events.findByStripeEventId("evt_b").orElseThrow();
        assertEquals("processed", stored.getStatus());
        assertEquals(1, jdbc.queryForObject("select count(*) from stripe_event where stripe_event_id = 'evt_b'",
                Integer.class));
    }

    @Test
    void redeliveryOfProcessedEventDoesNotRunAgain() throws Exception {
        assertEquals(200, deliver(invoiceEvent("evt_c")).getStatusCode().value());
        assertEquals("Already processed", deliver(invoiceEvent("evt_c")).getBody());
        org.mockito.Mockito.verify(stripe, org.mockito.Mockito.times(1)).handleInvoicePaymentSucceeded(any());
    }

    @Test
    void eventStuckInProcessingForTooLongIsRetried() throws Exception {
        StripeEvent stuck = new StripeEvent("evt_d", "invoice.paid");
        stuck.setStatus("processing");
        stuck.setReceivedAt(LocalDateTime.now().minusMinutes(30));
        events.insert(stuck);
        assertEquals(200, deliver(invoiceEvent("evt_d")).getStatusCode().value());
        assertEquals("processed", events.findByStripeEventId("evt_d").orElseThrow().getStatus());
    }

    @Test
    void subscriptionIdNestedUnderParentInTheNewApiShapeIsPassedToTheHandler() throws Exception {
        String body = "{\"id\":\"evt_e\",\"object\":\"event\",\"type\":\"invoice.paid\",\"api_version\":\"2099-01-01\","
                + "\"data\":{\"object\":{\"id\":\"in_1\",\"object\":\"invoice\","
                + "\"parent\":{\"subscription_details\":{\"subscription\":\"sub_nested\"}}}}}";
        Event event = ApiResource.GSON.fromJson(body, Event.class);
        when(stripe.constructWebhookEvent(any(), any())).thenReturn(event);
        assertEquals(200, controller.handleWebhook(body.getBytes(java.nio.charset.StandardCharsets.UTF_8), "sig")
                .getStatusCode().value());
        org.mockito.ArgumentCaptor<com.stripe.model.Invoice> seen =
                org.mockito.ArgumentCaptor.forClass(com.stripe.model.Invoice.class);
        org.mockito.Mockito.verify(stripe).handleInvoicePaymentSucceeded(seen.capture());
        assertEquals("sub_nested", StripeFields.subscriptionId(seen.getValue()));
    }

    private void deliverBody(String type, String apiVersion, String object) throws Exception {
        String body = "{\"id\":\"evt_" + type + apiVersion + "\",\"object\":\"event\",\"type\":\"" + type
                + "\",\"api_version\":\"" + apiVersion + "\",\"data\":{\"object\":" + object + "}}";
        when(stripe.constructWebhookEvent(any(), any())).thenReturn(ApiResource.GSON.fromJson(body, Event.class));
        assertEquals(200, controller.handleWebhook(body.getBytes(java.nio.charset.StandardCharsets.UTF_8), "sig")
                .getStatusCode().value());
    }

    @Test
    void everyInvoiceEventCarriesItsSubscriptionInBothFormats() throws Exception {
        String oldShape = "{\"id\":\"in_1\",\"object\":\"invoice\",\"subscription\":\"sub_1\"}";
        String newShape = "{\"id\":\"in_1\",\"object\":\"invoice\",\"parent\":{\"type\":\"subscription_details\","
                + "\"subscription_details\":{\"subscription\":\"sub_1\"}}}";
        for (String type : List.of("invoice.paid", "invoice.payment_succeeded", "invoice.payment_failed",
                "invoice.payment_action_required")) {
            deliverBody(type, "2024-06-20", oldShape);
            deliverBody(type, Stripe.API_VERSION, newShape);
        }
        ArgumentMatcher<Invoice> hasId = invoice -> "sub_1".equals(StripeFields.subscriptionId(invoice));
        verify(stripe, times(4)).handleInvoicePaymentSucceeded(argThat(hasId));
        verify(stripe, times(2)).handleInvoicePaymentFailed(argThat(hasId));
        verify(stripe, times(2)).handleInvoicePaymentActionRequired(argThat(hasId));
    }

    @Test
    void everySubscriptionEventCarriesItsEndDateInBothFormats() throws Exception {
        String oldShape = "{\"id\":\"sub_1\",\"object\":\"subscription\",\"current_period_end\":1798675200,"
                + "\"items\":{\"object\":\"list\",\"data\":[{\"id\":\"si_1\",\"object\":\"subscription_item\"}]}}";
        String newShape = "{\"id\":\"sub_1\",\"object\":\"subscription\",\"items\":{\"object\":\"list\",\"data\":["
                + "{\"id\":\"si_1\",\"object\":\"subscription_item\",\"current_period_end\":1798675200}]}}";
        for (String type : List.of("customer.subscription.created", "customer.subscription.updated",
                "customer.subscription.deleted", "customer.subscription.trial_will_end")) {
            deliverBody(type, "2024-06-20", oldShape);
            deliverBody(type, Stripe.API_VERSION, newShape);
        }
        ArgumentMatcher<Subscription> hasEnd = sub -> Long.valueOf(1798675200L).equals(StripeFields.periodEnd(sub));
        verify(stripe, times(2)).handleSubscriptionCreated(argThat(hasEnd));
        verify(stripe, times(2)).handleSubscriptionUpdated(argThat(hasEnd));
        verify(stripe, times(2)).handleSubscriptionDeleted(argThat(hasEnd));
        verify(stripe, times(2)).handleTrialWillEnd(argThat(hasEnd));
    }

    @Test
    void completedCheckoutIsReadInBothFormats() throws Exception {
        String session = "{\"id\":\"cs_1\",\"object\":\"checkout.session\",\"subscription\":\"sub_1\"}";
        deliverBody("checkout.session.completed", "2024-06-20", session);
        deliverBody("checkout.session.completed", Stripe.API_VERSION, session);
        verify(stripe, times(2)).handleCheckoutSessionCompleted(argThat(s -> "sub_1".equals(s.getSubscription())));
    }
}
