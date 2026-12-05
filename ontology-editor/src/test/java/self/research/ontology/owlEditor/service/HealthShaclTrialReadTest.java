package self.research.ontology.owlEditor.service;

import org.apache.jena.rdf.model.ModelFactory;
import org.apache.jena.riot.Lang;
import org.apache.jena.riot.RDFParser;
import org.eclipse.rdf4j.model.Model;
import org.eclipse.rdf4j.model.Resource;
import org.eclipse.rdf4j.model.Value;
import org.eclipse.rdf4j.model.ValueFactory;
import org.eclipse.rdf4j.model.impl.LinkedHashModel;
import org.eclipse.rdf4j.model.impl.SimpleValueFactory;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.rio.Rio;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class HealthShaclTrialReadTest {

    private static final ValueFactory VF = SimpleValueFactory.getInstance();
    private static final String RDF_TYPE = "http://www.w3.org/1999/02/22-rdf-syntax-ns#type";
    private static final String OWL = "http://www.w3.org/2002/07/owl#";
    private static final String EX = "urn:fixture:";
    private static final String SHAPES = """
            @prefix sh: <http://www.w3.org/ns/shacl#> .
            @prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
            @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
            @prefix ex: <urn:fixture:> .
            ex:Shape a sh:NodeShape ; sh:targetClass ex:Person ;
                sh:property ex:RequiredName , ex:NumericAge .
            ex:RequiredName a sh:PropertyShape ; rdfs:label "Needs a name" ; sh:path ex:name ;
                sh:minCount 1 ; sh:severity sh:Warning .
            ex:NumericAge a sh:PropertyShape ; sh:path ex:age ; sh:datatype xsd:integer .
            """;

    @TempDir
    Path dir;

    private final HealthShaclTrial trial = new HealthShaclTrial(true);
    private SailRepository repository;

    @BeforeEach
    void setUp() {
        repository = new SailRepository(new MemoryStore());
        repository.init();
    }

    @AfterEach
    void tearDown() {
        repository.shutDown();
    }

    private static Model fixture(Value... shapeValues) {
        Model model = new LinkedHashModel();
        Resource onto = VF.createIRI(EX + "onto");
        model.add(onto, VF.createIRI(RDF_TYPE), VF.createIRI(OWL + "Ontology"));
        for (Value value : shapeValues) {
            model.add(onto, VF.createIRI(HealthShaclTrial.SHAPES_PROPERTY), value);
        }
        Resource alice = VF.createIRI(EX + "Alice");
        model.add(alice, VF.createIRI(RDF_TYPE), VF.createIRI(EX + "Person"));
        model.add(alice, VF.createIRI(RDF_TYPE), VF.createIRI(OWL + "NamedIndividual"));
        model.add(alice, VF.createIRI("http://www.w3.org/2000/01/rdf-schema#label"), VF.createLiteral("Alice", "en"));
        model.add(alice, VF.createIRI(EX + "age"), VF.createLiteral("unknown"));
        Resource bob = VF.createIRI(EX + "Bob");
        model.add(bob, VF.createIRI(RDF_TYPE), VF.createIRI(EX + "Person"));
        model.add(bob, VF.createIRI(EX + "name"), VF.createLiteral("Bob"));
        model.add(bob, VF.createIRI(EX + "age"), VF.createLiteral("42", org.eclipse.rdf4j.model.vocabulary.XSD.INTEGER));
        Resource friend = VF.createBNode("friend");
        model.add(bob, VF.createIRI(EX + "friend"), friend);
        model.add(friend, VF.createIRI(EX + "name"), VF.createLiteral("Anon"));
        return model;
    }

    private HealthReportGraphs.ReadScope load(Model model) {
        try (RepositoryConnection c = repository.getConnection()) {
            c.add(model, VF.createIRI("urn:g1"));
            c.add(VF.createIRI(EX + "Carol"), VF.createIRI(RDF_TYPE), VF.createIRI(EX + "Person"), VF.createIRI("urn:other"));
        }
        return new HealthReportGraphs.ReadScope(repository, List.of("urn:g1"));
    }

    private Path write(String name, Model model, RDFFormat format) throws Exception {
        Path file = dir.resolve(name);
        try (OutputStream out = Files.newOutputStream(file)) {
            Rio.write(model, out, format);
        }
        return file;
    }

    private static void assertAliceFindings(HealthShaclTrial.TrialResult result) {
        assertEquals("COMPLETE", result.check().status(), String.valueOf(result.check().reason()));
        assertEquals(2, result.findings().size());
        var missingName = result.findings().stream().filter(i -> i.severity() == HealthReportService.Severity.WARNING)
                .findFirst().orElseThrow();
        assertEquals("Needs a name", missingName.shacl().shapeLabel());
        assertEquals("ENTITY", missingName.navigationTarget().type());
        assertEquals("INDIVIDUAL", missingName.navigationTarget().entityType());
        assertEquals("Alice", missingName.navigationTarget().entityLabel());
        var badAge = result.findings().stream().filter(i -> i.severity() == HealthReportService.Severity.ERROR)
                .findFirst().orElseThrow();
        assertEquals("DatatypeConstraintComponent", badAge.shacl().constraint());
        assertTrue(badAge.shacl().value().contains("unknown"));
    }

    @Test
    void savedGraphRulesAreReadAndCheckedOnlyAgainstTheProjectsGraphs() {
        assertAliceFindings(trial.inspect(load(fixture(VF.createLiteral(SHAPES))), null));
        assertTrue(trial.enabled());
    }

    @Test
    void savedGraphWithoutExactlyOneRuleTextIsSkippedOrRefused() {
        assertEquals("NO_SHAPES", trial.inspect(load(fixture()), null).check().reason());
        try (RepositoryConnection c = repository.getConnection()) {
            c.clear();
        }
        var twoTexts = trial.inspect(load(fixture(VF.createLiteral(SHAPES), VF.createLiteral("second"))), null);
        assertEquals("FAILED", twoTexts.check().status());
        assertEquals("SHAPES_INVALID", twoTexts.check().reason());
        try (RepositoryConnection c = repository.getConnection()) {
            c.clear();
        }
        assertEquals("SHAPES_INVALID", trial.inspect(load(fixture(VF.createIRI(EX + "notText"))), null).check().reason());
    }

    @Test
    void tooMuchSavedDataStopsAsIncompleteAndAClosedStoreIsUnavailable() {
        Model big = fixture(VF.createLiteral(SHAPES));
        for (int i = 0; i <= 20_000; i++) {
            big.add(VF.createIRI(EX + "n" + i), VF.createIRI(EX + "p"), VF.createLiteral(i));
        }
        var limited = trial.inspect(load(big), null);
        assertEquals("INCOMPLETE", limited.check().status());
        assertEquals("SHACL_DATA_LIMIT", limited.check().reason());

        var broken = org.mockito.Mockito.mock(org.eclipse.rdf4j.repository.Repository.class);
        org.mockito.Mockito.when(broken.getConnection())
                .thenThrow(new org.eclipse.rdf4j.repository.RepositoryException("store down"));
        var unavailable = trial.inspect(new HealthReportGraphs.ReadScope(broken, List.of("urn:g1")), null);
        assertEquals("UNAVAILABLE", unavailable.check().status());
        assertEquals("SHACL_DATA_UNAVAILABLE", unavailable.check().reason());
    }

    @Test
    void desktopFilesAreReadWithTheirOwnRuleText() throws Exception {
        assertAliceFindings(trial.inspect(null, write("saved.ttl", fixture(VF.createLiteral(SHAPES)), RDFFormat.TURTLE)));
        assertAliceFindings(trial.inspect(null, write("saved.owl", fixture(VF.createLiteral(SHAPES)), RDFFormat.RDFXML)));
        assertEquals("NO_SHAPES", trial.inspect(null, write("plain.nt", fixture(), RDFFormat.NTRIPLES)).check().reason());

        Model elsewhere = fixture();
        elsewhere.add(VF.createIRI(EX + "Alice"), VF.createIRI(HealthShaclTrial.SHAPES_PROPERTY), VF.createLiteral(SHAPES));
        assertEquals("NO_SHAPES", trial.inspect(null, write("elsewhere.ttl", elsewhere, RDFFormat.TURTLE)).check().reason());
        var twoTexts = trial.inspect(null, write("two.ttl", fixture(VF.createLiteral(SHAPES), VF.createLiteral("x")),
                RDFFormat.TURTLE));
        assertEquals("SHAPES_INVALID", twoTexts.check().reason());
        assertEquals("SHAPES_INVALID", trial.inspect(null, write("iri.ttl", fixture(VF.createIRI(EX + "x")),
                RDFFormat.TURTLE)).check().reason());
    }

    @Test
    void desktopFilesOutsideTheLimitsOrFormatsAreNotChecked() throws Exception {
        Path jsonLd = write("saved.jsonld", fixture(VF.createLiteral(SHAPES)), RDFFormat.JSONLD);
        assertEquals("SHACL_DATA_FORMAT", trial.inspect(null, jsonLd).check().reason());

        Model many = fixture(VF.createLiteral(SHAPES));
        for (int i = 0; i <= 20_000; i++) {
            many.add(VF.createIRI(EX + "n" + i), VF.createIRI(EX + "p"), VF.createLiteral(i));
        }
        assertEquals("SHACL_DATA_LIMIT", trial.inspect(null, write("many.nt", many, RDFFormat.NTRIPLES)).check().reason());

        Path huge = dir.resolve("huge.ttl");
        Files.write(huge, new byte[4 * 1024 * 1024 + 1]);
        assertEquals("SHACL_DATA_LIMIT", trial.inspect(null, huge).check().reason());

        var missing = trial.inspect(null, dir.resolve("missing.ttl"));
        assertEquals("UNAVAILABLE", missing.check().status());
    }

    @Test
    void aPassedDeadlineAndTooManyResultsAreReportedAsIncomplete() {
        var data = ModelFactory.createDefaultModel();
        try {
            StringBuilder people = new StringBuilder("@prefix ex: <urn:fixture:> .\n");
            for (int i = 0; i < 201; i++) {
                people.append("ex:p").append(i).append(" a ex:Person .\n");
            }
            RDFParser.fromString(people.toString(), Lang.TURTLE).parse(data);
            var late = HealthShaclTrial.validate(SHAPES, data.getGraph(), System.nanoTime() - 1);
            assertEquals("DEADLINE", late.check().reason());
            var many = HealthShaclTrial.validate(SHAPES, data.getGraph(),
                    System.nanoTime() + TimeUnit.SECONDS.toNanos(30));
            assertEquals("INCOMPLETE", many.check().status());
            assertEquals("SHACL_RESULT_LIMIT", many.check().reason());
            assertEquals(200, many.findings().size());
        } finally {
            data.close();
        }
    }
}
