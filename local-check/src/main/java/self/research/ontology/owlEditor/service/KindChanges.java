package self.research.ontology.owlEditor.service;

import org.semanticweb.owlapi.model.*;
import org.semanticweb.owlapi.model.parameters.Imports;
import org.semanticweb.owlapi.reasoner.InferenceType;
import org.semanticweb.owlapi.reasoner.OWLReasoner;
import org.semanticweb.owlapi.reasoner.OWLReasonerFactory;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;
import java.util.stream.Collectors;
import java.util.stream.Stream;

final class KindChanges {

    private static final int MOST_CLASSES = 8;
    private static final int MOST_KINDS = 5;

    private KindChanges() {
    }

    static Optional<Map<String, Object>> between(OWLOntology before, OWLOntology after, OWLReasonerFactory reasoners) {
        OWLReasoner now = reasoners.createReasoner(after);
        if (!now.isConsistent()) return Optional.empty();
        OWLReasoner was = reasoners.createReasoner(before);
        boolean comparable = was.isConsistent();
        now.precomputeInferences(InferenceType.CLASS_HIERARCHY);
        if (comparable) was.precomputeInferences(InferenceType.CLASS_HIERARCHY);
        List<Map<String, Object>> gained = new ArrayList<>();
        List<Map<String, Object>> lost = new ArrayList<>();
        int[] more = new int[2];
        Stream.concat(before.classesInSignature(Imports.INCLUDED), after.classesInSignature(Imports.INCLUDED))
                .filter(c -> !c.isBuiltIn()).distinct().sorted().forEach(c -> {
            if (!now.isSatisfiable(c)) return;
            Set<String> kinds = kinds(now, c);
            if (comparable && was.isSatisfiable(c)) {
                Set<String> earlier = kinds(was, c);
                more[0] += add(gained, c, without(kinds, earlier));
                more[1] += add(lost, c, without(earlier, kinds));
            } else {
                more[0] += add(gained, c, without(kinds, stated(after, c)));
            }
        });
        return Optional.of(LocalFileCheck.row(
                "gained", LocalFileCheck.row("classes", gained, "more", more[0]),
                "lost", LocalFileCheck.row("classes", lost, "more", more[1]),
                "compared", comparable));
    }

    private static int add(List<Map<String, Object>> list, OWLClass c, List<String> kinds) {
        if (kinds.isEmpty()) return 0;
        if (list.size() == MOST_CLASSES) return 1;
        int shown = Math.min(MOST_KINDS, kinds.size());
        list.add(LocalFileCheck.row("iri", c.getIRI().toString(), "kinds", kinds.subList(0, shown), "more", kinds.size() - shown));
        return 0;
    }

    private static List<String> without(Set<String> all, Set<String> known) {
        return all.stream().filter(iri -> !known.contains(iri)).toList();
    }

    private static Set<String> kinds(OWLReasoner reasoner, OWLClass c) {
        return Stream.concat(reasoner.getSuperClasses(c, false).entities(), reasoner.getEquivalentClasses(c).entities())
                .filter(other -> !other.isBuiltIn() && !other.equals(c))
                .map(other -> other.getIRI().toString())
                .collect(Collectors.toCollection(TreeSet::new));
    }

    private static Set<String> stated(OWLOntology ontology, OWLClass start) {
        Set<OWLClass> above = new TreeSet<>();
        Deque<OWLClass> left = new ArrayDeque<>(List.of(start));
        while (!left.isEmpty()) {
            OWLClass next = left.pop();
            ontology.importsClosure().flatMap(o -> o.subClassAxiomsForSubClass(next))
                    .map(OWLSubClassOfAxiom::getSuperClass).filter(OWLClassExpression::isNamed)
                    .map(OWLClassExpression::asOWLClass).filter(above::add).forEach(left::push);
        }
        ontology.importsClosure().flatMap(o -> o.equivalentClassesAxioms(start))
                .flatMap(OWLEquivalentClassesAxiom::namedClasses).forEach(above::add);
        return above.stream().map(c -> c.getIRI().toString()).collect(Collectors.toSet());
    }
}
