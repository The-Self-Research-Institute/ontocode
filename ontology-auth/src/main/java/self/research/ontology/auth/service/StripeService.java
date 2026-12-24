package self.research.ontology.auth.service;

import com.stripe.Stripe;
import com.stripe.exception.SignatureVerificationException;
import com.stripe.exception.StripeException;
import com.stripe.model.*;
import com.stripe.model.checkout.Session;
import com.stripe.net.Webhook;
import com.stripe.param.*;
import com.stripe.param.checkout.SessionCreateParams;
import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import self.research.ontology.auth.model.EmailLog;
import self.research.ontology.auth.model.StripeUnmatchedInvoice;
import self.research.ontology.auth.repository.EmailLogRepository;
import self.research.ontology.auth.repository.StripeUnmatchedInvoiceRepository;
import org.springframework.stereotype.Service;
import self.research.ontology.auth.model.User;
import self.research.ontology.auth.model.Workspace;
import self.research.ontology.auth.repository.UserRepository;
import self.research.ontology.auth.repository.WorkspaceRepository;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

@Service
public class StripeService {

    private static final Logger log = LoggerFactory.getLogger(StripeService.class);

    @Value("${stripe.api.secret-key}")
    private String stripeSecretKey;

    @Value("${stripe.api.publishable-key}")
    private String stripePublishableKey;

    @Value("${stripe.webhook.secret}")
    private String webhookSecret;

    @Value("${stripe.price.pro-monthly}")
    private String priceProMonthly;

    @Value("${stripe.price.pro-yearly}")
    private String priceProYearly;

    @Value("${stripe.price.enterprise-monthly}")
    private String priceEnterpriseMonthly;

    @Value("${stripe.price.enterprise-yearly}")
    private String priceEnterpriseYearly;

    @Value("${stripe.trial-period-days:14}")
    private Long trialPeriodDays;

    @Value("${app.base-url}")

    private String baseUrl;

    private static final DateTimeFormatter DATE_FMT = DateTimeFormatter.ofPattern("MMMM d, yyyy");

    @org.springframework.beans.factory.annotation.Autowired
    NewSubscriptionCreator subscriptionCreator;

    @org.springframework.beans.factory.annotation.Autowired
    StripeRenewalGuard renewalGuard = new StripeRenewalGuard(new StripeSubscriptionApi());

    private final UserRepository userRepository;
    private final WorkspaceRepository workspaceRepository;
    private final WorkspaceService workspaceService;
    private final EmailService emailService;
    private final EmailLogRepository emailLogs;
    private final StripeUnmatchedInvoiceRepository unmatchedInvoices;

    public StripeService(UserRepository userRepository, WorkspaceRepository workspaceRepository,
                         WorkspaceService workspaceService, EmailService emailService, EmailLogRepository emailLogs,
                         StripeUnmatchedInvoiceRepository unmatchedInvoices) {
        this.userRepository = userRepository;
        this.workspaceRepository = workspaceRepository;
        this.workspaceService = workspaceService;
        this.emailService = emailService;
        this.emailLogs = emailLogs;
        this.unmatchedInvoices = unmatchedInvoices;
    }

    @PostConstruct
    public void init() {
        if (stripeSecretKey == null || stripeSecretKey.isBlank()) {
            throw new IllegalStateException(
                "[SECURITY] stripe.api.secret-key (STRIPE_SECRET_KEY) must be set.");
        }
        if (webhookSecret == null || webhookSecret.isBlank()) {
            throw new IllegalStateException(
                "[SECURITY] stripe.webhook.secret (STRIPE_WEBHOOK_SECRET) must be set.");
        }
        if (baseUrl == null || baseUrl.isBlank()) {
            throw new IllegalStateException(
                "[SECURITY] app.base-url (APP_BASE_URL) must be set.");
        }
        validatePriceId("STRIPE_PRICE_PRO_MONTHLY", priceProMonthly);
        validatePriceId("STRIPE_PRICE_PRO_YEARLY", priceProYearly);
        validatePriceId("STRIPE_PRICE_ENTERPRISE_MONTHLY", priceEnterpriseMonthly);
        validatePriceId("STRIPE_PRICE_ENTERPRISE_YEARLY", priceEnterpriseYearly);
        Stripe.apiKey = stripeSecretKey;
        log.info("StripeService initialised — base URL: {}", baseUrl);
    }

    private void validatePriceId(String envName, String value) {
        if (value == null || value.isBlank()) {
            throw new IllegalStateException("[CONFIG] " + envName + " must be set to a Stripe Price ID.");
        }
        String trimmed = value.trim();
        if (!trimmed.startsWith("price_")) {
            throw new IllegalStateException("[CONFIG] " + envName + " must start with 'price_'.");
        }
        String lower = trimmed.toLowerCase();
        if (lower.contains("replace") || lower.contains("_here") || lower.contains("placeholder")) {
            throw new IllegalStateException("[CONFIG] " + envName + " is still a placeholder. Set a real Stripe Price ID.");
        }
    }

    public Customer getOrCreateCustomer(User user) throws StripeException {
        if (user.getStripeCustomerId() != null) {
            return Customer.retrieve(user.getStripeCustomerId());
        }

        CustomerCreateParams params = CustomerCreateParams.builder()
                .setEmail(user.getEmail())
                .setName(user.getUsername())
                .putMetadata("userId", user.getId())
                .putMetadata("username", user.getUsername())
                .build();

        Customer customer = Customer.create(params);
        user.setStripeCustomerId(customer.getId());
        userRepository.save(user);
        log.info("Created Stripe customer {} for user {}", customer.getId(), user.getUsername());
        return customer;
    }

    public String createSetupIntent(User user) throws StripeException {
        Customer customer = getOrCreateCustomer(user);

        SetupIntentCreateParams params = SetupIntentCreateParams.builder()
                .setCustomer(customer.getId())
                .setUsage(SetupIntentCreateParams.Usage.OFF_SESSION)
                .addAllowedPaymentMethodType(SetupIntentCreateParams.AllowedPaymentMethodType.CARD)
                .putMetadata("userId", user.getId())
                .build();

        SetupIntent intent = SetupIntent.create(params);
        log.info("Created SetupIntent {} for user {}", intent.getId(), user.getUsername());
        return intent.getClientSecret();
    }

    public SubscriptionResult createSubscriptionAfterSetup(User user, String setupIntentId,
            String planName, String interval, String workspaceId) throws StripeException {

        if (!tryClaimSubscriptionCreationLock(user.getId())) {
            throw new IllegalStateException(
                    "Your previous subscription request is still being processed. " +
                    "Please wait a moment, refresh, and check your billing page before retrying.");
        }
        try {

            user = userRepository.findById(user.getId())
                    .orElseThrow(() -> new IllegalStateException("Authenticated user not found in database"));

            validateAllowedPlanChange(user, planName, interval);

            boolean hasExistingSub = user.getStripeSubscriptionId() != null && !user.getStripeSubscriptionId().isBlank();
            String existingStatus = user.getSubscriptionStatus() != null ? user.getSubscriptionStatus() : "";
            boolean existingIsActiveLike =
                    "active".equalsIgnoreCase(existingStatus) || "trialing".equalsIgnoreCase(existingStatus);

            SetupIntent setupIntent = SetupIntent.retrieve(setupIntentId);
            if (!"succeeded".equals(setupIntent.getStatus())) {
                throw new IllegalStateException("Card setup not completed. Status: " + setupIntent.getStatus());
            }
            assertSetupIntentBelongsToUser(user, setupIntent);
            String paymentMethodId = setupIntent.getPaymentMethod();

            Customer customer = Customer.retrieve(user.getStripeCustomerId());
            customer.update(CustomerUpdateParams.builder()
                    .setInvoiceSettings(CustomerUpdateParams.InvoiceSettings.builder()
                            .setDefaultPaymentMethod(paymentMethodId)
                            .build())
                    .build());

            String priceId = resolvePriceId(planName, interval);

            com.stripe.model.Subscription subscription;
            if (hasExistingSub && existingIsActiveLike) {

                subscription = Subscription.retrieve(user.getStripeSubscriptionId());
                if (subscription.getItems() == null || subscription.getItems().getData() == null || subscription.getItems().getData().isEmpty()) {
                    throw new IllegalStateException("Existing subscription has no items to update.");
                }

                String itemId = subscription.getItems().getData().get(0).getId();
                String idempotencyKey = "sub-update-immediate-v2-" + user.getId() + "-" + subscription.getId() + "-" + priceId + "-" + setupIntentId;

                boolean switchingToAnnualFromMonthly = "yearly".equalsIgnoreCase(interval)
                        && "monthly".equalsIgnoreCase(user.getBillingInterval());

                SubscriptionUpdateParams.Builder paramsBuilder = SubscriptionUpdateParams.builder()
                        .setDefaultPaymentMethod(paymentMethodId)
                        .addItem(
                                SubscriptionUpdateParams.Item.builder()
                                        .setId(itemId)
                                        .setPrice(priceId)
                                        .build()
                        )

                        .setCancelAtPeriodEnd(false)
                        .setProrationBehavior(SubscriptionUpdateParams.ProrationBehavior.ALWAYS_INVOICE)
                        .setPaymentBehavior(SubscriptionUpdateParams.PaymentBehavior.ERROR_IF_INCOMPLETE)
                        .putMetadata("planName", planName.toUpperCase())
                        .putMetadata("billingInterval", interval.toLowerCase())
                        .putMetadata("workspaceId", workspaceId != null ? workspaceId : "");

                if (switchingToAnnualFromMonthly) {
                    paramsBuilder.setBillingCycleAnchor(anchorNow());
                }

                if ("trialing".equalsIgnoreCase(subscription.getStatus())) {
                    paramsBuilder.setTrialEnd(Instant.now().getEpochSecond());
                }

                subscription = subscription.update(
                        paramsBuilder.build(),
                        com.stripe.net.RequestOptions.builder().setIdempotencyKey(idempotencyKey).build()
                );
                log.info("Updated subscription {} for user {} to {}/{}",
                        subscription.getId(), user.getUsername(), planName.toUpperCase(), interval);
            } else {

                SubscriptionCreateParams.Builder createParams = SubscriptionCreateParams.builder()
                        .setCustomer(customer.getId())
                        .addItem(SubscriptionCreateParams.Item.builder().setPrice(priceId).build())
                        .setDefaultPaymentMethod(paymentMethodId)
                        .putMetadata("userId", user.getId())
                        .putMetadata("planName", planName.toUpperCase())
                        .putMetadata("billingInterval", interval.toLowerCase())
                        .putMetadata("workspaceId", workspaceId != null ? workspaceId : "");

                boolean hadPriorSubscription = user.getStripeSubscriptionId() != null
                        && !user.getStripeSubscriptionId().isBlank();
                boolean firstEverSubscription = !user.isHasUsedFreeTrial()
                        && user.getFirstSubscriptionAt() == null
                        && !hadPriorSubscription;
                boolean trialEligible = firstEverSubscription
                        && trialPeriodDays != null && trialPeriodDays > 0L
                        && !"ENTERPRISE".equalsIgnoreCase(planName);
                if (trialEligible) {
                    createParams.setTrialPeriodDays(trialPeriodDays);
                    log.info("Granting {}-day trial to user {} (first ever subscription)",
                            trialPeriodDays, user.getUsername());
                } else {
                    log.info("Skipping trial for user {} (hasUsedFreeTrial={}, firstSubscriptionAt={}, hadPriorSub={}, plan={}). " +
                            "Card will be charged immediately.",
                            user.getUsername(), user.isHasUsedFreeTrial(), user.getFirstSubscriptionAt(), hadPriorSubscription, planName);
                }

                subscription = subscriptionCreator.create(user, createParams, setupIntentId);

                user.setHasUsedFreeTrial(true);
                if (user.getFirstSubscriptionAt() == null) {
                    user.setFirstSubscriptionAt(LocalDateTime.now());
                }
            }

            applySubscriptionSnapshotToUser(user, subscription, planName, interval);
            userRepository.save(user);

            workspaceService.syncWorkspacesToOwnerPlan(user);

            log.info("Subscription {} ({}) created for user {} / workspace {}",
                    subscription.getId(), subscription.getStatus(), user.getUsername(), workspaceId);
            return subscriptionCreator.resultFor(subscription);
        } finally {
            releaseSubscriptionCreationLock(user.getId());
        }
    }

