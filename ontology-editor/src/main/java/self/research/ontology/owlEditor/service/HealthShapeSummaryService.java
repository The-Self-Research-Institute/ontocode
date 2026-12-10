package self.research.ontology.owlEditor.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
public class HealthShapeSummaryService {

    public record Rule(String shape, String appliesTo, String path, List<String> sentences,
                       List<String> unsummarized, String severity, boolean deactivated, String message) {}

    public record Summary(String status, String reason, List<Rule> rules, List<String> warnings) {
        public Summary(String status, String reason, List<Rule> rules) {
            this(status, reason, rules, List.of());
        }
    }

    private final boolean enabled;

    public HealthShapeSummaryService(@Value("${ontocode.health.shacl-trial:false}") boolean enabled) {
        this.enabled = enabled;
    }

    public Summary summarize(String text) {
        return enabled ? HealthShapeSummary.summarize(text) : new Summary("DISABLED", null, List.of());
    }
}
