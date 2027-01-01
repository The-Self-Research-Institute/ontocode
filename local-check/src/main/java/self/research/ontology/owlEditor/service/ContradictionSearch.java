package self.research.ontology.owlEditor.service;

import org.semanticweb.owl.explanation.api.Explanation;
import org.semanticweb.owl.explanation.api.ExplanationGenerator;
import org.semanticweb.owl.explanation.api.ExplanationManager;
import org.semanticweb.owl.explanation.impl.blackbox.checker.InconsistentOntologyExplanationGeneratorFactory;
import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.model.*;
import org.semanticweb.owlapi.model.parameters.Imports;
import org.semanticweb.owlapi.reasoner.InferenceType;
import org.semanticweb.owlapi.reasoner.OWLReasoner;
import org.semanticweb.owlapi.reasoner.OWLReasonerFactory;
import self.research.ontology.common.JustificationRendering;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Deque;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Consumer;
import java.util.stream.Collectors;
import java.util.stream.Stream;

final class ContradictionSearch {

    private static final int MAX_EXPLAINED = 20;
    private static final long EXPLANATION_MILLIS = 20_000L;

    private final OWLOntology ontology;
    private final ReasonSentences wording;
    private final OWLReasonerFactory reasoners;

    ContradictionSearch(OWLOntology ontology, ReasonSentences wording, OWLReasonerFactory reasoners) {
        this.ontology = ontology;
        this.wording = wording;
        this.reasoners = reasoners;
    }

    record Result(boolean complete, boolean consistent, List<String> impossible, List<Map<String, Object>> why,
            List<Map<String, Object>> follows) {
    }

    private record Link(OWLClass empty, OWLClass under, OWLAxiom axiom) {
    }

    private record Cause(OWLClass start, List<OWLClass> loop, List<Link> dependents) {
    }

    void run(boolean explain, Consumer<Result> found) {
        OWLReasoner reasoner = reasoners.createReasoner(ontology);
        if (reasoner.isConsistent()) {
            found.accept(impossibleClasses(reasoner, explain));
            return;
        }
        OWLDataFactory data = ontology.getOWLOntologyManager().getOWLDataFactory();
        OWLAxiom nothingFits = data.getOWLSubClassOfAxiom(data.getOWLThing(), data.getOWLNothing());
        List<Map<String, Object>> why = explain ? List.of(because(nothingFits, false, "")) : List.of();
        found.accept(new Result(false, false, List.of(), why, List.of()));
        withoutIndividuals().ifPresent(search -> {
            OWLReasoner classesOnly = reasoners.createReasoner(search.ontology);
            Result rest = classesOnly.isConsistent() ? search.impossibleClasses(classesOnly, explain)
                    : new Result(true, false, List.of(), List.of(), List.of());
            found.accept(new Result(true, false, rest.impossible(), Stream.concat(why.stream(), rest.why().stream()).toList(),
                    rest.follows()));
        });
    }

    private Optional<ContradictionSearch> withoutIndividuals() {
        try {
            OWLOntology classes = OWLManager.createOWLOntologyManager().createOntology();
            classes.addAxioms(ontology.axioms(Imports.INCLUDED).filter(axiom -> !axiom.isOfType(AxiomType.ABoxAxiomTypes)
                    && axiom.isLogicalAxiom()));
            return Optional.of(new ContradictionSearch(classes, wording, reasoners));
        } catch (OWLOntologyCreationException e) {
            return Optional.empty();
        }
    }

    private Result impossibleClasses(OWLReasoner reasoner, boolean explain) {
        OWLDataFactory data = ontology.getOWLOntologyManager().getOWLDataFactory();
        reasoner.precomputeInferences(InferenceType.CLASS_HIERARCHY);
        List<OWLClass> impossible = reasoner.getUnsatisfiableClasses().entities().filter(c -> !c.isOWLNothing()).toList();
        List<Map<String, Object>> why = new ArrayList<>();
        List<Map<String, Object>> follows = new ArrayList<>();
        if (explain) explainEachCause(impossible, why, follows);
        return new Result(true, true, impossible.stream().map(c -> c.getIRI().toString()).toList(), why, follows);
    }