    public void updateDefaultPaymentMethod(User user, String setupIntentId, String workspaceId) throws StripeException {
        SetupIntent setupIntent = SetupIntent.retrieve(setupIntentId);
        if (!"succeeded".equals(setupIntent.getStatus())) {
            throw new IllegalStateException("Card setup not completed. Status: " + setupIntent.getStatus());
        }
        assertSetupIntentBelongsToUser(user, setupIntent);
        String paymentMethodId = setupIntent.getPaymentMethod();

        Customer customer = Customer.retrieve(user.getStripeCustomerId());
        customer.update(CustomerUpdateParams.builder()
                .setInvoiceSettings(CustomerUpdateParams.InvoiceSettings.builder()
                        .setDefaultPaymentMethod(paymentMethodId)
                        .build())
                .build());

        String subId = null;
        if (workspaceId != null && !workspaceId.isBlank()) {
            Optional<Workspace> wsOpt = workspaceRepository.findByWorkspaceId(workspaceId);
            if (wsOpt.isPresent()) {
                subId = wsOpt.get().getStripeSubscriptionId();
            }
        }
        if (subId == null) {
            subId = user.getStripeSubscriptionId();
        }
        if (subId != null) {
            Subscription subscription = Subscription.retrieve(subId);
            subscription.update(SubscriptionUpdateParams.builder()
                    .setDefaultPaymentMethod(paymentMethodId)
                    .build());
        }
        log.info("Updated default payment method to {} for user {}", paymentMethodId, user.getUsername());
    }

    public void cancelWorkspaceSubscription(User user, String workspaceId) throws StripeException {
        Workspace workspace = workspaceRepository.findByWorkspaceId(workspaceId)
                .orElseThrow(() -> new IllegalStateException("Workspace not found"));

        String subId = workspace.getStripeSubscriptionId();
        if (subId == null) {
            throw new IllegalStateException("This workspace does not have an active subscription.");
        }

        Subscription subscription = Subscription.retrieve(subId);
        subscription.cancel();

        workspace.setBillingStatus("CANCELED");
        workspace.setStripeSubscriptionId(null);
        workspace.setCollaborationEnabled(false);
        workspaceRepository.save(workspace);

        if (subId.equals(user.getStripeSubscriptionId())) {
            user.setSubscriptionStatus("canceled");
            user.setAutoRenewEnabled(false);
            user.setSubscriptionCanceledAt(LocalDateTime.now());
            userRepository.save(user);
            workspaceService.syncWorkspacesToOwnerPlan(user);
        }
        log.info("Subscription {} canceled for workspace {} by user {}", subId, workspaceId, user.getUsername());
    }

    public void cancelAccountSubscription(User user) throws StripeException {
        disableAutoRenew(user);
        log.info("Account subscription {} scheduled to cancel at period end for user {}",
                user.getStripeSubscriptionId(), user.getUsername());
    }

    public String createCheckoutSession(User user, String planName, String interval, String workspaceId) throws StripeException {
        validateAllowedPlanChange(user, planName, interval);

        String priceId = resolvePriceId(planName, interval);
        Customer customer = getOrCreateCustomer(user);

        SessionCreateParams.SubscriptionData.Builder subData = SessionCreateParams.SubscriptionData.builder()
                .setBillingMode(SessionCreateParams.SubscriptionData.BillingMode.builder()
                        .setType(SessionCreateParams.SubscriptionData.BillingMode.Type.CLASSIC)
                        .build())
                .putMetadata("userId", user.getId())
                .putMetadata("planName", planName.toUpperCase())
                .putMetadata("billingInterval", interval.toLowerCase())
                .putMetadata("workspaceId", workspaceId != null ? workspaceId : "");
        boolean hadPriorSubscription = user.getStripeSubscriptionId() != null
                && !user.getStripeSubscriptionId().isBlank();
        boolean firstEverSubscription = !user.isHasUsedFreeTrial()
                && user.getFirstSubscriptionAt() == null
                && !hadPriorSubscription;
        if (firstEverSubscription && trialPeriodDays != null && trialPeriodDays > 0L
                && !"ENTERPRISE".equalsIgnoreCase(planName)) {
            subData.setTrialPeriodDays(trialPeriodDays);
        }

        SessionCreateParams.Builder builder = SessionCreateParams.builder()
                .setMode(SessionCreateParams.Mode.SUBSCRIPTION)
                .setUiMode(SessionCreateParams.UiMode.EMBEDDED_PAGE)
                .setCustomer(customer.getId())
                .setClientReferenceId(user.getId())
                .addLineItem(SessionCreateParams.LineItem.builder()
                        .setPrice(priceId)
                        .setQuantity(1L)
                        .build())
                .setReturnUrl(baseUrl + "/?checkout_complete=1&session_id={CHECKOUT_SESSION_ID}")
                .setSubscriptionData(subData.build());

        if (workspaceId != null && !workspaceId.isBlank()) {
            builder.putMetadata("workspaceId", workspaceId);
        }

        if (user.getStripeSubscriptionId() != null && !user.getStripeSubscriptionId().isBlank()) {
            String status = user.getSubscriptionStatus();
            if (!"canceled".equalsIgnoreCase(status) && !"unpaid".equalsIgnoreCase(status)) {
                throw new IllegalStateException("Your account already has an active subscription. Use the billing portal to manage it.");
            }
        }

        Session session = Session.create(builder.build());

        if (workspaceId != null && !workspaceId.isBlank()) {
            workspaceRepository.findByWorkspaceId(workspaceId).ifPresent(ws -> {
                ws.setPendingCheckoutSessionId(session.getId());
                ws.setPendingCheckoutCreatedAt(LocalDateTime.now());
                workspaceRepository.save(ws);
            });
        }

        log.info("Created embedded checkout session {} for user {} / workspace {}", session.getId(), user.getUsername(), workspaceId);
        return session.getClientSecret();
    }

    public String createBillingPortalSession(User user) throws StripeException {
        if (user.getStripeCustomerId() == null) {
            throw new IllegalStateException("No billing account found. Please subscribe first.");
        }

        com.stripe.param.billingportal.SessionCreateParams params =
                com.stripe.param.billingportal.SessionCreateParams.builder()
                        .setCustomer(user.getStripeCustomerId())
                        .setReturnUrl(baseUrl + "/billing")
                        .build();

        com.stripe.model.billingportal.Session session =
                com.stripe.model.billingportal.Session.create(params);
        return session.getUrl();
    }

    public void disableAutoRenew(User user) throws StripeException {
        requireActiveSubscription(user);

        String idempotencyKey = "cancel-at-period-end-" + user.getId() + "-" + user.getStripeSubscriptionId();

        SubscriptionUpdateParams params = SubscriptionUpdateParams.builder()
                .setCancelAtPeriodEnd(true)
                .build();

        com.stripe.net.RequestOptions options = com.stripe.net.RequestOptions.builder()
                .setIdempotencyKey(idempotencyKey)
                .build();

        Subscription subscription = Subscription.retrieve(user.getStripeSubscriptionId()).update(params, options);

        user.setAutoRenewEnabled(false);
        userRepository.save(user);
        log.info("Auto-renew disabled for user {} subscription {}", user.getUsername(), user.getStripeSubscriptionId());
        sendAutoRenewDisabledEmailOnce(user, subscription);
    }

