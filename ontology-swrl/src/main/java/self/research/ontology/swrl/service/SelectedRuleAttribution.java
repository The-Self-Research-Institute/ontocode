package self.research.ontology.swrl.service;

import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLAxiom;
import org.semanticweb.owlapi.model.OWLDataFactory;
import org.semanticweb.owlapi.model.OWLLiteral;
import org.swrlapi.core.SWRLAPIRule;
import org.swrlapi.core.SWRLRuleEngine;
import self.research.ontology.swrl.model.ExecutionResult;
import self.research.ontology.swrl.model.InferredAxiom;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

final class SelectedRuleAttribution {

    static final int MAX_SEEDS = 20_000;
    static final int MAX_SOLUTIONS = 5_000;
    static final long BUDGET_NANOS = 3_000_000_000L;

    private static final OWLDataFactory DF = OWLManager.getOWLDataFactory();

    private record Evaluated(OntologyRules.Entry rule, List<RuleEvidence.Step> head, Set<OWLAxiom> conclusions,
                             int fired, String result, String note, String closest) {
    }

    private SelectedRuleAttribution() {
    }

    static void apply(ExecutionResult result, SWRLRuleEngine engine, List<OntologyRules.Entry> rules,
                      Set<OWLAxiom> asserted, Set<OWLAxiom> inferred, List<OWLAxiom> ordered, Set<OWLAxiom> conclusions) {
        RuleEvidence.Facts facts = RuleEvidence.Facts.of(asserted, inferred);
        long deadline = System.nanoTime() + BUDGET_NANOS;
        List<Evaluated> evaluated = new ArrayList<>();
        for (OntologyRules.Entry rule : rules) {
            SWRLAPIRule parsed = parsed(engine, rule);
            evaluated.add(parsed == null ? unknown(rule, null, "it could not be read")
                    : evaluate(rule, parsed, facts, asserted, inferred, deadline));
        }
        Set<OWLAxiom> fresh = new LinkedHashSet<>();
        conclusions.stream().filter(axiom -> !asserted.contains(axiom)).forEach(fresh::add);
        Map<OWLAxiom, List<String>> exact = new HashMap<>();
        for (Evaluated e : evaluated) {
            e.conclusions().stream().filter(fresh::contains)
                    .forEach(axiom -> exact.computeIfAbsent(axiom, k -> new ArrayList<>()).add(e.rule().name()));
        }
        Map<OWLAxiom, List<String>> possible = new HashMap<>();
        Map<String, Integer> possibleCounts = new HashMap<>();
        for (OWLAxiom axiom : fresh) {
            if (exact.containsKey(axiom)) {
                continue;
            }
            for (Evaluated e : evaluated) {
                if (e.head() != null && e.head().stream().anyMatch(step -> fits(step, axiom))) {
                    possible.computeIfAbsent(axiom, k -> new ArrayList<>()).add(e.rule().name());
                    possibleCounts.merge(e.rule().name(), 1, Integer::sum);
                }
            }
        }
        for (int i = 0; i < ordered.size() && i < result.getInferredAxioms().size(); i++) {
            InferredAxiom item = result.getInferredAxioms().get(i);
            item.setRuleNames(exact.get(ordered.get(i)));
            item.setPossibleRuleNames(possible.get(ordered.get(i)));
        }
        List<Map<String, Object>> rows = new ArrayList<>();
        boolean exactAll = possible.isEmpty();
        for (Evaluated e : evaluated) {
            int newFacts = (int) e.conclusions().stream().filter(fresh::contains).count();
            int known = (int) e.conclusions().stream().filter(axiom -> !fresh.contains(axiom)).count();
            int inOntology = (int) e.conclusions().stream().filter(asserted::contains).count();
            int maybe = possibleCounts.getOrDefault(e.rule().name(), 0);
            String outcome = e.result() != null ? e.result() : newFacts > 0 ? "PRODUCED" : maybe > 0 ? "UNKNOWN"
                    : known > 0 ? "NOTHING_NEW" : "NO_MATCH";
            exactAll &= !"UNKNOWN".equals(outcome);
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("ruleName", e.rule().name());
            row.put("ruleId", e.rule().id());
            row.put("result", outcome);
            row.put("fired", e.fired());
            row.put("newFacts", newFacts);
            row.put("possibleFacts", maybe);
            row.put("alreadyKnown", known);
            row.put("alreadyAsserted", inOntology);
            row.put("note", "NO_MATCH".equals(outcome) || e.result() != null ? e.note()
                    : "UNKNOWN".equals(outcome) ? "some facts of the kind it concludes have no confirmed source" : null);
            row.put("closestIndividual", "NO_MATCH".equals(outcome) ? e.closest() : null);
            rows.add(row);
        }
        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("exact", exactAll);
        summary.put("rules", rows);
        summary.put("unexplained", (int) fresh.stream().filter(a -> !exact.containsKey(a) && !possible.containsKey(a)).count());
        result.setRuleSummary(summary);
    }