    private void explainEachCause(List<OWLClass> impossible, List<Map<String, Object>> why, List<Map<String, Object>> follows) {
        OWLDataFactory data = ontology.getOWLOntologyManager().getOWLDataFactory();
        Map<OWLClass, List<Link>> needs = needs(new LinkedHashSet<>(impossible));
        Map<OWLClass, List<Link>> neededBy = new HashMap<>();
        needs.forEach((child, links) -> links.forEach(link ->
                neededBy.computeIfAbsent(link.empty(), key -> new ArrayList<>()).add(new Link(child, link.empty(), link.axiom()))));
        Set<OWLClass> clashing = ontology.axioms(AxiomType.DISJOINT_CLASSES, Imports.INCLUDED)
                .flatMap(OWLAxiom::classesInSignature).collect(Collectors.toSet());
        Set<OWLClass> reached = new HashSet<>();
        List<Cause> causes = new ArrayList<>();
        for (OWLClass first : startsFirst(impossible, neededBy)) {
            if (reached.contains(first)) continue;
            List<OWLClass> loop = reachable(first, needs, new HashSet<>()).stream().map(Link::empty).toList();
            OWLClass start = clashing.contains(first) ? first : loop.stream().filter(clashing::contains).findFirst().orElse(first);
            causes.add(new Cause(start, loop.isEmpty() ? List.of() : Stream.concat(Stream.of(first), loop.stream())
                    .filter(c -> !c.equals(start)).toList(), reachable(start, neededBy, reached)));
        }
        List<Cause> largest = causes.stream()
                .sorted(Comparator.comparingInt((Cause cause) -> cause.dependents().size()).reversed())
                .limit(MAX_EXPLAINED).toList();
        largest.forEach(cause -> {
            why.add(emptiness(cause.start()));
            cause.dependents().forEach(link -> follows.add(follow(link.empty(), link.under(), link.axiom())));
        });
        largest.stream().flatMap(cause -> cause.loop().stream()).limit(MAX_EXPLAINED).forEach(c -> why.add(emptiness(c)));
    }

    private Map<String, Object> emptiness(OWLClass c) {
        OWLDataFactory data = ontology.getOWLOntologyManager().getOWLDataFactory();
        return because(data.getOWLSubClassOfAxiom(c, data.getOWLNothing()), true, c.getIRI().toString());
    }

    private static List<OWLClass> startsFirst(List<OWLClass> impossible, Map<OWLClass, List<Link>> neededBy) {
        List<OWLClass> finished = new ArrayList<>();
        Set<OWLClass> seen = new HashSet<>();
        Deque<OWLClass> path = new ArrayDeque<>();
        Deque<Iterator<Link>> rest = new ArrayDeque<>();
        for (OWLClass c : impossible) {
            if (!seen.add(c)) continue;
            path.push(c);
            rest.push(neededBy.getOrDefault(c, List.of()).iterator());
            while (!path.isEmpty()) {
                if (!rest.peek().hasNext()) {
                    rest.pop();
                    finished.add(path.pop());
                    continue;
                }
                OWLClass next = rest.peek().next().empty();
                if (!seen.add(next)) continue;
                path.push(next);
                rest.push(neededBy.getOrDefault(next, List.of()).iterator());
            }
        }
        Collections.reverse(finished);
        return finished;
    }

    private static List<Link> reachable(OWLClass from, Map<OWLClass, List<Link>> links, Set<OWLClass> reached) {
        List<Link> found = new ArrayList<>();
        reached.add(from);
        Deque<OWLClass> next = new ArrayDeque<>(List.of(from));
        while (!next.isEmpty()) {
            OWLClass under = next.removeFirst();
            for (Link link : links.getOrDefault(under, List.of())) {
                if (!reached.add(link.empty())) continue;
                found.add(new Link(link.empty(), under, link.axiom()));
                next.add(link.empty());
            }
        }
        return found;
    }

    private Map<String, Object> follow(OWLClass child, OWLClass under, OWLAxiom axiom) {
        Map<String, Object> follow = new LinkedHashMap<>();
        follow.put("iri", child.getIRI().toString());
        follow.put("under", under.getIRI().toString());
        follow.put("because", reason(axiom, ""));
        return follow;
    }

