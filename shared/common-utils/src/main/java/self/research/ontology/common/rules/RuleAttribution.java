package self.research.ontology.common.rules;

import org.semanticweb.owlapi.model.OWLAxiom;
import org.semanticweb.owlapi.model.OWLClassAssertionAxiom;
import org.semanticweb.owlapi.model.OWLDataPropertyAssertionAxiom;
import org.semanticweb.owlapi.model.OWLObjectPropertyAssertionAxiom;
import org.semanticweb.owlapi.model.SWRLArgument;
import org.semanticweb.owlapi.model.SWRLAtom;
import org.semanticweb.owlapi.model.SWRLClassAtom;
import org.semanticweb.owlapi.model.SWRLDataPropertyAtom;
import org.semanticweb.owlapi.model.SWRLIndividualArgument;
import org.semanticweb.owlapi.model.SWRLLiteralArgument;
import org.semanticweb.owlapi.model.SWRLObjectPropertyAtom;
import org.semanticweb.owlapi.model.SWRLRule;
import org.semanticweb.owlapi.model.SWRLVariable;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

public final class RuleAttribution {

    public static final long DEFAULT_BUDGET_MILLIS = 3_000;
    public static final long CANDIDATES_PER_RULE = 300_000;
    public static final int MAX_MODEL_FACTS = 400_000;

    public enum Result { PRODUCED, NOTHING_NEW, NO_MATCH, NOT_RUN, UNKNOWN }

    public record RuleSummary(String ruleName, String ruleId, Result result, int fired, int newFacts, int possibleFacts,
                              int alreadyKnown, int alreadyAsserted, String note, String closestIndividual) {
    }

    public record Outcome(List<RuleSummary> rules, Map<OWLAxiom, List<String>> producedBy,
                          Map<OWLAxiom, List<String>> couldComeFrom, int unexplained) {

        public static Outcome none() {
            return new Outcome(List.of(), Map.of(), Map.of(), 0);
        }

        public boolean exact() {
            return couldComeFrom.isEmpty() && rules.stream().noneMatch(rule -> rule.result() == Result.UNKNOWN);
        }

        public List<String> rulesFor(OWLAxiom fact) {
            return producedBy.getOrDefault(fact, List.of());
        }

        public List<String> possibleFor(OWLAxiom fact) {
            return couldComeFrom.getOrDefault(fact, List.of());
        }
    }

    private record Evaluated(SWRLRule rule, String name, String id, Result result, String note, RuleBodyMatcher.Outcome outcome) {
    }

    private RuleAttribution() {
    }

    public static Outcome of(Collection<SWRLRule> rules, Map<String, String> skippedById, Set<OWLAxiom> asserted,
                             Iterable<OWLAxiom> derived, Set<OWLAxiom> ruleConclusions, long budgetMillis) {
        if (rules.isEmpty() || ruleConclusions == null) {
            return Outcome.none();
        }
        List<OWLAxiom> facts = new ArrayList<>(asserted);
        derived.forEach(facts::add);
        RuleBodyMatcher.Model model = RuleBodyMatcher.Model.of(facts);
        long deadline = System.nanoTime() + Math.max(budgetMillis, 1) * 1_000_000L;
        List<Evaluated> evaluated = new ArrayList<>();
        for (SWRLRule rule : rules) {
            evaluated.add(evaluate(rule, skippedById, model, deadline));
        }

        Map<List<String>, List<String>> shared = new HashMap<>();
        Map<OWLAxiom, List<String>> producedBy = new LinkedHashMap<>();
        for (Evaluated e : evaluated) {
            if (e.outcome() != null) {
                for (OWLAxiom fact : e.outcome().conclusions()) {
                    if (ruleConclusions.contains(fact)) {
                        producedBy.merge(fact, List.of(e.name()), RuleAttribution::union);
                    }
                }
            }
        }
        producedBy.replaceAll((fact, names) -> shared.computeIfAbsent(names, k -> k));

        Map<OWLAxiom, List<String>> couldComeFrom = new LinkedHashMap<>();
        Map<String, Integer> possibleCounts = new HashMap<>();
        int unexplained = 0;
        for (OWLAxiom fact : ruleConclusions) {
            if (producedBy.containsKey(fact)) {
                continue;
            }
            List<String> candidates = new ArrayList<>();
            for (Evaluated e : evaluated) {
                if (e.result() != Result.NOT_RUN && headMatches(e.rule(), fact) && !candidates.contains(e.name())) {
                    candidates.add(e.name());
                    possibleCounts.merge(e.name(), 1, Integer::sum);
                }
            }
            if (candidates.isEmpty()) {
                unexplained++;
            } else {
                couldComeFrom.put(fact, shared.computeIfAbsent(List.copyOf(candidates), k -> k));
            }
        }

        List<RuleSummary> summaries = new ArrayList<>();
        for (Evaluated e : evaluated) {
            summaries.add(summarize(e, ruleConclusions, asserted, possibleCounts.getOrDefault(e.name(), 0)));
        }
        return new Outcome(List.copyOf(summaries), producedBy, couldComeFrom, unexplained);
    }