    public void enableAutoRenew(User user) throws StripeException {
        requireActiveSubscription(user);

        String idempotencyKey = "reactivate-" + user.getId() + "-" + user.getStripeSubscriptionId();

        SubscriptionUpdateParams params = SubscriptionUpdateParams.builder()
                .setCancelAtPeriodEnd(false)
                .build();

        com.stripe.net.RequestOptions options = com.stripe.net.RequestOptions.builder()
                .setIdempotencyKey(idempotencyKey)
                .build();

        Subscription subscription = Subscription.retrieve(user.getStripeSubscriptionId()).update(params, options);

        user.setAutoRenewEnabled(true);
        user.setSubscriptionCanceledAt(null);
        userRepository.save(user);
        log.info("Auto-renew re-enabled for user {} subscription {}", user.getUsername(), user.getStripeSubscriptionId());
        sendAutoRenewEnabledEmailOnce(user, subscription);
    }

    private static SubscriptionUpdateParams.BillingCycleAnchor anchorNow() {
        return SubscriptionUpdateParams.BillingCycleAnchor.builder()
                .setType(SubscriptionUpdateParams.BillingCycleAnchor.Type.NOW)
                .build();
    }

    public Map<String, Object> previewIntervalChange(User user, String newInterval) throws StripeException {
        requireActiveSubscription(user);
        String normalizedNew = normalizeBillingInterval(newInterval);
        String normalizedCurrent = normalizeBillingInterval(user.getBillingInterval());

        if (!"monthly".equals(normalizedNew) && !"annual".equals(normalizedNew)) {
            throw new IllegalArgumentException("interval must be monthly or annual");
        }
        if (normalizedNew.equals(normalizedCurrent)) {
            return Map.of("alreadySet", true, "amount", 0, "amountFormatted", "$0.00");
        }

        boolean annualToMonthly = "annual".equals(normalizedCurrent) && "monthly".equals(normalizedNew);
        if (annualToMonthly) {
            return Map.of("amount", 0, "amountFormatted", "$0.00", "immediate", false,
                    "description", "No charge — your annual plan continues until renewal");
        }

        String currentPlan = user.getSubscriptionPlanName() != null ? user.getSubscriptionPlanName() : "PRO";
        String newPriceId = resolvePriceId(currentPlan.toUpperCase(), "yearly");

        Subscription subscription = Subscription.retrieve(user.getStripeSubscriptionId());
        if (subscription.getItems() == null || subscription.getItems().getData() == null
                || subscription.getItems().getData().isEmpty()) {
            throw new IllegalStateException("Subscription has no items.");
        }
        String itemId = subscription.getItems().getData().get(0).getId();

        InvoiceCreatePreviewParams.SubscriptionDetails change = InvoiceCreatePreviewParams.SubscriptionDetails.builder()
                .addItem(InvoiceCreatePreviewParams.SubscriptionDetails.Item.builder()
                        .setId(itemId)
                        .setPrice(newPriceId)
                        .build())
                .setProrationBehavior(InvoiceCreatePreviewParams.SubscriptionDetails.ProrationBehavior.ALWAYS_INVOICE)
                .setBillingCycleAnchor(InvoiceCreatePreviewParams.SubscriptionDetails.BillingCycleAnchor.builder()
                        .setType(InvoiceCreatePreviewParams.SubscriptionDetails.BillingCycleAnchor.Type.NOW)
                        .build())
                .build();

        Invoice upcoming = Invoice.createPreview(InvoiceCreatePreviewParams.builder()
                .setCustomer(user.getStripeCustomerId())
                .setSubscription(user.getStripeSubscriptionId())
                .setSubscriptionDetails(change)
                .build());
        long amountDue = upcoming.getAmountDue() != null ? upcoming.getAmountDue() : 0;
        String currency = upcoming.getCurrency() != null ? upcoming.getCurrency().toUpperCase() : "USD";

        return Map.of(
                "amount", amountDue,
                "amountFormatted", String.format("$%.2f %s", amountDue / 100.0, currency),
                "immediate", true,
                "description", "Annual plan — prorated charge (credit for remaining days of current monthly period deducted)"
        );
    }

    public Map<String, Object> changeSubscriptionInterval(User user, String newInterval) throws StripeException {
        requireActiveSubscription(user);

        String currentStatus = user.getSubscriptionStatus() != null ? user.getSubscriptionStatus() : "";
        boolean activeLike = "active".equalsIgnoreCase(currentStatus) || "trialing".equalsIgnoreCase(currentStatus);
        if (!activeLike) {
            throw new IllegalStateException("Can only switch billing interval on an active subscription.");
        }
        String currentPlan = user.getSubscriptionPlanName();
        if (currentPlan == null || "FREE".equalsIgnoreCase(currentPlan)) {
            throw new IllegalStateException("No paid plan to switch interval for.");
        }

        String normalizedNew = normalizeBillingInterval(newInterval);
        String normalizedCurrent = normalizeBillingInterval(user.getBillingInterval());

        if ("annual".equals(normalizedCurrent) && "annual".equals(normalizedNew)
                && "monthly".equals(user.getPendingBillingInterval())) {
            user.setPendingBillingInterval(null);
            user.setPendingBillingIntervalDate(null);
            userRepository.save(user);
            String effectiveDate = user.getSubscriptionCurrentPeriodEnd() != null
                    ? user.getSubscriptionCurrentPeriodEnd().toString() : "";
            log.info("Cancelled pending monthly downgrade for user {} — will stay annual until {}", user.getUsername(), effectiveDate);
            return Map.of("cancelledPending", true, "interval", "annual", "effectiveDate", effectiveDate);
        }

        if (normalizedNew.equals(normalizedCurrent)) {
            String existingDate = user.getSubscriptionCurrentPeriodEnd() != null
                    ? user.getSubscriptionCurrentPeriodEnd().toString() : "";
            return Map.of("alreadySet", true, "interval", normalizedNew, "effectiveDate", existingDate);
        }
        if (!"monthly".equals(normalizedNew) && !"annual".equals(normalizedNew)) {
            throw new IllegalArgumentException("interval must be monthly or annual");
        }

        String stripeInterval = "annual".equals(normalizedNew) ? "yearly" : "monthly";
        String newPriceId = resolvePriceId(currentPlan.toUpperCase(), stripeInterval);

        Subscription subscription = Subscription.retrieve(user.getStripeSubscriptionId());
        if (subscription.getItems() == null || subscription.getItems().getData() == null
                || subscription.getItems().getData().isEmpty()) {
            throw new IllegalStateException("Subscription has no items to update.");
        }

        String itemId = subscription.getItems().getData().get(0).getId();

        String idempotencyKey = "interval-switch-" + user.getId() + "-" + subscription.getId()
                + "-" + newPriceId + "-" + UUID.randomUUID().toString().replace("-", "").substring(0, 8);

        boolean annualToMonthly = "annual".equals(normalizedCurrent) && "monthly".equals(normalizedNew);

        if (annualToMonthly) {

            LocalDateTime periodEnd = LocalDateTime.ofInstant(
                    Instant.ofEpochSecond(StripeFields.periodEnd(subscription)), ZoneOffset.UTC);
            user.setPendingBillingInterval("monthly");
            user.setPendingBillingIntervalDate(periodEnd);
            userRepository.save(user);
            log.info("Queued monthly downgrade for user {} subscription {} — effective at {}",
                    user.getUsername(), subscription.getId(), periodEnd);
            return Map.of(
                    "interval", "annual",
                    "pendingInterval", "monthly",
                    "pending", true,
                    "immediate", false,
                    "effectiveDate", periodEnd.toString()
            );
        }

        SubscriptionUpdateParams params = SubscriptionUpdateParams.builder()
                .addItem(
                        SubscriptionUpdateParams.Item.builder()
                                .setId(itemId)
                                .setPrice(newPriceId)
                                .build()
                )
                .putMetadata("billingInterval", normalizedNew)
                .setProrationBehavior(SubscriptionUpdateParams.ProrationBehavior.ALWAYS_INVOICE)
                .setPaymentBehavior(SubscriptionUpdateParams.PaymentBehavior.ERROR_IF_INCOMPLETE)
                .setBillingCycleAnchor(anchorNow())
                .build();

        Subscription updated = subscription.update(params,
                com.stripe.net.RequestOptions.builder().setIdempotencyKey(idempotencyKey).build());

        applySubscriptionSnapshotToUser(user, updated, currentPlan.toUpperCase(), stripeInterval);
        userRepository.save(user);
        workspaceService.syncWorkspacesToOwnerPlan(user);

        String effectiveDate = user.getSubscriptionCurrentPeriodEnd() != null
                ? user.getSubscriptionCurrentPeriodEnd().toString() : "";
        log.info("Switched billing interval for user {} subscription {} to {} (next charge: {})",
                user.getUsername(), subscription.getId(), normalizedNew, effectiveDate);

        return Map.of(
                "interval", normalizedNew,
                "immediate", true,
                "effectiveDate", effectiveDate
        );
    }

    public void cancelSubscriptionImmediately(User user) throws StripeException {
        requireActiveSubscription(user);

        Subscription subscription = Subscription.retrieve(user.getStripeSubscriptionId());
        if (!"canceled".equalsIgnoreCase(subscription.getStatus())) {
            subscription.cancel();
        } else {
            log.info("Subscription {} already canceled in Stripe for user {} — reconciling local state",
                    subscription.getId(), user.getUsername());
        }

        user.setSubscriptionStatus("canceled");
        user.setAutoRenewEnabled(false);
        user.setSubscriptionCanceledAt(LocalDateTime.now());
        userRepository.save(user);
        workspaceService.syncWorkspacesToOwnerPlan(user);
        log.info("Subscription {} immediately canceled for user {}", user.getStripeSubscriptionId(), user.getUsername());
    }

    public String getPublishableKey() {
        return stripePublishableKey;
    }

