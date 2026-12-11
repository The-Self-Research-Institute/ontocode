package self.research.ontology.owlEditor.service;

import org.semanticweb.owlapi.model.OWLAnonymousIndividual;
import org.semanticweb.owlapi.model.OWLAxiom;
import org.semanticweb.owlapi.model.OWLClassAssertionAxiom;
import org.semanticweb.owlapi.model.OWLDataFactory;
import org.semanticweb.owlapi.model.OWLDataPropertyAssertionAxiom;
import org.semanticweb.owlapi.model.OWLIndividual;
import org.semanticweb.owlapi.model.OWLObjectPropertyAssertionAxiom;
import org.semanticweb.owlapi.model.OWLOntology;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

final class StableAnonymousIndividuals {

    private static final int MAX_DEPTH = 64;
    private static final String STABLE_PREFIX = "_:n";

    private final OWLDataFactory factory;
    private final Map<String, List<OWLAxiom>> byNode = new HashMap<>();
    private final Map<String, String> signatures = new HashMap<>();
    private final Map<String, String> names = new HashMap<>();
    private final Set<String> usedNames = new HashSet<>();

    private StableAnonymousIndividuals(OWLDataFactory factory) {
        this.factory = factory;
    }

    static OWLOntology stabilise(OWLOntology ontology) {
        var axioms = new ArrayList<OWLAxiom>();
        ontology.axioms().filter(StableAnonymousIndividuals::involvesUnstableNode).forEach(axioms::add);
        if (axioms.isEmpty()) return ontology;
        var manager = ontology.getOWLOntologyManager();
        var renamer = new StableAnonymousIndividuals(manager.getOWLDataFactory());
        renamer.name(axioms);
        var replacements = new ArrayList<OWLAxiom>(axioms.size());
        for (var axiom : axioms) replacements.add(renamer.rewrite(axiom));
        manager.removeAxioms(ontology, new HashSet<>(axioms));
        manager.addAxioms(ontology, new HashSet<>(replacements));
        return ontology;
    }

    private static boolean unstable(OWLIndividual individual) {
        return individual instanceof OWLAnonymousIndividual node && !node.getID().getID().startsWith(STABLE_PREFIX);
    }

    private static boolean involvesUnstableNode(OWLAxiom axiom) {
        if (axiom instanceof OWLClassAssertionAxiom a) return unstable(a.getIndividual());
        if (axiom instanceof OWLDataPropertyAssertionAxiom a) return unstable(a.getSubject());
        if (axiom instanceof OWLObjectPropertyAssertionAxiom a) return unstable(a.getSubject()) || unstable(a.getObject());
        return false;
    }

    private void name(List<OWLAxiom> axioms) {
        for (var axiom : axioms) {
            String id = ownNode(axiom);
            if (id != null) byNode.computeIfAbsent(id, key -> new ArrayList<>()).add(axiom);
        }
        var queue = new ArrayDeque<String[]>();
        for (var axiom : axioms) {
            if (axiom instanceof OWLObjectPropertyAssertionAxiom a && a.getSubject() instanceof org.semanticweb.owlapi.model.OWLNamedIndividual owner && unstable(a.getObject())) {
                String child = a.getObject().asOWLAnonymousIndividual().getID().getID();
                queue.add(new String[]{child, owner.getIRI() + "|" + a.getProperty().toString() + "|" + signature(child, 0)});
            }
        }
        drain(queue);
        for (var id : looseOrder()) {
            if (!names.containsKey(id)) {
                queue.add(new String[]{id, "loose|" + signature(id, 0)});
                drain(queue);
            }
        }
    }

    private List<String> looseOrder() {
        var children = new HashSet<String>();
        for (var list : byNode.values()) {
            for (var axiom : list) {
                if (axiom instanceof OWLObjectPropertyAssertionAxiom a && unstable(a.getObject())) {
                    children.add(a.getObject().asOWLAnonymousIndividual().getID().getID());
                }
            }
        }
        var roots = new ArrayList<String>();
        var inCycles = new ArrayList<String>();
        for (var id : byNode.keySet()) {
            (children.contains(id) ? inCycles : roots).add(id);
        }
        Comparator<String> byContent = Comparator.comparing(id -> signature(id, 0));
        roots.sort(byContent);
        inCycles.sort(byContent);
        roots.addAll(inCycles);
        return roots;
    }