    private Map<OWLClass, List<Link>> needs(Set<OWLClass> impossible) {
        Map<OWLClass, List<Link>> needs = new HashMap<>();
        ontology.axioms(AxiomType.SUBCLASS_OF, Imports.INCLUDED).filter(axiom -> axiom.getSubClass().isNamed())
                .sorted().forEach(axiom -> need(needs, impossible, axiom.getSubClass().asOWLClass(), axiom.getSuperClass(), axiom));
        ontology.axioms(AxiomType.EQUIVALENT_CLASSES, Imports.INCLUDED).sorted().forEach(axiom -> {
            List<OWLClassExpression> same = axiom.classExpressions().toList();
            same.stream().filter(OWLClassExpression::isNamed).forEach(named -> same.stream().filter(other -> other != named)
                    .forEach(other -> need(needs, impossible, named.asOWLClass(), other, axiom)));
        });
        return needs;
    }

    private static void need(Map<OWLClass, List<Link>> needs, Set<OWLClass> impossible, OWLClass child,
            OWLClassExpression required, OWLAxiom axiom) {
        if (!impossible.contains(child)) return;
        required(required).filter(empty -> !empty.equals(child) && impossible.contains(empty)).forEach(empty ->
                needs.computeIfAbsent(child, key -> new ArrayList<>()).add(new Link(empty, child, axiom)));
    }

    private static Stream<OWLClass> required(OWLClassExpression expression) {
        return switch (expression) {
            case OWLClass named -> Stream.of(named);
            case OWLObjectSomeValuesFrom some -> required(some.getFiller());
            case OWLObjectMinCardinality least when least.getCardinality() > 0 -> required(least.getFiller());
            case OWLObjectExactCardinality exact when exact.getCardinality() > 0 -> required(exact.getFiller());
            case OWLObjectIntersectionOf all -> all.operands().flatMap(ContradictionSearch::required);
            default -> Stream.empty();
        };
    }

    private Map<String, Object> because(OWLAxiom entailment, boolean consistent, String about) {
        List<Map<String, Object>> reasons = generator(consistent).getExplanations(entailment, 1).stream().findFirst()
                .map(Explanation::getAxioms).orElse(Set.of()).stream()
                .sorted(Comparator.comparing(JustificationRendering::isConflictAxiom).thenComparing(Object::toString))
                .map(axiom -> reason(axiom, about)).toList();
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("iri", about);
        result.put("because", reasons);
        return result;
    }

    private ExplanationGenerator<OWLAxiom> generator(boolean consistent) {
        if (consistent) {
            return ExplanationManager.createExplanationGeneratorFactory(reasoners, OWLManager::createOWLOntologyManager)
                    .createExplanationGenerator(ontology);
        }
        return new InconsistentOntologyExplanationGeneratorFactory(reasoners,
                ontology.getOWLOntologyManager().getOWLDataFactory(), OWLManager::createOWLOntologyManager,
                EXPLANATION_MILLIS).createExplanationGenerator(ontology);
    }

    private Map<String, Object> reason(OWLAxiom axiom, String about) {
        Map<String, Object> reason = new LinkedHashMap<>();
        reason.put("text", wording.sentence(axiom, about));
        reason.put("formal", wording.formal(axiom));
        reason.put("iris", iris(axiom));
        if (ReasonSentences.speaksOf(axiom, about)) reason.put("self", true);
        ReasonSentences.asStatement(axiom).ifPresent(statement -> reason.put("rm", statement));
        return reason;
    }

    private static List<String> iris(OWLAxiom axiom) {
        Set<String> iris = new LinkedHashSet<>();
        if (axiom instanceof OWLClassAssertionAxiom a && a.getIndividual().isNamed()) {
            iris.add(a.getIndividual().asOWLNamedIndividual().getIRI().toString());
        }
        if (axiom instanceof OWLSubClassOfAxiom a && a.getSubClass().isNamed()) {
            iris.add(a.getSubClass().asOWLClass().getIRI().toString());
        }
        axiom.signature().filter(entity -> !entity.isBuiltIn()).forEach(entity -> iris.add(entity.getIRI().toString()));
        return new ArrayList<>(iris);
    }
}
