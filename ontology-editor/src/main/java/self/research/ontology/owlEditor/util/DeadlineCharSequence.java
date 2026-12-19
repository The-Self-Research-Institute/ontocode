package self.research.ontology.owlEditor.util;

import java.util.function.Supplier;

public final class DeadlineCharSequence implements CharSequence {

    public static final class Timeout extends RuntimeException {
        public Timeout() {
            super("Pattern matching took too long");
        }
    }

    private final CharSequence inner;
    private final long deadline;
    private final Supplier<? extends RuntimeException> onTimeout;
    private int calls;

    public DeadlineCharSequence(CharSequence inner, long deadlineNanos, Supplier<? extends RuntimeException> onTimeout) {
        this.inner = inner;
        this.deadline = deadlineNanos;
        this.onTimeout = onTimeout;
    }

    public static DeadlineCharSequence within(CharSequence inner, long budgetNanos) {
        return new DeadlineCharSequence(inner, System.nanoTime() + budgetNanos, Timeout::new);
    }

    @Override
    public char charAt(int index) {
        if ((++calls & 0xFFF) == 0 && System.nanoTime() > deadline) {
            throw onTimeout.get();
        }
        return inner.charAt(index);
    }

    @Override
    public int length() {
        return inner.length();
    }

    @Override
    public CharSequence subSequence(int start, int end) {
        return new DeadlineCharSequence(inner.subSequence(start, end), deadline, onTimeout);
    }

    @Override
    public String toString() {
        return inner.toString();
    }
}
