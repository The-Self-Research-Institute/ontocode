package self.research.ontology.common.profile;

public record OwlProfileLimits(int maxViolations, long maxAxioms, double minFreeHeapRatio) {

    public static OwlProfileLimits defaults() {
        return new OwlProfileLimits(200, 2_000_000L, 0.15);
    }

    public OwlProfileLimits {
        if (maxViolations < 1) {
            maxViolations = 1;
        }
    }
}
