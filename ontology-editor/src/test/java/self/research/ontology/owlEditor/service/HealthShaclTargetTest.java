package self.research.ontology.owlEditor.service;

import org.apache.jena.rdf.model.ModelFactory;
import org.apache.jena.riot.Lang;
import org.apache.jena.riot.RDFParser;
import org.junit.jupiter.api.Test;
import self.research.ontology.owlEditor.service.HealthReportService.Issue;

import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

class HealthShaclTargetTest {

    private static final String SHAPES = "@prefix sh: <http://www.w3.org/ns/shacl#> .\n@prefix ex: <urn:fixture:> .\n"
            + "ex:S a sh:NodeShape ; sh:targetClass ex:Person ; sh:property [ sh:path ex:name ; sh:minCount 1 ] .";

    private static Issue only(String data) {
        var model = ModelFactory.createDefaultModel();
        try {
            RDFParser.fromString("@prefix ex: <urn:fixture:> .\n@prefix owl: <http://www.w3.org/2002/07/owl#> .\n@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .\n" + data, Lang.TURTLE).parse(model);
            var result = HealthShaclTrial.validate(SHAPES, model.getGraph(), System.nanoTime() + TimeUnit.SECONDS.toNanos(10), 100);
            assertEquals(1, result.findings().size());
            return result.findings().get(0);
        } finally {
            model.close();
        }
    }

    @Test
    void aTypedItemIsAnEntityTarget() {
        var target = only("ex:Alice a ex:Person , owl:NamedIndividual .").navigationTarget();
        assertEquals("ENTITY", target.type());
        assertEquals("urn:fixture:Alice", target.entityIri());
        assertEquals("INDIVIDUAL", target.entityType());
    }

    @Test
    void anItemWithoutATypeStillCarriesItsNameAndLabelSoTheBrowserCanShowWhichOneItIs() {
        var target = only("ex:Alice a ex:Person ; rdfs:label \"Alice A\" .").navigationTarget();
        assertEquals("NONE", target.type());
        assertEquals("urn:fixture:Alice", target.entityIri());
        assertEquals("Alice A", target.entityLabel());
        assertNull(target.entityType());
    }

    @Test
    void anUntypedItemWithoutALabelHasNoLabel() {
        var target = only("ex:Alice a ex:Person .").navigationTarget();
        assertEquals("NONE", target.type());
        assertEquals("urn:fixture:Alice", target.entityIri());
        assertNull(target.entityLabel());
    }

    @Test
    void anUnnamedItemHasNothingToShow() {
        var target = only("[] a ex:Person .").navigationTarget();
        assertEquals("NONE", target.type());
        assertNull(target.entityIri());
        assertNull(target.entityLabel());
    }

    @Test
    void aRuleWrittenInsideAnotherHasNoIriOfItsOwn() {
        var details = only("ex:Alice a ex:Person .").shacl();
        assertNull(details.shapeIri());
    }
}
