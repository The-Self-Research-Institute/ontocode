package self.research.ontology.owlEditor.service;

import self.research.ontology.owlEditor.service.HealthShapeSummaryService.Rule;

import java.util.ArrayList;

final class HealthRuleList extends ArrayList<Rule> {
    static final int MAX_CHARS = 2_000_000;

    private long chars;

    @Override
    public boolean add(Rule rule) {
        chars += length(rule.shape()) + length(rule.appliesTo()) + length(rule.path()) + length(rule.message());
        for (String sentence : rule.sentences()) {
            chars += sentence.length();
        }
        if (chars > MAX_CHARS) {
            throw new HealthShaclTrial.TrialLimit("SHAPES_LIMIT");
        }
        return super.add(rule);
    }

    private static int length(String text) {
        return text == null ? 0 : text.length();
    }
}
