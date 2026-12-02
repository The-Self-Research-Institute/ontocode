package self.research.ontology.swrl.model;

import java.util.List;

public record SkippedRule(String ruleName, String reason) {

    public static final String DISABLED = "This rule is disabled.";

    public static String noneRunnableMessage(List<SkippedRule> skipped) {
        boolean allDisabled = !skipped.isEmpty() && skipped.stream().allMatch(s -> DISABLED.equals(s.reason()));
        return allDisabled ? "The selected rules are turned off. Turn a rule on to run it."
                : "No valid rules found for the given IDs";
    }
}