    private static SWRLAPIRule parsed(SWRLRuleEngine engine, OntologyRules.Entry rule) {
        try {
            return engine.getSWRLRule(rule.engineName()).orElse(null);
        } catch (org.swrlapi.exceptions.SWRLRuleException e) {
            return null;
        }
    }

    private static Evaluated unknown(OntologyRules.Entry rule, List<RuleEvidence.Step> head, String note) {
        return new Evaluated(rule, head, Set.of(), 0, "UNKNOWN", note, null);
    }

    private static Evaluated evaluate(OntologyRules.Entry rule, SWRLAPIRule parsed, RuleEvidence.Facts facts,
                                      Set<OWLAxiom> asserted, Set<OWLAxiom> inferred, long deadline) {
        List<RuleEvidence.Step> head;
        List<RuleEvidence.Step> body;
        try {
            head = RuleEvidence.parse(parsed.getHeadAtoms());
            body = RuleEvidence.parse(parsed.getBodyAtoms());
        } catch (RuleEvidence.Unsupported e) {
            return unknown(rule, null, "it uses " + e.getMessage() + ", which this summary cannot check");
        }
        RuleEvidence.Step root = body.stream().filter(step -> !step.isBuiltin()).findFirst().orElse(null);
        if (root == null || head.stream().anyMatch(RuleEvidence.Step::isBuiltin)) {
            return unknown(rule, head, "it has a form this summary cannot check");
        }
        RuleEvidence.Term rootTerm = root.args().get(0);
        List<Object> seeds = new ArrayList<>(rootTerm.isVariable() ? candidates(root, facts) : List.of(Boolean.TRUE));
        if (seeds.size() > MAX_SEEDS) {
            return unknown(rule, head, "there were too many combinations to check in time");
        }
        Set<OWLAxiom> produced = new LinkedHashSet<>();
        int fired = 0;
        RuleEvidence.Failure best = null;
        Object bestSeed = null;
        try {
            for (Object seed : seeds) {
                if (System.nanoTime() > deadline) {
                    return unknown(rule, head, "there were too many combinations to check in time");
                }
                RuleEvidence.Solver solver = new RuleEvidence.Solver(facts, body, MAX_SOLUTIONS);
                solver.run(rootTerm.isVariable() ? Map.of(rootTerm.variable(), seed) : Map.of());
                if (solver.limitHit || solver.solutions.size() >= MAX_SOLUTIONS) {
                    return unknown(rule, head, "there were too many combinations to check in time");
                }
                fired += solver.solutions.size();
                for (Map<String, Object> binding : solver.solutions) {
                    for (RuleEvidence.Step step : head) {
                        OWLAxiom fact = instantiate(step, binding);
                        if (fact == null || (!inferred.contains(fact) && !asserted.contains(fact))) {
                            return unknown(rule, head, "some of its conclusions are not in the result");
                        }
                        produced.add(fact);
                    }
                }
                if (solver.best != null && (best == null || solver.best.satisfied() > best.satisfied())) {
                    best = solver.best;
                    bestSeed = seed;
                }
            }
        } catch (RuleEvidence.Unsupported e) {
            return unknown(rule, head, "it " + e.getMessage());
        }
        String note = best != null ? body.get(best.stepIndex()).text().replace("swrlb:", "") : root.text();
        String closest = bestSeed instanceof IRI iri ? iri.toString() : null;
        return new Evaluated(rule, head, produced, fired, null, note, closest);
    }

