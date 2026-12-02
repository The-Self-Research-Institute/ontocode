package self.research.ontology.owlEditor.util;

import org.eclipse.rdf4j.model.Literal;
import org.eclipse.rdf4j.model.Value;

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

    public static void addFromBinding(Map<String, List<String>> annotations,
                                      String propertyIri,
                                      Value valueNode) {
        if (propertyIri == null || valueNode == null) {
            return;
        }
        String value = valueNode.isLiteral() ? valueNode.stringValue() : valueNode.toString();
        add(annotations, propertyIri, value);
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

    public static Map<String, String> toSingleValueMap(Map<String, List<String>> multi) {
        Map<String, String> single = new LinkedHashMap<>();
        if (multi == null) {
            return single;
        }
        multi.forEach((key, values) -> {
            if (values != null && !values.isEmpty()) {
                single.put(key, values.get(0));
            }
        });
        return single;
    }
}
