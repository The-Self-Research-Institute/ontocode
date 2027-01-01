package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.formats.*;
import org.semanticweb.owlapi.model.OWLDocumentFormat;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class AllFormatsTest {

    private static final String FARM = """
            @prefix : <http://example.org/farm#> .
            @prefix owl: <http://www.w3.org/2002/07/owl#> .
            @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
            <http://example.org/farm> a owl:Ontology .
            :Animal a owl:Class ; rdfs:label "Animal"@en ; owl:disjointWith :Plant .
            :Plant a owl:Class ; rdfs:label "Plant"@en .
            :Coral a owl:Class ; rdfs:subClassOf :Animal , :Plant .
            """;
    private static final String RULES = """
            @prefix sh: <http://www.w3.org/ns/shacl#> .
            @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
            <urn:s> a sh:NodeShape ; sh:targetNode <http://example.org/farm#Coral> ; sh:property [ sh:path rdfs:label ; sh:minCount 1 ] .
            """;

    @TempDir
    Path folder;

    @ParameterizedTest
    @ValueSource(strings = {"ttl", "turtle", "shacl", "owl", "rdf", "owx", "ofn", "omn", "nt", "n3", "nq", "trig", "trix", "jsonld", "rj", "obo"})
    void findsTheSameMistakesInEveryFormat(String ending) throws Exception {
        Path file = written(ending);
        Map<String, Object> report = check(file);

        assertNull(report.get("error"), String.valueOf(report.get("errorText")));
        assertEquals(1, ((List<?>) report.get("impossible")).size(), "impossible classes in " + ending);
        assertTrue(report.get("findings").toString().contains("MISSING_LABEL"), ending + ": " + report.get("health"));
        List<Map<String, Object>> rules = new ArrayList<>();
        LocalRulesCheck.run(CheckedCopy.of(file), List.of(CheckedCopy.of(Files.writeString(folder.resolve("rules.ttl"), RULES))), rules::add);
        assertEquals("COMPLETE", rules.getFirst().get("status"));
        if (!ending.equals("obo")) assertEquals(1, ((List<?>) rules.getFirst().get("found")).size(), "broken rules in " + ending);
    }

    @Test
    void neverFetchesAWordListFromTheInternet() throws Exception {
        try (var server = new java.net.ServerSocket(0)) {
            Path file = Files.writeString(folder.resolve("remote.jsonld"), "{\"@context\":\"http://127.0.0.1:" + server.getLocalPort()
                    + "/words.jsonld\",\"@id\":\"http://example.org/a\",\"name\":\"A\"}");
            server.setSoTimeout(300);
            assertNotNull(check(file).get("error"));
            assertThrows(java.net.SocketTimeoutException.class, server::accept);
        }
    }

    @Test
    void namesTheLineOfATypingMistake() throws Exception {
        Path file = Files.writeString(folder.resolve("cut.trig"), "@prefix : <http://example.org/> .\n:g {\n :a :b ;; ] }\n");
        assertEquals(3L, check(file).get("errorLine"));
    }

    private Path written(String ending) throws Exception {
        Path file = folder.resolve("farm." + ending);
        OWLDocumentFormat format = switch (ending) {
            case "rdf" -> new RDFXMLDocumentFormat();
            case "owx" -> new OWLXMLDocumentFormat();
            case "ofn" -> new FunctionalSyntaxDocumentFormat();
            case "omn" -> new ManchesterSyntaxDocumentFormat();
            case "nt" -> new NTriplesDocumentFormat();
            case "n3" -> new N3DocumentFormat();
            case "nq" -> new NQuadsDocumentFormat();
            case "trig" -> new TrigDocumentFormat();
            case "trix" -> new TrixDocumentFormat();
            case "jsonld" -> new RDFJsonLDDocumentFormat();
            case "rj" -> new RDFJsonDocumentFormat();
            default -> null;
        };
        if (ending.equals("obo")) {
            return Files.writeString(file, """
                    format-version: 1.2
                    ontology: farm

                    [Term]
                    id: FARM:1
                    name: animal
                    disjoint_from: FARM:2

                    [Term]
                    id: FARM:2
                    name: plant

                    [Term]
                    id: FARM:3
                    is_a: FARM:1
                    is_a: FARM:2
                    """);
        }
        Path turtle = Files.writeString(format == null ? file : folder.resolve("source.ttl"), FARM);
        if (format != null) {
            var ontology = OWLManager.createOWLOntologyManager().loadOntologyFromOntologyDocument(turtle.toFile());
            try (var out = Files.newOutputStream(file)) {
                ontology.saveOntology(format, out);
            }
            Files.delete(turtle);
        }
        return file;
    }

    private static Map<String, Object> check(Path file) {
        List<Map<String, Object>> reports = new ArrayList<>();
        new LocalFileCheck(reports::add).run(new LocalFileCheck.Request(file, file, null, null, 0));
        return reports.getFirst();
    }
}
