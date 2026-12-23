package self.research.ontology.auth.service;

import com.stripe.model.Invoice;
import com.stripe.model.InvoicePayment;
import com.stripe.model.PaymentIntent;
import com.stripe.model.Subscription;
import com.stripe.model.SubscriptionItem;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

public final class StripeFields {

    private StripeFields() {
    }

    public static Long periodEnd(Subscription subscription) {
        if (subscription == null || subscription.getItems() == null || subscription.getItems().getData() == null) {
            return null;
        }
        return subscription.getItems().getData().stream()
                .map(SubscriptionItem::getCurrentPeriodEnd)
                .filter(Objects::nonNull)
                .findFirst()
                .orElse(null);
    }

    public static void setPeriodEnd(Subscription subscription, Long periodEnd) {
        if (subscription.getItems() == null || subscription.getItems().getData() == null
                || subscription.getItems().getData().isEmpty()) {
            return;
        }
        subscription.getItems().getData().get(0).setCurrentPeriodEnd(periodEnd);
    }

    public static String subscriptionId(Invoice invoice) {
        Invoice.Parent parent = invoice.getParent();
        return parent == null || parent.getSubscriptionDetails() == null
                ? null : parent.getSubscriptionDetails().getSubscription();
    }

    public static void setSubscriptionId(Invoice invoice, String subscriptionId) {
        Invoice.Parent parent = invoice.getParent() == null ? new Invoice.Parent() : invoice.getParent();
        Invoice.Parent.SubscriptionDetails details = parent.getSubscriptionDetails() == null
                ? new Invoice.Parent.SubscriptionDetails() : parent.getSubscriptionDetails();
        details.setSubscription(subscriptionId);
        parent.setSubscriptionDetails(details);
        invoice.setParent(parent);
    }

    static PaymentIntent paymentIntent(Invoice invoice) {
        if (invoice == null || invoice.getPayments() == null || invoice.getPayments().getData() == null) {
            return null;
        }
        List<InvoicePayment> usable = new ArrayList<>();
        for (InvoicePayment payment : invoice.getPayments().getData()) {
            if (!"canceled".equals(payment.getStatus()) && payment.getPayment() != null
                    && payment.getPayment().getPaymentIntentObject() != null) {
                usable.add(payment);
            }
        }
        return usable.stream()
                .filter(payment -> Boolean.TRUE.equals(payment.getIsDefault()))
                .findFirst()
                .or(() -> usable.stream().findFirst())
                .map(payment -> payment.getPayment().getPaymentIntentObject())
                .orElse(null);
    }
}
