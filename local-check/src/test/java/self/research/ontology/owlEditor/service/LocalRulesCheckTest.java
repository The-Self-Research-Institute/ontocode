package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;

class LocalRulesCheckTest {

    private static final String PREFIXES = """
            @prefix : <http://example.org/people#> .
            @prefix sh: <http://www.w3.org/ns/shacl#> .
            @prefix owl: <http://www.w3.org/2002/07/owl#> .
            """;

    @TempDir
    Path folder;

    @Test
    void findsWhatBreaksARule() throws IOException {
        Path rules = Files.writeString(folder.resolve("rules.ttl"), PREFIXES + """
                :PersonRule a sh:NodeShape ; sh:targetClass :Person ;
                    sh:property [ sh:path :email ; sh:minCount 1 ; sh:message "Every person needs an email" ] .
                """);
        var report = run(rules);

        assertNull(report.get("refused"));
        var found = (List<?>) report.get("found");
        assertEquals(1, found.size());
        assertEquals("http://example.org/people#ben", ((Map<?, ?>) found.getFirst()).get("iri"));
    }

    @Test
    void saysWhyARuleFileIsNotUsed() throws IOException {
        Path rules = Files.writeString(folder.resolve("rules.ttl"), PREFIXES + """
                :R a sh:NodeShape ; sh:targetClass :Person ;
                    sh:sparql [ sh:select "SELECT $this WHERE { $this ?p ?o }" ] .
                """);
        var report = run(rules);

        assertNotNull(report.get("refused"));
        assertNull(report.get("found"));
    }

    private Map<String, Object> run(Path rules) throws IOException {
        Path data = Files.writeString(folder.resolve("people.ttl"), PREFIXES + """
                <http://example.org/people> a owl:Ontology .
                :Person a owl:Class . :email a owl:DatatypeProperty .
                :anna a :Person ; :email "a@example.org" .
                :ben a :Person .
                """);
        List<Map<String, Object>> reports = new ArrayList<>();
        LocalRulesCheck.run(data, List.of(rules.toString()), reports::add);
        return reports.getFirst();
    }
}
