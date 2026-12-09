package self.research.ontology.owlEditor.util;

import org.eclipse.rdf4j.model.Literal;
import org.eclipse.rdf4j.model.Value;
import org.semanticweb.owlapi.model.OWLAnnotationAssertionAxiom;

import java.util.*;

public final class AnnotationValueCollector {

    private AnnotationValueCollector() {}

    public static Map<String, List<String>> newMap() {
        return new LinkedHashMap<>();
    }

    public static void add(Map<String, List<String>> annotations, String propertyIri, String value) {
        if (propertyIri == null || value == null || value.isBlank()) {
            return;
        }
        annotations.computeIfAbsent(propertyIri, ignored -> new ArrayList<>()).add(value);
    }

    public static List<Map<String, String>> literalsOf(java.util.stream.Stream<? extends OWLAnnotationAssertionAxiom> axioms) {
        List<Map<String, String>> literals = new ArrayList<>();
        axioms.forEach(axiom -> axiom.getValue().asLiteral().ifPresent(literal -> {
            if (literal.getLiteral().isBlank()) {
                return;
            }
            String language = literal.getLang();
            Map<String, String> entry = new LinkedHashMap<>();
            entry.put("property", axiom.getProperty().getIRI().toString());
            entry.put("value", literal.getLiteral());
            entry.put("language", language);
            entry.put("datatype", language.isEmpty() ? literal.getDatatype().getIRI().toString() : null);
            literals.add(entry);
        }));
        return literals;
    }

    public static void addLiteral(List<Map<String, String>> literals, String propertyIri, Value valueNode) {
        if (propertyIri == null || !(valueNode instanceof Literal literal) || literal.stringValue().isBlank()) {
            return;
        }
        String language = literal.getLanguage().orElse("");
        Map<String, String> entry = new LinkedHashMap<>();
        entry.put("property", propertyIri);
        entry.put("value", literal.stringValue());
        entry.put("language", language);
        entry.put("datatype", language.isEmpty() && literal.getDatatype() != null ? literal.getDatatype().stringValue() : null);
        literals.add(entry);
    }
}
