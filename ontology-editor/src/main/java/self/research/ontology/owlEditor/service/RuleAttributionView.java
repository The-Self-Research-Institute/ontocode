package self.research.ontology.owlEditor.service;

import org.semanticweb.owlapi.model.AxiomType;
import org.semanticweb.owlapi.model.OWLAxiom;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.SWRLRule;
import org.semanticweb.owlapi.model.parameters.Imports;
import self.research.ontology.common.rules.RuleAttribution;
import self.research.ontology.common.rules.RuleExecution;
import self.research.ontology.common.rules.RuleExecutionResult;
import self.research.ontology.common.rules.RuleExecutionResult.DerivedFact;
import self.research.ontology.common.rules.RuleExecutionResult.Origin;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

public final class RuleAttributionView {

    private RuleAttributionView() {
    }

    public static RuleAttribution.Outcome attribute(OWLOntology ontology, RuleExecutionResult result, Set<OWLAxiom> asserted,
                                                    Set<OWLAxiom> ruleConclusions) {
        if (ruleConclusions == null) {
            return RuleAttribution.Outcome.none();
        }
        Map<String, String> skipped = new LinkedHashMap<>();
        result.skippedRules().forEach(rule -> skipped.putIfAbsent(rule.ruleId(), rule.reason()));
        List<SWRLRule> rules = ontology.getAxioms(AxiomType.SWRL_RULE, Imports.INCLUDED).stream()
                .sorted(Comparator.comparing(RuleExecution::ruleName)).toList();
        return RuleAttribution.of(rules, skipped, asserted,
                result.derived().stream().map(DerivedFact::axiom).toList(), ruleConclusions, RuleAttribution.DEFAULT_BUDGET_MILLIS);
    }

    public static Map<String, Object> summary(RuleAttribution.Outcome outcome, RuleExecutionPresenter.Full full,
                                              List<DerivedFact> derived, Set<OWLAxiom> ruleConclusions) {
        if (ruleConclusions == null) {
            return null;
        }
        Set<OWLAxiom> ruleDependent = new HashSet<>();
        derived.stream().filter(fact -> fact.origin() == Origin.RULE_ENGINE).forEach(fact -> ruleDependent.add(fact.axiom()));
        long followOn = full.conclusions().stream().filter(axiom -> ruleDependent.contains(axiom) && !ruleConclusions.contains(axiom)).count();
        List<Map<String, Object>> rules = new ArrayList<>();
        for (RuleAttribution.RuleSummary rule : outcome.rules()) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("ruleName", rule.ruleName());
            row.put("ruleId", rule.ruleId());
            row.put("result", rule.result().name());
            row.put("fired", rule.fired());
            row.put("newFacts", rule.newFacts());
            row.put("possibleFacts", rule.possibleFacts());
            row.put("alreadyKnown", rule.alreadyKnown());
            row.put("alreadyAsserted", rule.alreadyAsserted());
            row.put("note", rule.note());
            row.put("closestIndividual", rule.closestIndividual());
            rules.add(row);
        }
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("exact", outcome.exact());
        body.put("rules", rules);
        body.put("unexplained", outcome.unexplained());
        body.put("followOnFacts", followOn);
        return body;
    }

    public static Map<String, Object> toJson(OWLAxiom axiom, String category, Set<OWLAxiom> ruleConclusions,
                                             RuleAttribution.Outcome outcome) {
        Map<String, Object> item = RuleExecutionPresenter.toJson(axiom, category, ruleConclusions);
        if (outcome != null && ruleConclusions != null && ruleConclusions.contains(axiom)) {
            List<String> exact = outcome.rulesFor(axiom);
            if (!exact.isEmpty()) {
                item.put("ruleNames", exact);
            } else {
                item.put("possibleRuleNames", outcome.possibleFor(axiom));
            }
        }
        return item;
    }

    public static boolean concludedBy(RuleAttribution.Outcome outcome, OWLAxiom axiom, String ruleName) {
        return outcome != null && (outcome.rulesFor(axiom).contains(ruleName) || outcome.possibleFor(axiom).contains(ruleName));
    }

    public static RuleAttribution.Outcome keep(RuleAttribution.Outcome outcome, Set<OWLAxiom> kept) {
        if (outcome == null || kept == null) {
            return outcome;
        }
        Map<OWLAxiom, List<String>> producedBy = new LinkedHashMap<>();
        Map<OWLAxiom, List<String>> couldComeFrom = new LinkedHashMap<>();
        outcome.producedBy().forEach((axiom, names) -> {
            if (kept.contains(axiom)) {
                producedBy.put(axiom, names);
            }
        });
        outcome.couldComeFrom().forEach((axiom, names) -> {
            if (kept.contains(axiom)) {
                couldComeFrom.put(axiom, names);
            }
        });
        return new RuleAttribution.Outcome(outcome.rules(), producedBy, couldComeFrom, outcome.unexplained());
    }
}
