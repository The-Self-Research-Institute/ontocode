package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.Literal;
import org.eclipse.rdf4j.model.Value;
import org.eclipse.rdf4j.model.vocabulary.RDF;
import org.eclipse.rdf4j.model.vocabulary.XSD;

import java.util.Map;

final class AssertionLiteralFields {

    private AssertionLiteralFields() {
    }

    static void put(Map<String, Object> assertion, Value value) {
        assertion.put("targetLiteral", value.stringValue());
        if (!(value instanceof Literal literal)) {
            return;
        }
        if (literal.getLanguage().isPresent()) {
            assertion.put("lang", literal.getLanguage().get());
        } else if (literal.getDatatype() != null && !XSD.STRING.equals(literal.getDatatype())
                && !RDF.LANGSTRING.equals(literal.getDatatype())) {
            assertion.put("datatype", literal.getDatatype().stringValue());
        }
    }
}
