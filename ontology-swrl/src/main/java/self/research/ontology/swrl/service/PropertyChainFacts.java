package self.research.ontology.swrl.service;

import org.semanticweb.owlapi.model.AxiomType;
import org.semanticweb.owlapi.model.OWLAxiom;
import org.semanticweb.owlapi.model.OWLDataFactory;
import org.semanticweb.owlapi.model.OWLEquivalentObjectPropertiesAxiom;
import org.semanticweb.owlapi.model.OWLInverseObjectPropertiesAxiom;
import org.semanticweb.owlapi.model.OWLNamedIndividual;
import org.semanticweb.owlapi.model.OWLObjectProperty;
import org.semanticweb.owlapi.model.OWLObjectPropertyAssertionAxiom;
import org.semanticweb.owlapi.model.OWLObjectPropertyExpression;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.OWLSubObjectPropertyOfAxiom;
import org.semanticweb.owlapi.model.OWLSubPropertyChainOfAxiom;
import org.semanticweb.owlapi.model.OWLSymmetricObjectPropertyAxiom;
import org.semanticweb.owlapi.model.OWLTransitiveObjectPropertyAxiom;
import org.semanticweb.owlapi.model.parameters.AxiomAnnotations;
import org.semanticweb.owlapi.model.parameters.Imports;
import self.research.ontology.swrl.model.ExecutionResult;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

final class PropertyChainFacts {

    static final int MAX_FACTS = 100_000;
    private static final int MAX_ROUNDS = 64;

    record Outcome(boolean chains, int added, boolean capped) {
        void describe(ExecutionResult result) {
            if (!chains) {
                return;
            }
            List<String> notes = new ArrayList<>(result.getLimitations() == null ? List.of() : result.getLimitations());
            notes.add(capped
                    ? "Property-chain facts were only partly worked out because there were too many. Use Execute All for rules that depend on those facts."
                    : "Property-chain facts from the stated facts were made available to the rules. Facts that these rules conclude do not feed property chains in this run; Execute All handles that.");
            result.setLimitations(notes);
            result.setCompletion("completed_with_warnings");
        }
    }

    private record Chain(List<OWLObjectPropertyExpression> members, OWLObjectPropertyExpression target) {
    }

    private record Implication(OWLObjectPropertyExpression from, OWLObjectPropertyExpression to) {
    }

    private final Map<OWLObjectProperty, Map<OWLNamedIndividual, Set<OWLNamedIndividual>>> forward = new HashMap<>();
    private final Map<OWLObjectProperty, Map<OWLNamedIndividual, Set<OWLNamedIndividual>>> backward = new HashMap<>();
    private final int maxFacts;
    private int facts;

    private PropertyChainFacts(int maxFacts) {
        this.maxFacts = maxFacts;
    }

    static Outcome materialize(OWLOntology ontology) {
        return materialize(ontology, MAX_FACTS);
    }

    static Outcome materialize(OWLOntology ontology, int maxFacts) {
        Set<OWLSubPropertyChainOfAxiom> chainAxioms = ontology.getAxioms(AxiomType.SUB_PROPERTY_CHAIN_OF, Imports.INCLUDED);
        if (chainAxioms.isEmpty()) {
            return new Outcome(false, 0, false);
        }
        List<Chain> chains = new ArrayList<>();
        Set<OWLObjectProperty> targets = new LinkedHashSet<>();
        for (OWLSubPropertyChainOfAxiom axiom : chainAxioms) {
            chains.add(new Chain(axiom.getPropertyChain(), axiom.getSuperProperty()));
            targets.add(axiom.getSuperProperty().getNamedProperty());
        }
        for (OWLTransitiveObjectPropertyAxiom axiom : ontology.getAxioms(AxiomType.TRANSITIVE_OBJECT_PROPERTY, Imports.INCLUDED)) {
            chains.add(new Chain(List.of(axiom.getProperty(), axiom.getProperty()), axiom.getProperty()));
        }
        List<Implication> implications = implications(ontology);
        Set<OWLObjectProperty> reachable = reachable(targets, implications);

        PropertyChainFacts store = new PropertyChainFacts(maxFacts);
        Set<OWLObjectPropertyAssertionAxiom> stated = ontology.getAxioms(AxiomType.OBJECT_PROPERTY_ASSERTION, Imports.INCLUDED);
        for (OWLObjectPropertyAssertionAxiom axiom : stated) {
            if (axiom.getSubject().isNamed() && axiom.getObject().isNamed()) {
                store.add(axiom.getProperty(), axiom.getSubject().asOWLNamedIndividual(), axiom.getObject().asOWLNamedIndividual());
            }
        }
        boolean capped = store.saturate(chains, implications);

        OWLDataFactory df = ontology.getOWLOntologyManager().getOWLDataFactory();
        Set<OWLAxiom> added = new LinkedHashSet<>();
        for (OWLObjectProperty property : reachable) {
            store.forward.getOrDefault(property, Map.of()).forEach((subject, objects) -> {
                for (OWLNamedIndividual object : objects) {
                    OWLAxiom fact = df.getOWLObjectPropertyAssertionAxiom(property, subject, object);
                    if (!ontology.containsAxiom(fact, Imports.INCLUDED, AxiomAnnotations.IGNORE_AXIOM_ANNOTATIONS)) {
                        added.add(fact);
                    }
                }
            });
        }
        if (!added.isEmpty()) {
            ontology.getOWLOntologyManager().addAxioms(ontology, added);
        }
        return new Outcome(true, added.size(), capped);
    }

