package self.research.ontology.owlEditor.service;

import org.semanticweb.owlapi.model.*;

import java.nio.file.Path;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Deque;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.UnaryOperator;
import java.util.stream.Collectors;

final class OntologyComparison {

    private static final int MOST_ITEMS = 300;

    private final OWLOntology from;
    private final OWLOntology to;
    private final ReasonSentences wording;
    private final Set<OWLEntity> gone;
    private final UnaryOperator<String> address;

    private OntologyComparison(OWLOntology from, OWLOntology to, UnaryOperator<String> address) {
        this.from = from;
        this.to = to;
        this.wording = new ReasonSentences(from);
        this.address = address;
        this.gone = new HashSet<>(entities(from));
        gone.removeAll(entities(to));
    }

    static Map<String, Object> between(Path other, Path here, Path originalOfHere) {
        Map<String, Object> report = new LinkedHashMap<>();
        try (ReadableOntology there = ReadableOntology.of(other); ReadableOntology now = ReadableOntology.of(here)) {
            OWLOntology before = there.load(NearbyOntologies.around(other));
            OWLOntology after = now.load(NearbyOntologies.around(originalOfHere));
            MovedNames moved = MovedNames.between(before, after);
            moved.applyTo(before);
            report.put("moved", moved.describe());
            report.put("onlyThere", new OntologyComparison(before, after, moved::oldAddress).missing());
            report.put("onlyHere", new OntologyComparison(after, before, UnaryOperator.identity()).missing());
            report.put("unnamed", unnamed(before) + unnamed(after));
        } catch (Exception e) {
            report.put("error", SyntaxMistake.firstLine(String.valueOf(e.getMessage())));
        }
        return report;
    }

    private Map<String, Object> missing() {
        Map<String, Object> side = new LinkedHashMap<>();
        put(side, "entities", gone.stream().map(e -> item(wording.name(e), List.of(e.getIRI().toString()))).toList());
        put(side, "statements", statements());
        put(side, "names", names());
        side.put("otherLanguage", from.axioms(AxiomType.ANNOTATION_ASSERTION).filter(axiom -> axiom.getProperty().isLabel())
                .filter(axiom -> !to.containsAxiomIgnoreAnnotations(axiom) && saysTheSameWithAnotherLanguage(axiom)).count());
        return side;
    }

    private List<Map<String, Object>> statements() {
        List<Map<String, Object>> items = new ArrayList<>();
        from.logicalAxioms().filter(axiom -> !to.containsAxiomIgnoreAnnotations(axiom))
                .filter(axiom -> axiom.anonymousIndividuals().findAny().isEmpty())
                .filter(axiom -> axiom.signature().noneMatch(gone::contains))
                .filter(axiom -> !stillFollows(axiom))
                .forEach(axiom -> items.add(item(wording.sentence(axiom, ""), iris(axiom))));
        return items;
    }

    private boolean stillFollows(OWLAxiom axiom) {
        if (!(axiom instanceof OWLSubClassOfAxiom kind) || kind.getSubClass().isAnonymous() || kind.getSuperClass().isAnonymous()) return false;
        if (kind.getSuperClass().isOWLThing()) return true;
        Set<OWLClass> seen = new HashSet<>();
        Deque<OWLClass> next = new ArrayDeque<>(List.of(kind.getSubClass().asOWLClass()));
        while (!next.isEmpty()) {
            OWLClass current = next.pop();
            if (current.equals(kind.getSuperClass())) return true;
            if (seen.add(current)) {
                to.subClassAxiomsForSubClass(current).map(OWLSubClassOfAxiom::getSuperClass)
                        .filter(OWLClassExpression::isNamed).forEach(parent -> next.push(parent.asOWLClass()));
            }
        }
        return false;
    }

    private List<Map<String, Object>> names() {
        List<Map<String, Object>> items = new ArrayList<>();
        from.axioms(AxiomType.ANNOTATION_ASSERTION).filter(axiom -> axiom.getProperty().isLabel() && axiom.getSubject().isIRI())
                .filter(axiom -> !to.containsAxiomIgnoreAnnotations(axiom))
                .filter(axiom -> !saysTheSameWithAnotherLanguage(axiom))
                .filter(axiom -> gone.stream().noneMatch(entity -> entity.getIRI().equals(axiom.getSubject())))
                .forEach(axiom -> axiom.getValue().asLiteral().ifPresent(label -> {
                    Map<String, Object> item = item(label.getLiteral(), List.of(axiom.getSubject().toString()));
                    item.put("language", label.getLang());
                    items.add(item);
                }));
        return items;
    }

    private boolean saysTheSameWithAnotherLanguage(OWLAnnotationAssertionAxiom label) {
        return to.annotationAssertionAxioms(label.getSubject()).filter(other -> other.getProperty().equals(label.getProperty()))
                .anyMatch(other -> other.getValue().asLiteral().map(OWLLiteral::getLiteral).equals(label.getValue().asLiteral().map(OWLLiteral::getLiteral)));
    }

    private static void put(Map<String, Object> side, String kind, List<Map<String, Object>> items) {
        side.put(kind, items.stream().sorted(Comparator.comparing(item -> item.get("text").toString())).limit(MOST_ITEMS).toList());
        side.put(kind + "Total", items.size());
    }

    private Map<String, Object> item(String text, List<String> iris) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("text", text);
        item.put("iris", iris.stream().map(address).toList());
        return item;
    }

    private static List<String> iris(OWLAxiom axiom) {
        List<String> iris = new ArrayList<>();
        if (axiom instanceof OWLSubClassOfAxiom kind && kind.getSubClass().isNamed()) {
            iris.add(kind.getSubClass().asOWLClass().getIRI().toString());
        }
        axiom.signature().filter(entity -> !entity.isBuiltIn()).map(entity -> entity.getIRI().toString())
                .filter(iri -> !iris.contains(iri)).forEach(iris::add);
        return iris;
    }

    static String fragment(IRI iri) {
        String text = iri.toString();
        return text.substring(Math.max(text.lastIndexOf('#'), text.lastIndexOf('/')) + 1);
    }

    static Set<OWLEntity> entities(OWLOntology ontology) {
        return ontology.signature().filter(entity -> !entity.isBuiltIn() && !entity.isOWLDatatype()).collect(Collectors.toSet());
    }

    private static long unnamed(OWLOntology ontology) {
        return ontology.logicalAxioms().filter(axiom -> axiom.anonymousIndividuals().findAny().isPresent()).count();
    }
}