    public Map<String, Object> getBillingSummary(User user) throws StripeException {
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("planName", emptyIfNull(user.getSubscriptionPlanName()));
        response.put("status", emptyIfNull(user.getSubscriptionStatus()));
        response.put("billingInterval", emptyIfNull(user.getBillingInterval()));
        response.put("autoRenewEnabled", user.isAutoRenewEnabled());
        response.put("currentPeriodEnd", user.getSubscriptionCurrentPeriodEnd() != null ? user.getSubscriptionCurrentPeriodEnd().toString() : "");
        response.put("canceledAt", user.getSubscriptionCanceledAt() != null ? user.getSubscriptionCanceledAt().toString() : "");
        response.put("pendingBillingInterval", user.getPendingBillingInterval() != null ? user.getPendingBillingInterval() : "");
        response.put("pendingBillingIntervalDate", user.getPendingBillingIntervalDate() != null ? user.getPendingBillingIntervalDate().toString() : "");
        response.put("paymentHistory", List.of());

        if (user.getStripeSubscriptionId() != null && !user.getStripeSubscriptionId().isBlank()) {
            Subscription subscription = Subscription.retrieve(user.getStripeSubscriptionId());
            if (StripeFields.periodEnd(subscription) != null) {
                LocalDateTime periodEnd = LocalDateTime.ofInstant(
                    Instant.ofEpochSecond(StripeFields.periodEnd(subscription)),
                    ZoneOffset.UTC
                );
                response.put("currentPeriodEnd", periodEnd.toString());
            }
            response.put("status", emptyIfNull(subscription.getStatus()));
            response.put("autoRenewEnabled", !Boolean.TRUE.equals(subscription.getCancelAtPeriodEnd()));
            response.put("cancelAtPeriodEnd", Boolean.TRUE.equals(subscription.getCancelAtPeriodEnd()));
            if (subscription.getItems() != null
                && subscription.getItems().getData() != null
                && !subscription.getItems().getData().isEmpty()) {
                SubscriptionItem item = subscription.getItems().getData().get(0);
                String stripeInterval = item.getPrice() != null && item.getPrice().getRecurring() != null
                    ? item.getPrice().getRecurring().getInterval()
                    : null;
                response.put("billingInterval", normalizeStripeInterval(stripeInterval));
            }
        }

        if (user.getStripeCustomerId() != null && !user.getStripeCustomerId().isBlank()) {
            response.put("paymentHistory", listPaymentHistory(user.getStripeCustomerId()));
            response.putAll(resolveDefaultPaymentMethod(user.getStripeCustomerId()));
        }

        return response;
    }

    public Event constructWebhookEvent(byte[] payload, String sigHeader) throws SignatureVerificationException {
        return Webhook.constructEvent(new String(payload), sigHeader, webhookSecret);
    }

    public void handleCheckoutSessionCompleted(Session session) {
        String userId = session.getClientReferenceId();
        if (userId == null) return;

        Optional<User> optUser = userRepository.findById(userId);
        if (optUser.isEmpty()) {
            log.warn("checkout.session.completed: user {} not found", userId);
            return;
        }

        User user = optUser.get();

        if (session.getSubscription() != null && user.getStripeSubscriptionId() == null) {
            user.setStripeSubscriptionId(session.getSubscription());
            if (user.getSubscriptionStatus() == null) {
                user.setSubscriptionStatus("trialing");
            }
        }

        if (!user.isHasUsedFreeTrial()) {
            user.setHasUsedFreeTrial(true);
        }
        if (user.getFirstSubscriptionAt() == null) {
            user.setFirstSubscriptionAt(LocalDateTime.now());
        }
        userRepository.save(user);

        if (session.getId() != null) {
            workspaceRepository.findByPendingCheckoutSessionId(session.getId()).ifPresent(ws -> {
                ws.setPendingCheckoutSessionId(null);
                ws.setPendingCheckoutCreatedAt(null);
                workspaceRepository.save(ws);
            });
        }
        String workspaceId = session.getMetadata() != null ? session.getMetadata().get("workspaceId") : null;
        if (workspaceId != null && !workspaceId.isBlank()) {
            workspaceRepository.findByWorkspaceId(workspaceId).ifPresent(ws -> {
                if (session.getId() != null && session.getId().equals(ws.getPendingCheckoutSessionId())) {
                    ws.setPendingCheckoutSessionId(null);
                    ws.setPendingCheckoutCreatedAt(null);
                    workspaceRepository.save(ws);
                }
            });
        }

        workspaceService.syncWorkspacesToOwnerPlan(user);

        log.info("Checkout session completed for user {}, subscription: {}", userId, session.getSubscription());
    }

    public void handleSubscriptionCreated(Subscription subscription) {
        updateUserFromSubscription(subscription, "created");

        if (subscription.getTrialEnd() == null) return;

        String userId = subscription.getMetadata().get("userId");
        Optional<User> optUser = userId != null
                ? userRepository.findById(userId)
                : findUserByStripeCustomerId(subscription.getCustomer());

        optUser.ifPresent(user -> {
            String trialEndDate = LocalDateTime
                    .ofInstant(Instant.ofEpochSecond(subscription.getTrialEnd()), ZoneOffset.UTC)
                    .format(DATE_FMT);
            String planName = user.getSubscriptionPlanName() != null ? user.getSubscriptionPlanName() : "PRO";
            try {
                emailService.sendTrialStartedEmail(
                        user.getEmail(), user.getUsername(), planName, trialEndDate, baseUrl + "/billing");
            } catch (Exception e) {
                log.error("Failed to send trial-started email to {}: {}", user.getEmail(), e.getMessage());
            }
        });
    }

    public void handleTrialWillEnd(Subscription subscription) {
        String userId = subscription.getMetadata().get("userId");
        Optional<User> optUser = userId != null
                ? userRepository.findById(userId)
                : findUserByStripeCustomerId(subscription.getCustomer());

        optUser.ifPresent(user -> {
            if (subscription.getTrialEnd() == null) return;
            long trialEndEpoch = subscription.getTrialEnd();
            LocalDateTime trialEnd = LocalDateTime.ofInstant(Instant.ofEpochSecond(trialEndEpoch), ZoneOffset.UTC);
            long daysLeft = (trialEndEpoch - Instant.now().getEpochSecond()) / 86400;
            if (daysLeft < 0) daysLeft = 0;
            String planName = user.getSubscriptionPlanName() != null ? user.getSubscriptionPlanName() : "PRO";
            try {
                emailService.sendTrialEndingReminderEmail(
                        user.getEmail(), user.getUsername(), planName,
                        daysLeft, trialEnd.format(DATE_FMT), baseUrl + "/billing");
            } catch (Exception e) {
                log.error("Failed to send trial-ending reminder to {}: {}", user.getEmail(), e.getMessage());
            }
        });
    }

    public void handleSubscriptionUpdated(Subscription eventSubscription) {
        Subscription subscription = renewalGuard.live(eventSubscription.getId());
        Optional<User> previousUser = resolveUserForSubscription(subscription);
        boolean wasAutoRenewEnabled = previousUser
                .map(User::isAutoRenewEnabled)
                .orElse(true);

        updateUserFromSubscription(subscription, "updated");

        boolean cancelAtPeriodEnd = Boolean.TRUE.equals(subscription.getCancelAtPeriodEnd());
        if (cancelAtPeriodEnd && wasAutoRenewEnabled) {
            resolveUserForSubscription(subscription).ifPresent(user -> sendAutoRenewDisabledEmailOnce(user, subscription));
        } else if (!cancelAtPeriodEnd && !wasAutoRenewEnabled) {
            resolveUserForSubscription(subscription).ifPresent(user -> sendAutoRenewEnabledEmailOnce(user, subscription));
        }
    }

    public void handleSubscriptionDeleted(Subscription subscription) {
        Optional<User> optUser = resolveUserForSubscription(subscription);

        optUser.ifPresent(user -> {
            String planName = user.getSubscriptionPlanName() != null ? user.getSubscriptionPlanName() : "PRO";
            String accessEndDate = formatSubscriptionAccessEnd(subscription);

            if (!subscription.getId().equals(user.getStripeSubscriptionId())) {
                log.info("Ignoring deletion of old subscription {} for user {}", subscription.getId(), user.getUsername());
                return;
            }
            user.setStripeSubscriptionId(null);
            user.setSubscriptionStatus("canceled");
            user.setAutoRenewEnabled(false);
            user.setSubscriptionCanceledAt(LocalDateTime.now());
            userRepository.save(user);
            workspaceService.syncWorkspacesToOwnerPlan(user);
            log.info("Subscription deleted for user {}", user.getUsername());

            sendCancellationEmailOnce(user, subscription);
        });
    }

