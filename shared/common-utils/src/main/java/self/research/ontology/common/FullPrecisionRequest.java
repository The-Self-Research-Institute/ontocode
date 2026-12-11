package self.research.ontology.common;

public final class FullPrecisionRequest {

    public static final String PARAMETER = "fullPrecision";
    public static final String HEADER = "X-Ontocode-Full-Precision";

    private static final ThreadLocal<Boolean> REQUESTED = new ThreadLocal<>();

    private FullPrecisionRequest() {
    }

    public static boolean requested() {
        return Boolean.TRUE.equals(REQUESTED.get());
    }

    public static void set(boolean on) {
        if (on) {
            REQUESTED.set(Boolean.TRUE);
        } else {
            REQUESTED.remove();
        }
    }

    public static void clear() {
        REQUESTED.remove();
    }

    public static boolean isOn(String value) {
        return value != null && value.trim().equalsIgnoreCase("true");
    }
}
