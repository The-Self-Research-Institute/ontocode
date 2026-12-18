package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.impl.SimpleValueFactory;
import org.eclipse.rdf4j.model.vocabulary.OWL;
import org.eclipse.rdf4j.model.vocabulary.RDF;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.junit.jupiter.api.Test;

import java.io.StringReader;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;

class HealthCitationLabelTest {
    private final SimpleValueFactory vf = SimpleValueFactory.getInstance();
    private final org.eclipse.rdf4j.model.IRI saved = vf.createIRI("urn:saved");

    private HealthScanOptions options() {
        return new HealthScanOptions(Set.of("MISSING_LABEL"), System.nanoTime() + 30_000_000_000L,
                10, 1000, HealthScanOptions.QUIET, () -> false);
    }

    @Test
    void aCitationRecordAndItsAutoDeclaredClassAreNotAskedForALabelOnEitherPath() {
        var store = new SailRepository(new MemoryStore());
        try (var conn = store.getConnection()) {
            var citation = vf.createIRI("urn:citation:AB12");
            var pizza = vf.createIRI("http://example.org/Margherita1");
            conn.add(citation, RDF.TYPE, OWL.NAMEDINDIVIDUAL, saved);
            conn.add(pizza, RDF.TYPE, OWL.NAMEDINDIVIDUAL, saved);
            conn.add(vf.createIRI("http://purl.org/ontology/bibo/Document"), RDF.TYPE, OWL.CLASS, saved);
            conn.add(vf.createIRI("http://www.w3.org/ns/prov#Entity"), RDF.TYPE, OWL.CLASS, saved);
            OntologyValidationService.Select select = (query, seconds, rows, bytes) ->
                    GraphStatementOps.selectCapped(conn, query, List.of(saved.stringValue()), seconds, rows, bytes);
            var graph = HealthGraphScan.run(select, null, options());
            var stream = HealthStreamScan.inspect(handler -> conn.export(handler, saved), options(), 1000);
            assertEquals(stream.findings(), graph.findings());
            assertEquals(1, graph.findings().size());
            assertEquals(pizza.stringValue(), graph.findings().get(0).entityIri());
        } finally {
            store.shutDown();
        }
    }

    private static final String RECORD = """
            @prefix owl: <http://www.w3.org/2002/07/owl#> .
            @prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
            @prefix dcterms: <http://purl.org/dc/terms/> .
            @prefix bibo: <http://purl.org/ontology/bibo/> .
            @prefix foaf: <http://xmlns.com/foaf/0.1/> .
            bibo:Document a owl:Class .
            dcterms:title a owl:AnnotationProperty . dcterms:creator a owl:AnnotationProperty .
            dcterms:issued a owl:AnnotationProperty . dcterms:subject a owl:AnnotationProperty .
            bibo:doi a owl:AnnotationProperty . foaf:homepage a owl:AnnotationProperty .
            <urn:citation:AB12> a owl:NamedIndividual , bibo:Document ;
                dcterms:title "A paper" ; dcterms:creator "Ada" , "Alan" ; dcterms:issued "2021"^^xsd:gYear ;
                dcterms:subject "logic" ; bibo:doi "10.1/x" ; foaf:homepage <https://example.org/p> .
            """;

    @Test
    void aWholeCitationRecordProducesNoHealthFindingOfAnyKindOnEitherPath() throws Exception {
        var store = new SailRepository(new MemoryStore());
        try (var conn = store.getConnection()) {
            conn.add(new StringReader(RECORD), "", org.eclipse.rdf4j.rio.RDFFormat.TURTLE, saved);
            var all = new HealthScanOptions(Set.of("MISSING_LABEL", "ISOLATED_CLASS", "UNUSED_PROPERTY", HealthStructure.CODE),
                    System.nanoTime() + 30_000_000_000L, 50, 1000, HealthScanOptions.QUIET, () -> false);
            OntologyValidationService.Select select = (query, seconds, rows, bytes) ->
                    GraphStatementOps.selectCapped(conn, query, List.of(saved.stringValue()), seconds, rows, bytes);
            var graph = HealthGraphScan.run(select, null, all);
            var stream = HealthStreamScan.inspect(handler -> conn.export(handler, saved), all, 1000);
            assertEquals(stream.findings(), graph.findings());
            assertEquals(List.of(), graph.findings());
        } finally {
            store.shutDown();
        }
    }
}