    private void drain(ArrayDeque<String[]> queue) {
        while (!queue.isEmpty()) {
            String[] next = queue.poll();
            if (names.containsKey(next[0])) continue;
            String name = hash(next[1]);
            for (int copy = 1; !usedNames.add(name); copy++) name = hash(next[1] + "|copy" + copy);
            names.put(next[0], name);
            for (var axiom : byNode.getOrDefault(next[0], List.of())) {
                if (axiom instanceof OWLObjectPropertyAssertionAxiom a && unstable(a.getObject())) {
                    String id = a.getObject().asOWLAnonymousIndividual().getID().getID();
                    queue.add(new String[]{id, name + "|" + a.getProperty().toString() + "|" + signature(id, 0)});
                }
            }
        }
    }

    private static String ownNode(OWLAxiom axiom) {
        if (axiom instanceof OWLClassAssertionAxiom a && unstable(a.getIndividual())) return a.getIndividual().asOWLAnonymousIndividual().getID().getID();
        if (axiom instanceof OWLDataPropertyAssertionAxiom a && unstable(a.getSubject())) return a.getSubject().asOWLAnonymousIndividual().getID().getID();
        if (axiom instanceof OWLObjectPropertyAssertionAxiom a && unstable(a.getSubject())) return a.getSubject().asOWLAnonymousIndividual().getID().getID();
        return null;
    }

    private String signature(String id, int depth) {
        if (depth > MAX_DEPTH) return "{deep}";
        String known = signatures.get(id);
        if (known != null) return known;
        var parts = new ArrayList<String>();
        for (var axiom : byNode.getOrDefault(id, List.of())) {
            if (axiom instanceof OWLClassAssertionAxiom a) {
                parts.add("type=" + a.getClassExpression());
            } else if (axiom instanceof OWLDataPropertyAssertionAxiom a) {
                parts.add(a.getProperty() + "=" + a.getObject());
            } else if (axiom instanceof OWLObjectPropertyAssertionAxiom a) {
                String shown = unstable(a.getObject())
                        ? "{" + signature(a.getObject().asOWLAnonymousIndividual().getID().getID(), depth + 1) + "}"
                        : a.getObject().toString();
                parts.add(a.getProperty() + "=" + shown);
            }
        }
        Collections.sort(parts);
        String result = String.join(";", parts);
        if (depth == 0) signatures.put(id, result);
        return result;
    }

    private OWLAxiom rewrite(OWLAxiom axiom) {
        if (axiom instanceof OWLClassAssertionAxiom a) {
            return factory.getOWLClassAssertionAxiom(a.getClassExpression(), renamed(a.getIndividual()), a.getAnnotations());
        }
        if (axiom instanceof OWLDataPropertyAssertionAxiom a) {
            return factory.getOWLDataPropertyAssertionAxiom(a.getProperty(), renamed(a.getSubject()), a.getObject(), a.getAnnotations());
        }
        var a = (OWLObjectPropertyAssertionAxiom) axiom;
        return factory.getOWLObjectPropertyAssertionAxiom(a.getProperty(), renamed(a.getSubject()), renamed(a.getObject()), a.getAnnotations());
    }

    private OWLIndividual renamed(OWLIndividual individual) {
        if (!unstable(individual)) return individual;
        String name = names.get(individual.asOWLAnonymousIndividual().getID().getID());
        return factory.getOWLAnonymousIndividual(STABLE_PREFIX + name);
    }

    private static String hash(String text) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8));
            var hex = new StringBuilder();
            for (int i = 0; i < 12; i++) hex.append(String.format("%02x", digest[i]));
            return hex.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