    private static List<Implication> implications(OWLOntology ontology) {
        List<Implication> implications = new ArrayList<>();
        for (OWLSubObjectPropertyOfAxiom axiom : ontology.getAxioms(AxiomType.SUB_OBJECT_PROPERTY, Imports.INCLUDED)) {
            implications.add(new Implication(axiom.getSubProperty(), axiom.getSuperProperty()));
        }
        for (OWLEquivalentObjectPropertiesAxiom axiom : ontology.getAxioms(AxiomType.EQUIVALENT_OBJECT_PROPERTIES, Imports.INCLUDED)) {
            List<OWLObjectPropertyExpression> properties = new ArrayList<>(axiom.getProperties());
            for (OWLObjectPropertyExpression left : properties) {
                for (OWLObjectPropertyExpression right : properties) {
                    if (!left.equals(right)) {
                        implications.add(new Implication(left, right));
                    }
                }
            }
        }
        for (OWLInverseObjectPropertiesAxiom axiom : ontology.getAxioms(AxiomType.INVERSE_OBJECT_PROPERTIES, Imports.INCLUDED)) {
            implications.add(new Implication(axiom.getFirstProperty(), axiom.getSecondProperty().getInverseProperty()));
            implications.add(new Implication(axiom.getSecondProperty(), axiom.getFirstProperty().getInverseProperty()));
        }
        for (OWLSymmetricObjectPropertyAxiom axiom : ontology.getAxioms(AxiomType.SYMMETRIC_OBJECT_PROPERTY, Imports.INCLUDED)) {
            implications.add(new Implication(axiom.getProperty(), axiom.getProperty().getInverseProperty()));
        }
        return implications;
    }

    private static Set<OWLObjectProperty> reachable(Set<OWLObjectProperty> targets, List<Implication> implications) {
        Map<OWLObjectProperty, Set<OWLObjectProperty>> links = new LinkedHashMap<>();
        for (Implication implication : implications) {
            links.computeIfAbsent(implication.from().getNamedProperty(), ignored -> new LinkedHashSet<>())
                    .add(implication.to().getNamedProperty());
        }
        Set<OWLObjectProperty> reachable = new LinkedHashSet<>(targets);
        ArrayDeque<OWLObjectProperty> pending = new ArrayDeque<>(targets);
        while (!pending.isEmpty()) {
            for (OWLObjectProperty linked : links.getOrDefault(pending.removeFirst(), Set.of())) {
                if (reachable.add(linked)) {
                    pending.addLast(linked);
                }
            }
        }
        return reachable;
    }

    private boolean saturate(List<Chain> chains, List<Implication> implications) {
        for (int round = 0; round < MAX_ROUNDS; round++) {
            boolean changed = false;
            for (Implication implication : implications) {
                for (OWLNamedIndividual[] pair : pairs(implication.from())) {
                    if (facts >= maxFacts) {
                        return true;
                    }
                    changed |= add(implication.to(), pair[0], pair[1]);
                }
            }
            for (Chain chain : chains) {
                for (OWLNamedIndividual[] pair : joined(chain.members())) {
                    if (facts >= maxFacts) {
                        return true;
                    }
                    changed |= add(chain.target(), pair[0], pair[1]);
                }
            }
            if (!changed) {
                return false;
            }
        }
        return true;
    }

    private List<OWLNamedIndividual[]> joined(List<OWLObjectPropertyExpression> members) {
        List<OWLNamedIndividual[]> result = new ArrayList<>();
        Map<OWLNamedIndividual, Set<OWLNamedIndividual>> first = edges(members.get(0));
        for (Map.Entry<OWLNamedIndividual, Set<OWLNamedIndividual>> start : first.entrySet()) {
            Set<OWLNamedIndividual> frontier = new LinkedHashSet<>(start.getValue());
            for (int i = 1; i < members.size() && !frontier.isEmpty(); i++) {
                Map<OWLNamedIndividual, Set<OWLNamedIndividual>> step = edges(members.get(i));
                Set<OWLNamedIndividual> next = new LinkedHashSet<>();
                for (OWLNamedIndividual node : frontier) {
                    next.addAll(step.getOrDefault(node, Set.of()));
                }
                frontier = next;
            }
            for (OWLNamedIndividual end : frontier) {
                result.add(new OWLNamedIndividual[]{start.getKey(), end});
                if (result.size() > maxFacts) {
                    return result;
                }
            }
        }
        return result;
    }

    private List<OWLNamedIndividual[]> pairs(OWLObjectPropertyExpression expression) {
        List<OWLNamedIndividual[]> result = new ArrayList<>();
        edges(expression).forEach((subject, objects) -> {
            for (OWLNamedIndividual object : objects) {
                result.add(new OWLNamedIndividual[]{subject, object});
            }
        });
        return result;
    }

    private Map<OWLNamedIndividual, Set<OWLNamedIndividual>> edges(OWLObjectPropertyExpression expression) {
        OWLObjectProperty property = expression.getNamedProperty();
        return (expression.isAnonymous() ? backward : forward).getOrDefault(property, Map.of());
    }

    private boolean add(OWLObjectPropertyExpression expression, OWLNamedIndividual subject, OWLNamedIndividual object) {
        OWLObjectProperty property = expression.getNamedProperty();
        OWLNamedIndividual from = expression.isAnonymous() ? object : subject;
        OWLNamedIndividual to = expression.isAnonymous() ? subject : object;
        boolean added = forward.computeIfAbsent(property, ignored -> new HashMap<>())
                .computeIfAbsent(from, ignored -> new LinkedHashSet<>()).add(to);
        if (added) {
            backward.computeIfAbsent(property, ignored -> new HashMap<>())
                    .computeIfAbsent(to, ignored -> new LinkedHashSet<>()).add(from);
            facts++;
        }
        return added;
    }
}