    public void handleInvoicePaymentFailed(Invoice invoice) {

        String billingReason = invoice.getBillingReason();
        if ("subscription_update".equals(billingReason)) {
            log.warn("[InvoicePaymentFailed] Proration invoice {} failed (billingReason=subscription_update). " +
                     "Stripe rolled back the subscription update — current plan unchanged. No status change applied.",
                     invoice.getId());
            findUserForInvoice(invoice).ifPresent(user -> {
                String emailKey = "upgrade-payment-failed:" + invoice.getId();
                if (reserveEmailLog(emailKey, user, invoice, "upgrade_payment_failed")) {
                    String amount = invoice.getAmountDue() != null
                            ? String.format("$%.2f %s", invoice.getAmountDue() / 100.0,
                                    invoice.getCurrency() != null ? invoice.getCurrency().toUpperCase() : "USD")
                            : "the upgrade amount";
                    String planName = user.getSubscriptionPlanName() != null ? user.getSubscriptionPlanName() : "PRO";
                    try {
                        emailService.sendPaymentFailedEmail(
                                user.getEmail(), user.getUsername(), planName, amount, baseUrl + "/billing");
                        markEmailLogSent(emailKey);
                        log.info("[InvoicePaymentFailed] Upgrade-payment-failed email sent to {} for invoice {}",
                                user.getEmail(), invoice.getId());
                    } catch (Exception e) {
                        markEmailLogFailed(emailKey, e.getMessage());
                        log.error("[InvoicePaymentFailed] Failed to send upgrade-payment-failed email to {}: {}",
                                user.getEmail(), e.getMessage());
                    }
                }
            });
            return;
        }

        findUserForInvoice(invoice).flatMap(found -> PastDueMarker.apply(userRepository, found, invoice)).ifPresent(user -> {
            log.warn("[InvoicePaymentFailed] user={} invoice={} billingReason={} — status set to past_due",
                    user.getUsername(), invoice.getId(), billingReason);

            workspaceService.syncWorkspacesToOwnerPlan(user);

            String emailKey = "payment-failed:" + invoice.getId();
            if (!reserveEmailLog(emailKey, user, invoice, "payment_failed")) {
                log.info("[InvoicePaymentFailed] Skipping duplicate payment-failed email for invoice {} / user {}",
                        invoice.getId(), user.getUsername());
                return;
            }
            String amount = invoice.getAmountDue() != null
                    ? String.format("$%.2f %s",
                            invoice.getAmountDue() / 100.0,
                            invoice.getCurrency() != null ? invoice.getCurrency().toUpperCase() : "USD")
                    : "your subscription amount";
            String planName = user.getSubscriptionPlanName() != null ? user.getSubscriptionPlanName() : "PRO";
            try {
                emailService.sendPaymentFailedEmail(
                        user.getEmail(), user.getUsername(), planName, amount, baseUrl + "/billing");
                markEmailLogSent(emailKey);
                log.info("[InvoicePaymentFailed] Payment-failed email sent to {} for invoice {}",
                        user.getEmail(), invoice.getId());
            } catch (Exception e) {
                markEmailLogFailed(emailKey, e.getMessage());
                log.error("[InvoicePaymentFailed] Failed to send payment-failed email to {}: {}",
                        user.getEmail(), e.getMessage());
            }
        });
    }

    public void handleInvoicePaymentActionRequired(Invoice invoice) {
        findUserForInvoice(invoice).ifPresentOrElse(user -> {
            log.warn("[InvoicePaymentActionRequired] user={} invoice={} — awaiting 3DS/ACH. " +
                    "Disabling collaboration until payment is confirmed.",
                    user.getUsername(), invoice.getId());
            user.setSubscriptionStatus("payment_action_required");
            userRepository.save(user);
            workspaceService.syncWorkspacesToOwnerPlan(user);
        }, () -> log.warn("[InvoicePaymentActionRequired] invoice={} — no local user matched",
                invoice.getId()));
    }

    public void handleInvoicePaymentSucceeded(Invoice invoice) {

        log.info("[InvoicePaymentSucceeded] invoiceId={} customerId={} subscriptionId={} amountPaid={} amountDue={} customerEmail={}",
                invoice.getId(),
                invoice.getCustomer(),
                StripeFields.subscriptionId(invoice),
                invoice.getAmountPaid(),
                invoice.getAmountDue(),
                invoice.getCustomerEmail());

        Optional<User> userOpt = findUserForInvoice(invoice);
        if (userOpt.isEmpty()) {

            String fallbackEmail = invoice.getCustomerEmail();
            if ((fallbackEmail == null || fallbackEmail.isBlank()) && invoice.getCustomer() != null) {
                try {
                    Customer customer = Customer.retrieve(invoice.getCustomer());
                    fallbackEmail = customer.getEmail();
                    if (fallbackEmail != null && !fallbackEmail.isBlank()) {
                        userOpt = userRepository.findByEmailIgnoreCase(fallbackEmail);
                        if (userOpt.isPresent()) {

                            User repaired = userOpt.get();
                            if (repaired.getStripeCustomerId() == null
                                    || !invoice.getCustomer().equals(repaired.getStripeCustomerId())) {
                                repaired.setStripeCustomerId(invoice.getCustomer());
                                userRepository.save(repaired);
                                log.warn("[InvoicePaymentSucceeded] Repaired missing stripeCustomerId for user {} (email={}, customerId={})",
                                        repaired.getUsername(), fallbackEmail, invoice.getCustomer());
                            }
                        }
                    }
                } catch (Exception ex) {
                    log.warn("[InvoicePaymentSucceeded] Stripe Customer.retrieve fallback failed for {}: {}",
                            invoice.getCustomer(), ex.getMessage());
                }
            }
            if (userOpt.isEmpty()) {
                recordUnmatchedInvoice(invoice, fallbackEmail);
                return;
            }
        }

        User user = userOpt.get();
        Long paidAmount = resolvePaidAmount(invoice);

        String subscriptionId = StripeFields.subscriptionId(invoice);
        if (subscriptionId == null || subscriptionId.isBlank()) {
            subscriptionId = user.getStripeSubscriptionId();
        }
        Long resolvedPeriodEnd = null;
        if (subscriptionId != null && !subscriptionId.isBlank() && paidAmount > 0) {
            Subscription liveSub = renewalGuard.live(subscriptionId);
            if (!StripeRenewalGuard.isCurrent(user, liveSub.getId()) || !StripeRenewalGuard.grantsAccess(liveSub)) {
                log.warn("[InvoicePaymentSucceeded] Invoice {} not applied: subscription {} is not the user's active one (status={})",
                        invoice.getId(), liveSub.getId(), liveSub.getStatus());
            } else {
                LocalDateTime periodEnd = StripeRenewalGuard.futurePeriodEnd(liveSub);
                user.setSubscriptionStatus("active");
                if (periodEnd != null) {
                    user.setSubscriptionCurrentPeriodEnd(periodEnd);
                    resolvedPeriodEnd = periodEnd.toEpochSecond(ZoneOffset.UTC);
                }
                userRepository.save(user);
                log.info("[InvoicePaymentSucceeded] User {} — status active, nextPeriodEnd={}", user.getUsername(), resolvedPeriodEnd);
            }
        }

        if ("monthly".equals(user.getPendingBillingInterval())
                && "subscription_cycle".equals(invoice.getBillingReason())
                && subscriptionId != null) {
            try {
                String currentPlan = user.getSubscriptionPlanName() != null ? user.getSubscriptionPlanName() : "PRO";
                String newPriceId = resolvePriceId(currentPlan.toUpperCase(), "monthly");
                Subscription liveSub = Subscription.retrieve(subscriptionId);
                String itemId = liveSub.getItems().getData().get(0).getId();
                String idempotencyKey = "pending-downgrade-" + user.getId() + "-" + liveSub.getId();
                SubscriptionUpdateParams params = SubscriptionUpdateParams.builder()
                        .addItem(SubscriptionUpdateParams.Item.builder().setId(itemId).setPrice(newPriceId).build())
                        .putMetadata("billingInterval", "monthly")
                        .setProrationBehavior(SubscriptionUpdateParams.ProrationBehavior.NONE)
                        .build();
                liveSub.update(params, com.stripe.net.RequestOptions.builder().setIdempotencyKey(idempotencyKey).build());
                user.setBillingInterval("monthly");
                user.setPendingBillingInterval(null);
                user.setPendingBillingIntervalDate(null);
                userRepository.save(user);
                workspaceService.syncWorkspacesToOwnerPlan(user);
                log.info("[PendingDowngrade] Applied monthly downgrade for user {} on renewal", user.getUsername());
            } catch (Exception ex) {
                log.error("[PendingDowngrade] Failed to apply monthly downgrade for user {} on renewal: {}",
                        user.getUsername(), ex.getMessage());
            }
        }

        if (paidAmount == 0) {
            log.info("[InvoicePaymentSucceeded] Skipping payment success email for zero-amount invoice {} / user {} (email={})",
                    invoice.getId(), user.getUsername(), user.getEmail());
            return;
        }

        workspaceService.syncWorkspacesToOwnerPlan(user);

        String amount = String.format("$%.2f %s",
                paidAmount / 100.0,
                invoice.getCurrency() != null ? invoice.getCurrency().toUpperCase() : "USD");
        String nextBillingDate = resolvedPeriodEnd != null
                ? LocalDateTime.ofInstant(Instant.ofEpochSecond(resolvedPeriodEnd), ZoneOffset.UTC)
                        .format(DATE_FMT)
                : "N/A";
        String planName = user.getSubscriptionPlanName() != null ? user.getSubscriptionPlanName() : "PRO";
        String emailLogKey = "payment-succeeded:" + invoice.getId();
        if (!reserveEmailLog(emailLogKey, user, invoice, "payment_succeeded")) {
            log.info("[InvoicePaymentSucceeded] Skipping duplicate payment success email for invoice {} / user {} (email={})",
                    invoice.getId(), user.getUsername(), user.getEmail());
            return;
        }
        try {
            emailService.sendPaymentSucceededEmail(
                    user.getEmail(), user.getUsername(), planName,
                    amount, nextBillingDate, invoice.getHostedInvoiceUrl());
            markEmailLogSent(emailLogKey);
            log.info("[InvoicePaymentSucceeded] Payment-receipt email sent to {} for invoice {}",
                    user.getEmail(), invoice.getId());
        } catch (Exception e) {
            markEmailLogFailed(emailLogKey, e.getMessage());
            log.error("[InvoicePaymentSucceeded] Failed to send payment-receipt email to {} for invoice {}: {}",
                    user.getEmail(), invoice.getId(), e.getMessage(), e);
        }
    }

