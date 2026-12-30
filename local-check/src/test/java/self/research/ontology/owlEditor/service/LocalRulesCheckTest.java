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

    private static final String WORKS_FOR = """
            :WorkRule a sh:NodeShape ; sh:targetClass :Person ;
                sh:property [ sh:path :worksFor ; sh:class :Organization ; sh:message "Must work for an organization" ] .
            """;
    private static final String ALICE = """
            :Person a owl:Class . :worksFor a owl:ObjectProperty .
            :alice a :Person ; :worksFor :acme .
            """;

    @Test
    void readsWhatAnImportedFileSaysAboutAValue() throws IOException {
        writeCompany(":acme a :Company . :Company a owl:Class ; <http://www.w3.org/2000/01/rdf-schema#subClassOf> :Organization .");
        Path rules = write("rules.ttl", WORKS_FOR);

        assertEquals(List.of(), found(check(importing("company", ALICE), rules)));
    }

    @Test
    void stillReportsAValueOfTheWrongKindInAnImportedFile() throws IOException {
        writeCompany(":acme a :Dog . :Dog a owl:Class .");
        var found = found(check(importing("company", ALICE), write("rules.ttl", WORKS_FOR)));

        assertEquals(1, found.size());
        assertEquals(false, found.getFirst().get("valueHasNoType"));
    }

    @Test
    void doesNotReportProblemsOfTheImportedFile() throws IOException {
        writeCompany(":acme a :Organization . :bob a :Person ; :worksFor :nobody .");

        assertEquals(List.of(), found(check(importing("company", ALICE), write("rules.ttl", WORKS_FOR))));
    }

    @Test
    void checksRulesInAFileThatImportsAnother() throws IOException {
        writeCompany(":acme a :Organization .");
        Path both = importing("company", ALICE + WORKS_FOR);
        var good = check(both, both);

        assertNull(good.get("refused"));
        assertEquals(List.of(), found(good));

        Files.writeString(both, Files.readString(both).replace(":worksFor :acme", ":worksFor :alice"));
        assertEquals(1, found(check(both, both)).size());
    }

    @Test
    void leavesAValueOpenWhileAnImportIsMissing() throws IOException {
        var report = check(importing("nowhere", ALICE), write("rules.ttl", WORKS_FOR));

        assertEquals(List.of(), found(report));
        assertEquals(1, report.get("undecided"));
    }

    @Test
    void saysThatAValueIsDescribedNowhere() throws IOException {
        var report = check(write("people.ttl", ALICE), write("rules.ttl", WORKS_FOR));

        assertEquals(true, found(report).getFirst().get("valueHasNoType"));
    }

    @Test
    void usesRulesThatAnotherRuleFileDescribes() throws IOException {
        write("base-rules.ttl", """
                <http://example.org/base-rules> a owl:Ontology .
                :Named a sh:NodeShape ; sh:targetClass :Organization ; sh:property [ sh:path :name ; sh:minCount 1 ] .
                """);
        Path rules = write("rules.ttl", """
                <http://example.org/rules> a owl:Ontology ; owl:imports <http://example.org/base-rules> .
                :PersonRule a sh:NodeShape ; sh:targetClass :Person ; sh:node :Named .
                """);
        Path data = write("people.ttl", ":Person a owl:Class . :Organization a owl:Class . :anna a :Person . :acme a :Organization .");
        var report = check(data, rules);

        assertNull(report.get("refused"));
        assertEquals(List.of("http://example.org/people#anna"), found(report).stream().map(finding -> finding.get("iri")).toList());
    }

    @Test
    void leavesOutALargeImportedOntologyThatOnlyNamesShacl() throws IOException {
        StringBuilder large = new StringBuilder("@prefix sh: <http://www.w3.org/ns/shacl#> .\n<http://example.org/large> a <http://www.w3.org/2002/07/owl#Ontology> .\n");
        for (int i = 0; i < 3000; i++) large.append("<http://example.org/large#Kind").append(i).append("> a <http://www.w3.org/2002/07/owl#Class> .\n");
        Files.writeString(folder.resolve("large.ttl"), large);
        Path rules = write("rules.ttl", "<http://example.org/rules> a owl:Ontology ; owl:imports <http://example.org/large> .\n" + WORKS_FOR);

        var report = check(write("data.ttl", ALICE), rules);

        assertNull(report.get("refused"));
        assertEquals("COMPLETE", report.get("status"));
    }

    @Test
    void saysWhichRuleFileIsMissing() throws IOException {
        Path rules = write("rules.ttl", "<http://example.org/rules> a owl:Ontology ; owl:imports <http://example.org/gone> .\n" + WORKS_FOR);
        var report = check(write("people.ttl", ALICE), rules);

        assertEquals(List.of("http://example.org/gone"), report.get("missing"));
        assertEquals(1, found(report).size());
    }

    @Test
    void looksForImportsNextToTheOriginalOfAnUnsavedFile(@TempDir Path elsewhere) throws IOException {
        writeCompany(":acme a :Organization .");
        Path original = importing("company", "");
        Path unsaved = Files.copy(importing("company", ALICE), elsewhere.resolve("data.ttl"));
        List<Map<String, Object>> reports = new ArrayList<>();
        LocalRulesCheck.run(new CheckedCopy(original, unsaved), List.of(CheckedCopy.of(write("rules.ttl", WORKS_FOR))), reports::add);

        assertEquals(List.of(), found(reports.getFirst()));
    }

    private void writeCompany(String text) throws IOException {
        write("company.ttl", "<http://example.org/company> a owl:Ontology . :Organization a owl:Class .\n" + text);
    }

    private Path importing(String name, String text) throws IOException {
        return write("people.ttl", "<http://example.org/people> a owl:Ontology ; owl:imports <http://example.org/" + name + "> .\n" + text);
    }

    private Path write(String name, String text) throws IOException {
        return Files.writeString(folder.resolve(name), PREFIXES + text);
    }

    private static Map<String, Object> check(Path data, Path rules) throws IOException {
        List<Map<String, Object>> reports = new ArrayList<>();
        LocalRulesCheck.run(CheckedCopy.of(data), List.of(CheckedCopy.of(rules)), reports::add);
        return reports.getFirst();
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> found(Map<String, Object> report) {
        return (List<Map<String, Object>>) report.get("found");
    }

    private Map<String, Object> run(Path rules) throws IOException {
        Path data = Files.writeString(folder.resolve("people.ttl"), PREFIXES + """
                <http://example.org/people> a owl:Ontology .
                :Person a owl:Class . :email a owl:DatatypeProperty .
                :anna a :Person ; :email "a@example.org" .
                :ben a :Person .
                """);
        List<Map<String, Object>> reports = new ArrayList<>();
        LocalRulesCheck.run(CheckedCopy.of(data), List.of(CheckedCopy.of(rules)), reports::add);
        return reports.getFirst();
    }
}
