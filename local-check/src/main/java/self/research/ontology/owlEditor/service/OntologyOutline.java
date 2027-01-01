package self.research.ontology.owlEditor.service;

import org.semanticweb.owlapi.model.*;
import self.research.ontology.common.JustificationRendering;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Stream;

final class OntologyOutline {

    private static final int ALL_PAIRS_BELOW = 50;

    private final OWLOntology ontology;
    private final ReasonSentences wording;

    OntologyOutline(OWLOntology ontology, ReasonSentences wording) {
        this.ontology = ontology;
        this.wording = wording;
    }

    Map<String, Object> describe() {
        Map<String, Object> outline = new LinkedHashMap<>();
        outline.put("more", classNotes());
        outline.put("entities", entities());
        outline.put("edges", edges());
        outline.put("rules", ontology.axioms(AxiomType.SWRL_RULE).count());
        outline.put("deprecated", deprecated());
        return outline;
    }

    private Map<String, Object> classNotes() {
        Map<String, Object> notes = new LinkedHashMap<>();
        ontology.classesInSignature().filter(c -> !c.isBuiltIn()).forEach(c -> {
            List<String> conditions = ontology.subClassAxiomsForSubClass(c)
                    .filter(axiom -> axiom.getSuperClass().isAnonymous())
                    .map(axiom -> wording.name(axiom.getSuperClass())).toList();
            String definition = definition(c);
            if (conditions.isEmpty() && definition == null) return;
            Map<String, Object> note = new LinkedHashMap<>();
            note.put("must", conditions);
            note.put("note", definition);
            notes.put(c.getIRI().toString(), note);
        });
        return notes;
    }

    private String definition(OWLClass c) {
        return ontology.annotationAssertionAxioms(c.getIRI())
                .filter(axiom -> axiom.getProperty().isComment()
                        || axiom.getProperty().getIRI().toString().endsWith("definition"))
                .map(axiom -> axiom.getValue().asLiteral())
                .flatMap(Optional::stream).map(OWLLiteral::getLiteral).findFirst().orElse(null);
    }

    private List<Map<String, Object>> entities() {
        List<Map<String, Object>> entities = new ArrayList<>();
        ontology.signature().filter(e -> !e.isBuiltIn() && !e.isOWLDatatype()).forEach(e -> {
            Map<String, Object> entity = new LinkedHashMap<>();
            entity.put("iri", e.getIRI().toString());
            entity.put("kind", JustificationRendering.entityKind(e));
            entity.put("label", wording.label(e));
            entities.add(entity);
        });
        return entities;
    }

    private List<Map<String, Object>> edges() {
        List<Map<String, Object>> edges = new ArrayList<>();
        ontology.axioms(AxiomType.SUBCLASS_OF).filter(a -> a.getSubClass().isNamed()).forEach(a -> addKind(edges, a));
        ontology.axioms(AxiomType.CLASS_ASSERTION)
                .filter(a -> a.getIndividual().isNamed() && a.getClassExpression().isNamed() && !a.getClassExpression().isOWLThing())
                .forEach(a -> edges.add(edge(a.getIndividual().asOWLNamedIndividual(), a.getClassExpression().asOWLClass(), "instanceOf", null)));
        ontology.axioms(AxiomType.OBJECT_PROPERTY_ASSERTION)
                .filter(a -> a.getSubject().isNamed() && a.getObject().isNamed())
                .forEach(a -> edges.add(edge(a.getSubject().asOWLNamedIndividual(), a.getObject().asOWLNamedIndividual(),
                        "propertyRelation", wording.name(a.getProperty()))));
        ontology.axioms(AxiomType.DISJOINT_CLASSES).forEach(a -> addPairs(edges, a.classExpressions().filter(OWLClassExpression::isNamed).map(OWLClassExpression::asOWLClass), "disjointWith"));
        ontology.axioms(AxiomType.EQUIVALENT_CLASSES).forEach(a -> addPairs(edges, a.namedClasses(), "equivalentClass"));
        return edges;
    }

    private void addKind(List<Map<String, Object>> edges, OWLSubClassOfAxiom axiom) {
        OWLClass from = axiom.getSubClass().asOWLClass();
        OWLClassExpression parent = axiom.getSuperClass();
        if (parent.isNamed()) {
            if (!parent.isOWLThing()) edges.add(edge(from, parent.asOWLClass(), "subClassOf", null));
            return;
        }
        if (parent instanceof OWLRestriction restriction
                && restriction.getProperty() instanceof OWLObjectPropertyExpression property
                && parent instanceof HasFiller<?> filled
                && filled.getFiller() instanceof OWLEntity to && !to.isBuiltIn()) {
            edges.add(edge(from, to, "propertyRelation", wording.name(property)));
        }
    }

    private static void addPairs(List<Map<String, Object>> edges, Stream<OWLClass> named, String type) {
        List<OWLClass> classes = named.filter(c -> !c.isBuiltIn()).sorted().toList();
        for (int i = 0; i < classes.size(); i++) {
            for (int j = 0; j < (i < ALL_PAIRS_BELOW ? i : 1); j++) {
                edges.add(edge(classes.get(j), classes.get(i), type, null));
            }
        }
    }

    private static Map<String, Object> edge(OWLEntity from, OWLEntity to, String type, String name) {
        Map<String, Object> edge = new LinkedHashMap<>();
        edge.put("from", from.getIRI().toString());
        edge.put("to", to.getIRI().toString());
        edge.put("type", type);
        if (name != null) edge.put("name", name);
        return edge;
    }

    private List<String> deprecated() {
        return ontology.axioms(AxiomType.ANNOTATION_ASSERTION)
                .filter(axiom -> axiom.getProperty().isDeprecated() && axiom.getSubject().isIRI())
                .filter(axiom -> axiom.getValue().asLiteral().map(value -> value.getLiteral().equals("true")).orElse(false))
                .map(axiom -> axiom.getSubject().toString()).toList();
    }
}
