package self.research.ontology.auth.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import self.research.ontology.auth.repository.UserRepository;

import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;

@Service
public class SubscriptionReconciler {

    private static final Logger log = LoggerFactory.getLogger(SubscriptionReconciler.class);
    private static final int PAGE = 100;

    private final UserRepository users;
    private final StripeService stripe;
    private final boolean enabled;
    private final long pauseMs;
    private final AtomicBoolean running = new AtomicBoolean();

    public SubscriptionReconciler(UserRepository users, StripeService stripe,
                                  @Value("${billing.reconcile.enabled:true}") boolean enabled,
                                  @Value("${billing.reconcile.pause-ms:150}") long pauseMs) {
        this.users = users;
        this.stripe = stripe;
        this.enabled = enabled;
        this.pauseMs = pauseMs;
    }

    @Scheduled(cron = "${billing.reconcile.cron:0 30 3 * * ?}")
    public void scheduled() {
        if (enabled) {
            reconcileAll();
        }
    }

    public int reconcileAll() {
        if (!running.compareAndSet(false, true)) {
            return 0;
        }
        int checked = 0;
        int failed = 0;
        try {
            String after = null;
            List<String> ids;
            do {
                ids = users.findIdsWithStripeSubscription(after, PAGE);
                for (String id : ids) {
                    after = id;
                    checked++;
                    if (!reconcileOne(id)) {
                        failed++;
                    }
                    pause();
                }
            } while (ids.size() == PAGE);
        } finally {
            running.set(false);
        }
        log.info("[Reconcile] Checked {} subscriptions against Stripe, {} could not be checked", checked, failed);
        return checked;
    }

    private boolean reconcileOne(String userId) {
        try {
            users.findById(userId).ifPresent(stripe::syncStatusFromStripe);
            return true;
        } catch (Exception e) {
            log.warn("[Reconcile] Could not reconcile user {}: {}", userId, e.getMessage());
            return false;
        }
    }

    private void pause() {
        if (pauseMs <= 0) {
            return;
        }
        try {
            Thread.sleep(pauseMs);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
