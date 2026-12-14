package self.research.ontology.owlEditor.service;

import org.semanticweb.owlapi.model.AxiomType;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLAnnotationAssertionAxiom;
import org.semanticweb.owlapi.model.OWLAnnotationSubject;
import org.semanticweb.owlapi.model.OWLAnnotationValue;
import org.semanticweb.owlapi.model.OWLAnonymousIndividual;
import org.semanticweb.owlapi.model.OWLDataFactory;
import org.semanticweb.owlapi.model.OWLOntology;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;

final class StableAnonymousNodes {

    private static final int MAX_DEPTH = 64;

    private final OWLDataFactory factory;
    private final Map<String, List<OWLAnnotationAssertionAxiom>> byNode = new HashMap<>();
    private final Map<String, String> signatures = new HashMap<>();
    private final Map<String, String> names = new HashMap<>();

    private StableAnonymousNodes(OWLDataFactory factory) {
        this.factory = factory;
    }

    static OWLOntology stabilise(OWLOntology ontology) {
        var assertions = new ArrayList<OWLAnnotationAssertionAxiom>();
        for (OWLAnnotationAssertionAxiom axiom : ontology.getAxioms(AxiomType.ANNOTATION_ASSERTION)) {
            if (axiom.getSubject() instanceof OWLAnonymousIndividual || axiom.getValue() instanceof OWLAnonymousIndividual) {
                assertions.add(axiom);
            }
        }
        if (assertions.isEmpty()) return ontology;
        var manager = ontology.getOWLOntologyManager();
        var renamer = new StableAnonymousNodes(manager.getOWLDataFactory());
        renamer.name(assertions);
        var replacements = new ArrayList<OWLAnnotationAssertionAxiom>(assertions.size());
        for (var axiom : assertions) replacements.add(renamer.rewrite(axiom));
        manager.removeAxioms(ontology, new HashSet<>(assertions));
        manager.addAxioms(ontology, new HashSet<>(replacements));
        return ontology;
    }

    private void name(List<OWLAnnotationAssertionAxiom> assertions) {
        for (var axiom : assertions) {
            if (axiom.getSubject() instanceof OWLAnonymousIndividual node) {
                byNode.computeIfAbsent(node.getID().getID(), key -> new ArrayList<>()).add(axiom);
            }
        }
        var queue = new ArrayDeque<String[]>();
        for (var axiom : assertions) {
            if (axiom.getSubject() instanceof IRI owner && axiom.getValue() instanceof OWLAnonymousIndividual child) {
                queue.add(new String[]{child.getID().getID(), hash(owner + "|" + axiom.getProperty().getIRI() + "|" + signature(child.getID().getID(), 0))});
            }
        }
        while (!queue.isEmpty()) {
            String[] next = queue.poll();
            if (names.putIfAbsent(next[0], next[1]) != null) continue;
            for (var axiom : byNode.getOrDefault(next[0], List.of())) {
                if (axiom.getValue() instanceof OWLAnonymousIndividual child) {
                    String id = child.getID().getID();
                    queue.add(new String[]{id, hash(next[1] + "|" + axiom.getProperty().getIRI() + "|" + signature(id, 0))});
                }
            }
        }
        for (var axiom : assertions) {
            if (axiom.getSubject() instanceof OWLAnonymousIndividual node) {
                names.computeIfAbsent(node.getID().getID(), id -> hash("loose|" + signature(id, 0)));
            }
            if (axiom.getValue() instanceof OWLAnonymousIndividual node) {
                names.computeIfAbsent(node.getID().getID(), id -> hash("loose|" + signature(id, 0)));
            }
        }
    }

    private String signature(String id, int depth) {
        if (depth > MAX_DEPTH) return "{deep}";
        String known = signatures.get(id);
        if (known != null) return known;
        var parts = new ArrayList<String>();
        for (var axiom : byNode.getOrDefault(id, List.of())) {
            OWLAnnotationValue value = axiom.getValue();
            String shown = value instanceof OWLAnonymousIndividual child
                    ? "{" + signature(child.getID().getID(), depth + 1) + "}" : value.toString();
            parts.add(axiom.getProperty().getIRI() + "=" + shown);
        }
        Collections.sort(parts);
        String result = String.join(";", parts);
        if (depth == 0) signatures.put(id, result);
        return result;
    }

    private OWLAnnotationAssertionAxiom rewrite(OWLAnnotationAssertionAxiom axiom) {
        OWLAnnotationSubject subject = axiom.getSubject() instanceof OWLAnonymousIndividual node ? renamed(node) : axiom.getSubject();
        OWLAnnotationValue value = axiom.getValue() instanceof OWLAnonymousIndividual node ? renamed(node) : axiom.getValue();
        return factory.getOWLAnnotationAssertionAxiom(axiom.getProperty(), subject, value, axiom.getAnnotations());
    }

    private OWLAnonymousIndividual renamed(OWLAnonymousIndividual node) {
        return factory.getOWLAnonymousIndividual("_:n" + names.get(node.getID().getID()));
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
