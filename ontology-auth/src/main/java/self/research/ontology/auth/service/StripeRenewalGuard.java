package self.research.ontology.auth.service;

import com.stripe.exception.StripeException;
import com.stripe.model.Subscription;
import org.springframework.stereotype.Component;
import self.research.ontology.auth.model.User;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Set;

@Component
public class StripeRenewalGuard {

    private static final Set<String> PAYING = Set.of("active", "trialing");
    private static final Set<String> STILL_LIVE = Set.of("active", "trialing", "past_due");

    private final SubscriptionStripeApi stripe;

    public StripeRenewalGuard(SubscriptionStripeApi stripe) {
        this.stripe = stripe;
    }

    public Subscription live(String subscriptionId) {
        try {
            return stripe.retrieve(subscriptionId);
        } catch (StripeException e) {
            throw new IllegalStateException("Could not read subscription " + subscriptionId + " from Stripe", e);
        }
    }

    public static boolean isCurrent(User user, String subscriptionId) {
        String current = user.getStripeSubscriptionId();
        return current == null || current.isBlank() || current.equals(subscriptionId);
    }

    public static boolean grantsAccess(Subscription live) {
        return live != null && live.getStatus() != null && PAYING.contains(live.getStatus());
    }

    public static boolean ignorableForUser(User user, Subscription live) {
        return !isCurrent(user, live.getId()) && (live.getStatus() == null || !STILL_LIVE.contains(live.getStatus()));
    }

    public static LocalDateTime futurePeriodEnd(Subscription live) {
        Long end = live == null ? null : live.getCurrentPeriodEnd();
        if (end == null || end <= Instant.now().getEpochSecond()) {
            return null;
        }
        return LocalDateTime.ofInstant(Instant.ofEpochSecond(end), ZoneOffset.UTC);
    }
}