    private void recordUnmatchedInvoice(Invoice invoice, String discoveredEmail) {
        try {
            unmatchedInvoices.insert(StripeUnmatchedInvoice.builder()
                    .invoiceId(invoice.getId())
                    .stripeCustomerId(invoice.getCustomer())
                    .stripeSubscriptionId(StripeFields.subscriptionId(invoice))
                    .customerEmail(invoice.getCustomerEmail())
                    .discoveredEmail(discoveredEmail)
                    .amountPaid(invoice.getAmountPaid())
                    .amountDue(invoice.getAmountDue())
                    .currency(invoice.getCurrency())
                    .hostedInvoiceUrl(invoice.getHostedInvoiceUrl())
                    .recordedAt(LocalDateTime.now())
                    .status("unmatched")
                    .build());
            log.error("[InvoicePaymentSucceeded] UNMATCHED invoice {} customerId={} customerEmail={} discoveredEmail={} — recorded to stripe_unmatched_invoice for reconciliation",
                    invoice.getId(), invoice.getCustomer(), invoice.getCustomerEmail(), discoveredEmail);
        } catch (Exception persistEx) {
            log.error("[InvoicePaymentSucceeded] UNMATCHED invoice {} could not even be recorded: {}",
                    invoice.getId(), persistEx.getMessage(), persistEx);
        }
    }

    private Optional<User> resolveUserForSubscription(Subscription subscription) {
        String userId = subscription.getMetadata() != null ? subscription.getMetadata().get("userId") : null;
        if (userId != null) {
            return userRepository.findById(userId);
        }
        return findUserByStripeCustomerId(subscription.getCustomer());
    }

    private Optional<User> findUserForInvoice(Invoice invoice) {
        String customerId = invoice.getCustomer();
        if (customerId != null && !customerId.isBlank()) {
            Optional<User> user = findUserByStripeCustomerId(customerId);
            if (user.isPresent()) {
                return user;
            }
        }

        String subscriptionId = StripeFields.subscriptionId(invoice);
        if (subscriptionId != null && !subscriptionId.isBlank()) {
            Optional<User> user = userRepository.findByStripeSubscriptionId(subscriptionId);
            if (user.isPresent()) {
                return user;
            }

            user = findUserFromStripeSubscriptionMetadata(subscriptionId);
            if (user.isPresent()) {
                return user;
            }
        }

        if (customerId != null && !customerId.isBlank()) {
            Optional<User> user = findUserFromStripeCustomerMetadata(customerId);
            if (user.isPresent()) {
                return user;
            }
        }

        String customerEmail = invoice.getCustomerEmail();
        if (customerEmail != null && !customerEmail.isBlank()) {
            Optional<User> user = userRepository.findByEmailIgnoreCase(customerEmail);
            if (user.isPresent()) {
                log.info("Resolved invoice {} user by customer email fallback: {}", invoice.getId(), customerEmail);
                return user;
            }
        }

        log.warn("No user found for invoice {} (customer={}, subscription={})",
                invoice.getId(), customerId, subscriptionId);
        return Optional.empty();
    }

    private long resolvePaidAmount(Invoice invoice) {
        if (invoice.getAmountPaid() != null) {
            return invoice.getAmountPaid();
        }

        if (invoice.getAmountDue() != null) {
            return invoice.getAmountDue();
        }
        return 0L;
    }

    private Optional<User> findUserByStripeCustomerId(String customerId) {
        return customerId == null || customerId.isBlank()
                ? Optional.empty()
                : userRepository.findByStripeCustomerId(customerId);
    }

    private Optional<User> findUserFromStripeSubscriptionMetadata(String subscriptionId) {
        try {
            Subscription subscription = Subscription.retrieve(subscriptionId);
            Map<String, String> metadata = subscription.getMetadata();
            String userId = metadata != null ? metadata.get("userId") : null;
            Optional<User> user = userId != null ? userRepository.findById(userId) : Optional.empty();
            user.ifPresent(u -> {
                if (u.getStripeSubscriptionId() == null || u.getStripeSubscriptionId().isBlank()) {
                    u.setStripeSubscriptionId(subscription.getId());
                }
                if (u.getStripeCustomerId() == null || u.getStripeCustomerId().isBlank()) {
                    u.setStripeCustomerId(subscription.getCustomer());
                }
                userRepository.save(u);
            });
            return user;
        } catch (Exception e) {
            log.warn("Could not resolve user from subscription metadata {}: {}", subscriptionId, e.getMessage());
            return Optional.empty();
        }
    }

    private Optional<User> findUserFromStripeCustomerMetadata(String customerId) {
        try {
            Customer customer = Customer.retrieve(customerId);
            Map<String, String> metadata = customer.getMetadata();
            String userId = metadata != null ? metadata.get("userId") : null;
            Optional<User> user = userId != null ? userRepository.findById(userId) : Optional.empty();
            user.ifPresent(u -> {
                if (u.getStripeCustomerId() == null || u.getStripeCustomerId().isBlank()) {
                    u.setStripeCustomerId(customer.getId());
                    userRepository.save(u);
                }
            });
            return user;
        } catch (Exception e) {
            log.warn("Could not resolve user from customer metadata {}: {}", customerId, e.getMessage());
            return Optional.empty();
        }
    }

    private boolean reserveEmailLog(String key, User user, Invoice invoice, String type) {
        return emailLogs.reserve(EmailLog.builder()
                .key(key)
                .type(type)
                .email(user.getEmail())
                .userId(user.getId())
                .username(user.getUsername())
                .stripeInvoiceId(invoice.getId())
                .stripeCustomerId(invoice.getCustomer())
                .stripeSubscriptionId(StripeFields.subscriptionId(invoice))
                .amountPaid(invoice.getAmountPaid())
                .currency(invoice.getCurrency())
                .createdAt(LocalDateTime.now())
                .build());
    }

    private boolean reserveEmailLog(String key, User user, Subscription subscription, String type) {
        return emailLogs.reserve(EmailLog.builder()
                .key(key)
                .type(type)
                .email(user.getEmail())
                .userId(user.getId())
                .username(user.getUsername())
                .stripeCustomerId(subscription.getCustomer())
                .stripeSubscriptionId(subscription.getId())
                .createdAt(LocalDateTime.now())
                .build());
    }

    private void sendCancellationEmailOnce(User user, Subscription subscription) {
        String key = "subscription-cancelled:" + subscription.getId();
        if (!reserveEmailLog(key, user, subscription, "subscription_cancelled")) {
            log.info("Skipping duplicate cancellation email for subscription {} / user {}",
                    subscription.getId(), user.getUsername());
            return;
        }

        String planName = user.getSubscriptionPlanName() != null ? user.getSubscriptionPlanName() : "PRO";
        String accessEndDate = formatSubscriptionAccessEnd(subscription);
        try {
            emailService.sendSubscriptionCancelledEmail(
                    user.getEmail(), user.getUsername(), planName, accessEndDate);
            markEmailLogSent(key);
            log.info("Cancellation email sent to {} for subscription {}", user.getEmail(), subscription.getId());
        } catch (Exception e) {
            markEmailLogFailed(key, e.getMessage());
            log.error("Failed to send cancellation email to {}: {}", user.getEmail(), e.getMessage());
        }
    }

    private void sendAutoRenewDisabledEmailOnce(User user, Subscription subscription) {

        String key = "auto-renew-disabled:" + subscription.getId() + ":" + LocalDate.now(ZoneOffset.UTC);
        if (!reserveEmailLog(key, user, subscription, "auto_renew_disabled")) {
            log.info("Skipping duplicate auto-renew disabled email for subscription {} / user {}",
                    subscription.getId(), user.getUsername());
            return;
        }

        String planName = user.getSubscriptionPlanName() != null ? user.getSubscriptionPlanName() : "PRO";
        String accessEndDate = formatSubscriptionAccessEnd(subscription);
        try {
            emailService.sendAutoRenewDisabledEmail(
                    user.getEmail(), user.getUsername(), planName, accessEndDate, baseUrl + "/billing");
            markEmailLogSent(key);
            log.info("Auto-renew disabled email sent to {} for subscription {}",
                    user.getEmail(), subscription.getId());
        } catch (Exception e) {
            markEmailLogFailed(key, e.getMessage());
            log.error("Failed to send auto-renew disabled email to {}: {}", user.getEmail(), e.getMessage());
        }
    }

    private void sendAutoRenewEnabledEmailOnce(User user, Subscription subscription) {

        String key = "auto-renew-enabled:" + subscription.getId() + ":" + LocalDate.now(ZoneOffset.UTC);
        if (!reserveEmailLog(key, user, subscription, "auto_renew_enabled")) {
            log.info("Skipping duplicate auto-renew enabled email for subscription {} / user {}",
                    subscription.getId(), user.getUsername());
            return;
        }

        String planName = user.getSubscriptionPlanName() != null ? user.getSubscriptionPlanName() : "PRO";
        String renewalDate = formatSubscriptionAccessEnd(subscription);
        try {
            emailService.sendAutoRenewEnabledEmail(
                    user.getEmail(), user.getUsername(), planName, renewalDate, baseUrl + "/billing");
            markEmailLogSent(key);
            log.info("Auto-renew enabled email sent to {} for subscription {}",
                    user.getEmail(), subscription.getId());
        } catch (Exception e) {
            markEmailLogFailed(key, e.getMessage());
            log.error("Failed to send auto-renew enabled email to {}: {}", user.getEmail(), e.getMessage());
        }
    }

    private void markEmailLogSent(String key) {
        emailLogs.markSent(key, LocalDateTime.now());
    }

    private void markEmailLogFailed(String key, String errorMessage) {
        emailLogs.markFailed(key, errorMessage, LocalDateTime.now());
    }

    private String formatSubscriptionAccessEnd(Subscription subscription) {
        if (StripeFields.periodEnd(subscription) != null) {
            return LocalDateTime.ofInstant(
                            Instant.ofEpochSecond(StripeFields.periodEnd(subscription)), ZoneOffset.UTC)
                    .format(DATE_FMT);
        }
        return "immediately";
    }