    private static Evaluated evaluate(SWRLRule rule, Map<String, String> skippedById, RuleBodyMatcher.Model model, long deadline) {
        String name = RuleExecution.ruleName(rule);
        String id = RuleExecution.ruleId(rule);
        if (skippedById.containsKey(id)) {
            return new Evaluated(rule, name, id, Result.NOT_RUN, skippedById.get(id), null);
        }
        if (model.size() > MAX_MODEL_FACTS) {
            return new Evaluated(rule, name, id, Result.UNKNOWN, "there are too many facts to check", null);
        }
        try {
            RuleBodyMatcher.Outcome outcome = new RuleBodyMatcher(model, deadline, CANDIDATES_PER_RULE).run(rule);
            for (OWLAxiom fact : outcome.conclusions()) {
                if (!model.contains(fact)) {
                    return new Evaluated(rule, name, id, Result.UNKNOWN, "some of its conclusions are not in the result", null);
                }
            }
            return new Evaluated(rule, name, id, null, outcome.stoppedAt(), outcome);
        } catch (RuleBodyMatcher.Unsupported e) {
            return new Evaluated(rule, name, id, Result.UNKNOWN, "it " + e.getMessage(), null);
        } catch (RuleBodyMatcher.Exhausted e) {
            return new Evaluated(rule, name, id, Result.UNKNOWN, "there were too many combinations to check in time", null);
        }
    }

    private static RuleSummary summarize(Evaluated e, Set<OWLAxiom> ruleConclusions, Set<OWLAxiom> asserted, int possible) {
        if (e.outcome() == null) {
            return new RuleSummary(e.name(), e.id(), e.result(), 0, 0, possible, 0, 0, e.note(), null);
        }
        int fresh = 0;
        int known = 0;
        int inOntology = 0;
        for (OWLAxiom fact : e.outcome().conclusions()) {
            if (ruleConclusions.contains(fact)) {
                fresh++;
            } else {
                known++;
                inOntology += asserted.contains(fact) ? 1 : 0;
            }
        }
        Result result;
        if (fresh > 0) {
            result = Result.PRODUCED;
        } else if (possible > 0) {
            result = Result.UNKNOWN;
        } else if (known > 0) {
            result = Result.NOTHING_NEW;
        } else {
            result = Result.NO_MATCH;
        }
        String note = result == Result.UNKNOWN ? "some facts of the kind it concludes have no confirmed source"
                : result == Result.NO_MATCH ? e.note() : null;
        String closest = result == Result.NO_MATCH && e.outcome().closestIndividual() != null
                ? e.outcome().closestIndividual().toString() : null;
        return new RuleSummary(e.name(), e.id(), result, e.outcome().matches(), fresh, possible, known, inOntology, note, closest);
    }

    private static List<String> union(List<String> a, List<String> b) {
        List<String> out = new ArrayList<>(a);
        b.stream().filter(name -> !out.contains(name)).forEach(out::add);
        return List.copyOf(out);
    }

    static boolean headMatches(SWRLRule rule, OWLAxiom fact) {
        for (SWRLAtom atom : rule.head().toList()) {
            if (atom instanceof SWRLClassAtom c && fact instanceof OWLClassAssertionAxiom a
                    && c.getPredicate().equals(a.getClassExpression()) && fits(c.getArgument(), a.getIndividual())) {
                return true;
            }
            if (atom instanceof SWRLObjectPropertyAtom o && fact instanceof OWLObjectPropertyAssertionAxiom a
                    && o.getPredicate().equals(a.getProperty()) && fits(o.getFirstArgument(), a.getSubject())
                    && fits(o.getSecondArgument(), a.getObject())) {
                return true;
            }
            if (atom instanceof SWRLDataPropertyAtom d && fact instanceof OWLDataPropertyAssertionAxiom a
                    && d.getPredicate().equals(a.getProperty()) && fits(d.getFirstArgument(), a.getSubject())
                    && fits(d.getSecondArgument(), a.getObject())) {
                return true;
            }
        }
        return false;
    }

    private static boolean fits(SWRLArgument arg, Object value) {
        if (arg instanceof SWRLVariable) {
            return true;
        }
        if (arg instanceof SWRLIndividualArgument i) {
            return i.getIndividual().equals(value);
        }
        return arg instanceof SWRLLiteralArgument l && RuleBodyMatcher.sameValue(l.getLiteral(), value);
    }
}
