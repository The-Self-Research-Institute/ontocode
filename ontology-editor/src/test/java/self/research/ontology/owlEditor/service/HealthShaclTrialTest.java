package self.research.ontology.owlEditor.service;

import org.apache.jena.rdf.model.ModelFactory;
import org.apache.jena.riot.Lang;
import org.apache.jena.riot.RDFParser;
import org.junit.jupiter.api.Test;

import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;

class HealthShaclTrialTest {
    private static final String SHAPES = """
            @prefix sh: <http://www.w3.org/ns/shacl#> .
            @prefix ex: <urn:fixture:> .
            ex:Shape a sh:NodeShape ; sh:targetClass ex:Person ;
                sh:property ex:RequiredName .
            ex:RequiredName a sh:PropertyShape ; sh:path ex:name ; sh:minCount 1 .
            """;

    @Test
    void coreConstraintFindsMissingNameAndAcceptsItsCorrection() {
        var data = ModelFactory.createDefaultModel();
        try {
            RDFParser.fromString("""
                    @prefix ex: <urn:fixture:> .
                    ex:Alice a ex:Person .
                    ex:Bob a ex:Person ; ex:name "Bob" .
                    """, Lang.TURTLE).parse(data);
            var missing = HealthShaclTrial.validate(SHAPES, data.getGraph(), deadline(), 1_000);
            assertEquals("COMPLETE", missing.check().status());
            assertEquals(1, missing.findings().size());
            var issue = missing.findings().getFirst();
            assertEquals("SHACL_RESULT", issue.code());
            assertEquals(HealthReportService.Severity.ERROR, issue.severity());
            assertEquals("urn:fixture:RequiredName", issue.shacl().shapeIri());
            assertEquals("MinCountConstraintComponent", issue.shacl().constraint());
            assertEquals("NONE", issue.navigationTarget().type());
            assertEquals(issue.id(), HealthShaclTrial.validate(SHAPES, data.getGraph(), deadline(), 1_000)
                    .findings().getFirst().id());

            RDFParser.fromString("<urn:fixture:Alice> <urn:fixture:name> \"Alice\" .", Lang.TURTLE).parse(data);
            assertTrue(HealthShaclTrial.validate(SHAPES, data.getGraph(), deadline(), 1_000).findings().isEmpty());
        } finally {
            data.close();
        }
    }

    @Test
    void invalidShapesAndExecutableExtensionsAreReported() {
        var data = ModelFactory.createDefaultModel();
        try {
            assertEquals("SHAPES_INVALID", HealthShaclTrial.validate("not RDF", data.getGraph(), deadline(), 1_000).check().reason());
            String extension = """
                    @prefix sh: <http://www.w3.org/ns/shacl#> .
                    <urn:fixture:Shape> sh:sparql [ sh:select "SELECT * WHERE { ?s ?p ?o }" ] .
                    """;
            assertEquals("SHAPES_UNSUPPORTED", HealthShaclTrial.validate(extension, data.getGraph(), deadline(), 1_000)
                    .check().reason());
        } finally {
            data.close();
        }
    }

    private static long deadline() {
        return System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
    }
}