    private void updateUserFromSubscription(Subscription fromEvent, String action) {
        Subscription subscription = StripeFields.periodEnd(fromEvent) == null && fromEvent.getId() != null
                ? renewalGuard.live(fromEvent.getId()) : fromEvent;
        Map<String, String> metadata = subscription.getMetadata();
        String userId = metadata.get("userId");

        Optional<User> optUser = userId != null
                ? userRepository.findById(userId)
                : findUserByStripeCustomerId(subscription.getCustomer());

        optUser.ifPresent(user -> {
            if (StripeRenewalGuard.ignorableForUser(user, subscription)) {
                log.info("Ignoring {} event for old subscription {} of user {}", action, subscription.getId(), user.getUsername());
                return;
            }
            user.setStripeSubscriptionId(subscription.getId());
            String newStatus = subscription.getStatus();
            String previousStatus = user.getSubscriptionStatus();
            if ("past_due".equals(previousStatus) && "active".equals(newStatus)) {
                log.info("[SubscriptionUpdate] Subscription {} recovered from past_due → active for user {} — re-enabling collaboration",
                        subscription.getId(), user.getUsername());
            }
            user.setSubscriptionStatus(newStatus);
            user.setAutoRenewEnabled(!Boolean.TRUE.equals(subscription.getCancelAtPeriodEnd()));

            if (subscription.getCancelAtPeriodEnd() != null && subscription.getCancelAtPeriodEnd()) {
                user.setSubscriptionCanceledAt(LocalDateTime.now());
            } else {
                user.setSubscriptionCanceledAt(null);
            }

            if (subscription.getItems() != null && subscription.getItems().getData() != null
                    && !subscription.getItems().getData().isEmpty()) {
                SubscriptionItem item = subscription.getItems().getData().get(0);
                String priceId = item.getPrice().getId();
                user.setSubscriptionPlanId(priceId);
                String stripeInterval = item.getPrice().getRecurring() != null
                    ? item.getPrice().getRecurring().getInterval() : null;
                String normalizedBillingInterval = "year".equalsIgnoreCase(stripeInterval)
                    ? "annual"
                    : ("month".equalsIgnoreCase(stripeInterval) ? "monthly" : stripeInterval);
                user.setBillingInterval(normalizedBillingInterval);
                String derivedPlanName = derivePlanName(priceId);
                if (derivedPlanName != null) {
                    String currentPlan = user.getSubscriptionPlanName();
                    if (currentPlan != null && planRank(derivedPlanName) < planRank(currentPlan)) {

                        log.error("[SubscriptionUpdate] Downgrade blocked via webhook: user={} {} → {}. " +
                                  "Keeping {}. Review subscription {} in Stripe Dashboard.",
                                  user.getUsername(), currentPlan, derivedPlanName,
                                  currentPlan, subscription.getId());
                    } else {
                        user.setSubscriptionPlanName(derivedPlanName);
                    }
                }
            }

            if (StripeFields.periodEnd(subscription) != null) {
                user.setSubscriptionCurrentPeriodEnd(
                        LocalDateTime.ofInstant(Instant.ofEpochSecond(StripeFields.periodEnd(subscription)), ZoneOffset.UTC));
            }

            userRepository.save(user);

            workspaceService.syncWorkspacesToOwnerPlan(user);

            log.info("Subscription {} for user {} — status={}, autoRenew={}",
                    action, user.getUsername(), subscription.getStatus(), user.isAutoRenewEnabled());
        });
    }

    private void applySubscriptionSnapshotToUser(User user, Subscription subscription,
            String requestedPlan, String requestedInterval) {
        user.setStripeSubscriptionId(subscription.getId());
        user.setSubscriptionStatus(subscription.getStatus());

        Long rawPeriodEnd = StripeFields.periodEnd(subscription);
        if (rawPeriodEnd != null && rawPeriodEnd <= Instant.now().getEpochSecond()) {
            try {
                Subscription refreshed = Subscription.retrieve(subscription.getId());
                Long refreshedPeriodEnd = StripeFields.periodEnd(refreshed);
                if (refreshedPeriodEnd != null && refreshedPeriodEnd > Instant.now().getEpochSecond()) {
                    rawPeriodEnd = refreshedPeriodEnd;
                    log.info("[applySnapshot] Re-fetched subscription {} — updated periodEnd from {} to {}",
                            subscription.getId(), StripeFields.periodEnd(subscription), rawPeriodEnd);
                }
            } catch (StripeException e) {
                log.warn("[applySnapshot] Re-fetch failed for {}: {}", subscription.getId(), e.getMessage());
            }
        }
        if (rawPeriodEnd != null) {
            user.setSubscriptionCurrentPeriodEnd(
                    LocalDateTime.ofInstant(Instant.ofEpochSecond(rawPeriodEnd), ZoneOffset.UTC));
        }

        String plan = requestedPlan != null ? requestedPlan.trim().toUpperCase() : "PRO";
        String intervalKey = requestedInterval != null ? requestedInterval.trim().toLowerCase() : "monthly";
        if ("yearly".equals(intervalKey) || "annual".equals(intervalKey)) {
            intervalKey = "annual";
        } else {
            intervalKey = "monthly";
        }

        if (subscription.getItems() != null && subscription.getItems().getData() != null
                && !subscription.getItems().getData().isEmpty()) {
            SubscriptionItem item = subscription.getItems().getData().get(0);
            if (item.getPrice() != null) {
                String priceId = item.getPrice().getId();
                user.setSubscriptionPlanId(priceId);
                String derivedPlan = derivePlanName(priceId);
                if (derivedPlan != null) {
                    plan = derivedPlan;
                }
                String stripeInterval = item.getPrice().getRecurring() != null
                        ? item.getPrice().getRecurring().getInterval() : null;
                if ("year".equalsIgnoreCase(stripeInterval)) {
                    intervalKey = "annual";
                } else if ("month".equalsIgnoreCase(stripeInterval)) {
                    intervalKey = "monthly";
                }
            }
        }

        user.setSubscriptionPlanName(plan);
        user.setBillingInterval(intervalKey);
    }

    private String resolvePriceId(String planName, String interval) {
        return switch (planName.toUpperCase() + "_" + interval.toUpperCase()) {
            case "PRO_MONTHLY"         -> priceProMonthly;
            case "PRO_YEARLY"          -> priceProYearly;
            case "PRO_ANNUAL"          -> priceProYearly;
            case "ENTERPRISE_MONTHLY"  -> priceEnterpriseMonthly;
            case "ENTERPRISE_YEARLY"   -> priceEnterpriseYearly;
            case "ENTERPRISE_ANNUAL"   -> priceEnterpriseYearly;
            default -> throw new IllegalArgumentException(
                    "Unknown plan/interval combination: " + planName + "/" + interval);
        };
    }

    private void validateAllowedPlanChange(User user, String requestedPlan, String requestedInterval) {
        String normalizedRequested = requestedPlan != null ? requestedPlan.toUpperCase() : "";
        int requestedRank = planRank(normalizedRequested);
        if (requestedRank < 2) {
            throw new IllegalArgumentException("Invalid planName. Must be PRO or ENTERPRISE");
        }

        String currentPlan = user.getSubscriptionPlanName() != null
                ? user.getSubscriptionPlanName().toUpperCase()
                : "FREE";
        int currentRank = planRank(currentPlan);
        if (currentRank < 2) {
            return;
        }

        if (requestedRank < currentRank) {
            throw new IllegalStateException(
                    "Downgrading is not permitted. You can renew your existing plan or upgrade to a higher tier.");
        }

        String currentStatus = user.getSubscriptionStatus() != null ? user.getSubscriptionStatus() : "";
        boolean activeLike = "active".equalsIgnoreCase(currentStatus) || "trialing".equalsIgnoreCase(currentStatus);
        String currentInterval = normalizeBillingInterval(user.getBillingInterval());
        String targetInterval = normalizeBillingInterval(requestedInterval);
        if (activeLike && "annual".equals(currentInterval) && "monthly".equals(targetInterval)
                && requestedRank <= currentRank) {
            throw new IllegalStateException(
                    "Switching from annual to monthly is not available during the current annual period.");
        }
    }

    private String normalizeBillingInterval(String interval) {
        if (interval == null) return "";
        String normalized = interval.trim().toLowerCase();
        return "yearly".equals(normalized) ? "annual" : normalized;
    }

    private int planRank(String plan) {
        return switch (plan != null ? plan.toUpperCase() : "") {
            case "FREE" -> 1;
            case "PRO" -> 2;
            case "ENTERPRISE" -> 3;
            default -> 0;
        };
    }

    private String derivePlanName(String priceId) {
        if (priceId.equals(priceProMonthly) || priceId.equals(priceProYearly)) return "PRO";
        if (priceId.equals(priceEnterpriseMonthly) || priceId.equals(priceEnterpriseYearly)) return "ENTERPRISE";
        log.warn("Unknown Stripe price ID '{}' — cannot map to plan name; existing plan name preserved", priceId);
        return null;
    }

    private Map<String, Object> resolveDefaultPaymentMethod(String stripeCustomerId) {
        Map<String, Object> result = new HashMap<>();
        try {
            CustomerRetrieveParams params = CustomerRetrieveParams.builder()
                    .addExpand("invoice_settings.default_payment_method")
                    .build();
            Customer customer = Customer.retrieve(stripeCustomerId, params, null);
            String defaultPmId = null;
            if (customer.getInvoiceSettings() != null) {
                PaymentMethod pm = customer.getInvoiceSettings().getDefaultPaymentMethodObject();
                if (pm != null) {
                    defaultPmId = pm.getId();
                    Map<String, Object> pmData = buildPaymentMethodMap(pm);
                    if (!pmData.isEmpty()) result.put("defaultPaymentMethod", pmData);
                }
            }

            List<Map<String, Object>> backups = new ArrayList<>();
            java.util.Set<String> seenKeys = new java.util.HashSet<>();

            for (PaymentMethodListParams.Type type : List.of(
                    PaymentMethodListParams.Type.CARD, PaymentMethodListParams.Type.LINK)) {
                PaymentMethodListParams listParams = PaymentMethodListParams.builder()
                        .setCustomer(stripeCustomerId)
                        .setType(type)
                        .build();
                for (PaymentMethod pm : PaymentMethod.list(listParams).getData()) {
                    if (pm.getId().equals(defaultPmId)) continue;
                    String dedupeKey;
                    if ("link".equals(pm.getType())) {
                        dedupeKey = "link";
                    } else if (pm.getCard() != null && pm.getCard().getFingerprint() != null) {
                        dedupeKey = pm.getCard().getFingerprint();
                    } else {
                        dedupeKey = pm.getId();
                    }
                    if (!seenKeys.add(dedupeKey)) continue;
                    Map<String, Object> pmData = buildPaymentMethodMap(pm);
                    if (!pmData.isEmpty()) backups.add(pmData);
                }
            }
            if (!backups.isEmpty()) result.put("backupPaymentMethods", backups);
        } catch (StripeException e) {
            log.warn("Could not retrieve payment methods for customer {}: {}", stripeCustomerId, e.getMessage());
        }
        return result;
    }

