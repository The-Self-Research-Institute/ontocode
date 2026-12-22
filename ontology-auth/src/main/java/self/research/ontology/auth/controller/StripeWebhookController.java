package self.research.ontology.auth.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.stripe.Stripe;
import com.stripe.exception.EventDataObjectDeserializationException;
import com.stripe.exception.SignatureVerificationException;
import com.stripe.model.*;
import com.stripe.model.checkout.Session;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import self.research.ontology.auth.model.StripeEvent;
import self.research.ontology.auth.repository.StripeEventRepository;
import self.research.ontology.auth.service.StripeFields;
import self.research.ontology.auth.service.StripeService;

import java.io.IOException;
import java.time.Duration;
import java.time.LocalDateTime;

@RestController
@RequestMapping("/api/billing")
public class StripeWebhookController {

    private static final Logger log = LoggerFactory.getLogger(StripeWebhookController.class);

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Duration STALE_PROCESSING = Duration.ofMinutes(5);

    private final StripeService stripeService;
    private final StripeEventRepository stripeEventRepository;

    public StripeWebhookController(StripeService stripeService, StripeEventRepository stripeEventRepository) {
        this.stripeService = stripeService;
        this.stripeEventRepository = stripeEventRepository;
    }

    @PostMapping("/webhook")
    public ResponseEntity<String> handleWebhook(
            @RequestBody byte[] payload,
            @RequestHeader("Stripe-Signature") String sigHeader) {

        Event event;
        try {
            event = stripeService.constructWebhookEvent(payload, sigHeader);
        } catch (SignatureVerificationException e) {
            log.warn("Stripe webhook signature verification failed: {}", e.getMessage());
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("Invalid signature");
        }

        StripeEvent record = new StripeEvent(event.getId(), event.getType());
        record.setStatus("processing");
        try {
            stripeEventRepository.insert(record);
        } catch (DuplicateKeyException e) {
            if (!stripeEventRepository.claimForRetry(event.getId(), LocalDateTime.now().minus(STALE_PROCESSING))) {
                log.debug("Duplicate Stripe event {} — skipping", event.getId());
                return ResponseEntity.ok("Already processed");
            }
            log.info("Retrying Stripe event {} ({}) that did not finish earlier", event.getId(), event.getType());
            record = stripeEventRepository.findByStripeEventId(event.getId()).orElse(record);
        }

        boolean failed = false;

        try {
            dispatch(event, payload);
            record.setStatus("processed");
            record.setProcessedAt(LocalDateTime.now());
        } catch (Exception e) {
            log.error("Error processing Stripe event {} ({}): {}", event.getId(), event.getType(), e.getMessage(), e);
            failed = true;
            record.setStatus("failed");
            record.setErrorMessage(e.getMessage());
            record.setProcessedAt(LocalDateTime.now());
        }

        try {
            stripeEventRepository.save(record);
        } catch (Exception e) {
            log.error("Failed to persist final status for Stripe event {}: {}", event.getId(), e.getMessage(), e);
            failed = true;
        }
        if (failed) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Processing failed, will retry");
        }
        return ResponseEntity.ok("Received");
    }

    private void dispatch(Event event, byte[] payload) {
        StripeObject stripeObject = deserializeStripeObject(event);
        fillFromOldApiShape(stripeObject, payload);

        switch (event.getType()) {
            case "checkout.session.completed" -> {
                Session session = (Session) stripeObject;
                stripeService.handleCheckoutSessionCompleted(session);
            }
            case "customer.subscription.created" -> {
                Subscription subscription = (Subscription) stripeObject;
                stripeService.handleSubscriptionCreated(subscription);
            }
            case "customer.subscription.updated" -> {
                Subscription subscription = (Subscription) stripeObject;
                stripeService.handleSubscriptionUpdated(subscription);
            }
            case "customer.subscription.trial_will_end" -> {
                Subscription subscription = (Subscription) stripeObject;
                stripeService.handleTrialWillEnd(subscription);
            }
            case "customer.subscription.deleted" -> {
                Subscription subscription = (Subscription) stripeObject;
                stripeService.handleSubscriptionDeleted(subscription);
            }
            case "invoice.payment_succeeded" -> {
                Invoice invoice = (Invoice) stripeObject;
                stripeService.handleInvoicePaymentSucceeded(invoice);
            }
            case "invoice.paid" -> {
                Invoice invoice = (Invoice) stripeObject;
                stripeService.handleInvoicePaymentSucceeded(invoice);
            }
            case "invoice.payment_failed" -> {
                Invoice invoice = (Invoice) stripeObject;
                stripeService.handleInvoicePaymentFailed(invoice);
            }
            case "invoice.payment_action_required" -> {
                Invoice invoice = (Invoice) stripeObject;
                stripeService.handleInvoicePaymentActionRequired(invoice);
            }
            default -> log.debug("Unhandled Stripe event type: {}", event.getType());
        }
    }

    private void fillFromOldApiShape(StripeObject stripeObject, byte[] payload) {
        boolean invoiceNeedsId = stripeObject instanceof Invoice invoice && StripeFields.subscriptionId(invoice) == null;
        boolean subscriptionNeedsEnd = stripeObject instanceof Subscription subscription
                && StripeFields.periodEnd(subscription) == null;
        if (!invoiceNeedsId && !subscriptionNeedsEnd) {
            return;
        }
        try {
            JsonNode raw = JSON.readTree(payload).path("data").path("object");
            if (invoiceNeedsId && !raw.path("subscription").asText("").isBlank()) {
                StripeFields.setSubscriptionId((Invoice) stripeObject, raw.path("subscription").asText());
            }
            if (subscriptionNeedsEnd && raw.path("current_period_end").isNumber()) {
                StripeFields.setPeriodEnd((Subscription) stripeObject, raw.path("current_period_end").asLong());
            }
        } catch (IOException e) {
            log.warn("Could not read the older fields from the webhook body: {}", e.getMessage());
        }
    }

    private StripeObject deserializeStripeObject(Event event) {
        EventDataObjectDeserializer deserializer = event.getDataObjectDeserializer();
        if (deserializer.getObject().isPresent()) {
            return deserializer.getObject().get();
        }

        log.warn(
                "Stripe webhook {} ({}) API version {} does not match stripe-java {}; deserializing from raw JSON",
                event.getId(),
                event.getType(),
                event.getApiVersion(),
                Stripe.API_VERSION
        );

        try {
            return deserializer.deserializeUnsafe();
        } catch (EventDataObjectDeserializationException e) {
            throw new IllegalStateException(
                    "Could not deserialize Stripe event object for type: " + event.getType(),
                    e
            );
        }
    }
}