    private static List<Object> candidates(RuleEvidence.Step root, RuleEvidence.Facts facts) {
        if ("class".equals(root.kind())) {
            return new ArrayList<>(facts.classes.getOrDefault(root.predicate(), Map.of()).keySet());
        }
        Map<IRI, List<Object[]>> source = "object".equals(root.kind()) ? facts.objects : facts.data;
        Set<Object> subjects = new LinkedHashSet<>();
        source.getOrDefault(root.predicate(), List.of()).forEach(edge -> subjects.add(edge[0]));
        return new ArrayList<>(subjects);
    }

    private static Object value(RuleEvidence.Term term, Map<String, Object> binding) {
        return term.isVariable() ? binding.get(term.variable()) : term.constant();
    }

    private static OWLAxiom instantiate(RuleEvidence.Step step, Map<String, Object> binding) {
        Object first = value(step.args().get(0), binding);
        if (!(first instanceof IRI subject)) {
            return null;
        }
        if ("class".equals(step.kind())) {
            return DF.getOWLClassAssertionAxiom(DF.getOWLClass(step.predicate()), DF.getOWLNamedIndividual(subject));
        }
        Object second = value(step.args().get(1), binding);
        if ("object".equals(step.kind()) && second instanceof IRI object) {
            return DF.getOWLObjectPropertyAssertionAxiom(DF.getOWLObjectProperty(step.predicate()),
                    DF.getOWLNamedIndividual(subject), DF.getOWLNamedIndividual(object));
        }
        if ("data".equals(step.kind()) && second instanceof OWLLiteral literal) {
            return DF.getOWLDataPropertyAssertionAxiom(DF.getOWLDataProperty(step.predicate()), DF.getOWLNamedIndividual(subject), literal);
        }
        return null;
    }

    private static boolean fits(RuleEvidence.Step step, OWLAxiom axiom) {
        Map<String, Object> free = new HashMap<>();
        OWLAxiom shape = instantiate(new RuleEvidence.Step(step.kind(), step.predicate(), step.builtin(),
                step.args().stream().map(t -> t.isVariable() ? new RuleEvidence.Term(null, placeholder(axiom, step, t)) : t).toList(),
                step.index()), free);
        return shape != null && shape.equals(axiom);
    }

    private static Object placeholder(OWLAxiom axiom, RuleEvidence.Step step, RuleEvidence.Term term) {
        int position = step.args().indexOf(term);
        if (axiom instanceof org.semanticweb.owlapi.model.OWLClassAssertionAxiom a && a.getIndividual().isNamed()) {
            return a.getIndividual().asOWLNamedIndividual().getIRI();
        }
        if (axiom instanceof org.semanticweb.owlapi.model.OWLObjectPropertyAssertionAxiom a && a.getSubject().isNamed() && a.getObject().isNamed()) {
            return (position == 0 ? a.getSubject() : a.getObject()).asOWLNamedIndividual().getIRI();
        }
        if (axiom instanceof org.semanticweb.owlapi.model.OWLDataPropertyAssertionAxiom a && a.getSubject().isNamed()) {
            return position == 0 ? a.getSubject().asOWLNamedIndividual().getIRI() : a.getObject();
        }
        return null;
    }
}