    private Map<String, Object> buildPaymentMethodMap(PaymentMethod pm) {
        Map<String, Object> data = new HashMap<>();
        String type = pm.getType();
        if ("link".equals(type)) {
            data.put("pmId", pm.getId());
            data.put("brand", "link");
            data.put("type", "link");
        } else if (pm.getCard() != null) {
            data.put("pmId", pm.getId());
            data.put("last4", pm.getCard().getLast4());
            data.put("brand", pm.getCard().getBrand());
            data.put("expMonth", pm.getCard().getExpMonth());
            data.put("expYear", pm.getCard().getExpYear());
            data.put("type", "card");
        }
        return data;
    }

    public void setDefaultPaymentMethod(User user, String paymentMethodId) throws StripeException {
        if (user.getStripeCustomerId() == null) {
            throw new IllegalStateException("No billing account found.");
        }
        if (paymentMethodId == null || paymentMethodId.isBlank()) {
            throw new IllegalArgumentException("paymentMethodId is required.");
        }

        PaymentMethod pm = PaymentMethod.retrieve(paymentMethodId);
        if (!user.getStripeCustomerId().equals(pm.getCustomer())) {
            throw new IllegalArgumentException("Payment method does not belong to your account.");
        }

        Customer.retrieve(user.getStripeCustomerId()).update(
                CustomerUpdateParams.builder()
                        .setInvoiceSettings(CustomerUpdateParams.InvoiceSettings.builder()
                                .setDefaultPaymentMethod(paymentMethodId)
                                .build())
                        .build()
        );

        if (user.getStripeSubscriptionId() != null && !user.getStripeSubscriptionId().isBlank()) {
            Subscription.retrieve(user.getStripeSubscriptionId()).update(
                    SubscriptionUpdateParams.builder()
                            .setDefaultPaymentMethod(paymentMethodId)
                            .build()
            );
        }

        InvoiceListParams invoiceParams = InvoiceListParams.builder()
                .setCustomer(user.getStripeCustomerId())
                .setLimit(5L)
                .build();
        for (Invoice invoice : Invoice.list(invoiceParams).getData()) {
            String status = invoice.getStatus();
            if ("open".equalsIgnoreCase(status) || "uncollectible".equalsIgnoreCase(status)) {
                invoice.pay(InvoicePayParams.builder()
                        .setPaymentMethod(paymentMethodId)
                        .build());
                log.info("Retried invoice {} for user {} using payment method {}",
                        invoice.getId(), user.getUsername(), paymentMethodId);
                break;
            }
        }

        log.info("Default payment method updated to {} for user {}", paymentMethodId, user.getUsername());
    }

    private List<Map<String, Object>> listPaymentHistory(String stripeCustomerId) throws StripeException {
        InvoiceListParams params = InvoiceListParams.builder()
            .setCustomer(stripeCustomerId)
            .setLimit(12L)
            .build();

        InvoiceCollection invoices = Invoice.list(params);
        List<Map<String, Object>> history = new ArrayList<>();
        for (Invoice invoice : invoices.getData()) {
            InvoiceLineItem primaryLine = invoice.getLines() != null
                && invoice.getLines().getData() != null
                && !invoice.getLines().getData().isEmpty()
                    ? invoice.getLines().getData().get(0)
                    : null;
            Long periodStart = primaryLine != null && primaryLine.getPeriod() != null
                ? primaryLine.getPeriod().getStart()
                : invoice.getPeriodStart();
            Long periodEnd = primaryLine != null && primaryLine.getPeriod() != null
                ? primaryLine.getPeriod().getEnd()
                : invoice.getPeriodEnd();

            Map<String, Object> entry = new LinkedHashMap<>();
            entry.put("invoiceId", invoice.getId());
            entry.put("number", emptyIfNull(invoice.getNumber()));
            entry.put("status", emptyIfNull(invoice.getStatus()));
            entry.put("amountPaid", centsToDisplay(invoice.getAmountPaid()));
            entry.put("amountDue", centsToDisplay(invoice.getAmountDue()));
            entry.put("currency", invoice.getCurrency() != null ? invoice.getCurrency().toUpperCase() : "USD");
            entry.put("createdAt", epochToIso(invoice.getCreated()));
            entry.put("periodStart", epochToIso(periodStart));
            entry.put("periodEnd", epochToIso(periodEnd));
            entry.put("hostedInvoiceUrl", emptyIfNull(invoice.getHostedInvoiceUrl()));
            entry.put("invoicePdf", emptyIfNull(invoice.getInvoicePdf()));
            entry.put("description", deriveInvoiceDescription(invoice));
            history.add(entry);
        }
        return history;
    }

    private String deriveInvoiceDescription(Invoice invoice) {
        if (invoice.getLines() != null && invoice.getLines().getData() != null && !invoice.getLines().getData().isEmpty()) {
            String description = invoice.getLines().getData().get(0).getDescription();
            if (description != null && !description.isBlank()) {
                return description;
            }
        }
        return "Subscription charge";
    }

    private String normalizeStripeInterval(String stripeInterval) {
        if ("year".equalsIgnoreCase(stripeInterval)) {
            return "annual";
        }
        if ("month".equalsIgnoreCase(stripeInterval)) {
            return "monthly";
        }
        return emptyIfNull(stripeInterval);
    }

    private String centsToDisplay(Long amountInCents) {
        if (amountInCents == null) {
            return "0.00";
        }
        return String.format("%.2f", amountInCents / 100.0d);
    }

    private String epochToIso(Long epochSeconds) {
        if (epochSeconds == null) {
            return "";
        }
        return LocalDateTime.ofInstant(Instant.ofEpochSecond(epochSeconds), ZoneOffset.UTC).toString();
    }

    private String emptyIfNull(String value) {
        return value != null ? value : "";
    }

    private void requireActiveSubscription(User user) {
        if (user.getStripeSubscriptionId() == null) {
            throw new IllegalStateException("No active subscription found.");
        }
    }

    private static final long SUBSCRIPTION_CREATION_LOCK_TTL_SECONDS = 120;

    private boolean tryClaimSubscriptionCreationLock(String userId) {
        LocalDateTime now = LocalDateTime.now();
        LocalDateTime staleBefore = now.minusSeconds(SUBSCRIPTION_CREATION_LOCK_TTL_SECONDS);
        return userRepository.tryClaimSubscriptionCreationLock(userId, now, staleBefore);
    }

    private void releaseSubscriptionCreationLock(String userId) {
        userRepository.releaseSubscriptionCreationLock(userId);
    }

    private void assertSetupIntentBelongsToUser(User user, SetupIntent setupIntent) {
        if (user.getStripeCustomerId() == null || user.getStripeCustomerId().isBlank()) {
            throw new IllegalStateException("Billing account not ready.");
        }
        String intentCustomer = setupIntent.getCustomer();
        if (intentCustomer == null || intentCustomer.isBlank()) {
            throw new IllegalArgumentException("Invalid payment setup.");
        }
        if (!user.getStripeCustomerId().equals(intentCustomer)) {
            throw new IllegalArgumentException("This payment confirmation is not valid for your account.");
        }
    }

    public String syncStatusFromStripe(User user) {
        String cached = user.getSubscriptionStatus() != null ? user.getSubscriptionStatus() : "";
        if (user.getStripeSubscriptionId() == null || user.getStripeSubscriptionId().isBlank()) {
            return cached;
        }
        try {
            Subscription sub = Subscription.retrieve(user.getStripeSubscriptionId());
            String liveStatus = sub.getStatus() != null ? sub.getStatus() : "";

            LocalDateTime nowUtc = LocalDateTime.now(ZoneOffset.UTC);
            boolean periodEndStale = StripeFields.periodEnd(sub) != null
                    && (user.getSubscriptionCurrentPeriodEnd() == null
                        || !user.getSubscriptionCurrentPeriodEnd().isAfter(nowUtc));

            if (!liveStatus.equals(cached) || periodEndStale) {
                if (!liveStatus.equals(cached)) {
                    log.info("[syncStatusFromStripe] Stale status for user={}: cached={} live={}. Updating the database.",
                            user.getUsername(), cached, liveStatus);
                }
                if (periodEndStale) {
                    log.info("[syncStatusFromStripe] Stale periodEnd for user={}: cached={} live={}. Updating the database.",
                            user.getUsername(), user.getSubscriptionCurrentPeriodEnd(),
                            StripeFields.periodEnd(sub));
                }
                user.setSubscriptionStatus(liveStatus);
                if (StripeFields.periodEnd(sub) != null) {
                    user.setSubscriptionCurrentPeriodEnd(
                            LocalDateTime.ofInstant(
                                    Instant.ofEpochSecond(StripeFields.periodEnd(sub)),
                                    ZoneOffset.UTC));
                }
                userRepository.save(user);
                workspaceService.syncWorkspacesToOwnerPlan(user);
            }
            return liveStatus;
        } catch (StripeException e) {
            log.warn("[syncStatusFromStripe] Stripe lookup failed for user={}: {}. Using cached status.",
                    user.getUsername(), e.getMessage());
            return cached;
        }
    }
}
