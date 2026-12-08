package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.Value;
import org.eclipse.rdf4j.model.ValueFactory;
import org.eclipse.rdf4j.model.impl.SimpleValueFactory;
import org.eclipse.rdf4j.model.vocabulary.XSD;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

class AssertionLiteralFieldsTest {

    private final ValueFactory values = SimpleValueFactory.getInstance();

    private Map<String, Object> fieldsOf(Value value) {
        Map<String, Object> assertion = new LinkedHashMap<>();
        AssertionLiteralFields.put(assertion, value);
        return assertion;
    }

    @Test
    void aTypedLiteralReportsItsType() {
        Map<String, Object> assertion = fieldsOf(values.createLiteral("5", XSD.INTEGER));

        assertEquals("5", assertion.get("targetLiteral"));
        assertEquals(XSD.INTEGER.stringValue(), assertion.get("datatype"));
        assertFalse(assertion.containsKey("lang"));
    }

    @Test
    void aLanguageLiteralReportsOnlyItsLanguage() {
        Map<String, Object> assertion = fieldsOf(values.createLiteral("Pizza", "en"));

        assertEquals("en", assertion.get("lang"));
        assertFalse(assertion.containsKey("datatype"));
    }

    @Test
    void aPlainLiteralReportsNeitherLikeTheOtherProducers() {
        Map<String, Object> assertion = fieldsOf(values.createLiteral("Pizza"));

        assertEquals("Pizza", assertion.get("targetLiteral"));
        assertFalse(assertion.containsKey("datatype"));
        assertFalse(assertion.containsKey("lang"));
    }
}
