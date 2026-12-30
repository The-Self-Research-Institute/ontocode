package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import self.research.ontology.owlEditor.util.RdfXmlDefaults;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class LocalFileCheckTest {

    private static final String PREFIXES = """
            @prefix : <http://example.org/pizza#> .
            @prefix owl: <http://www.w3.org/2002/07/owl#> .
            @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
            """;
    private static final String CLASSES = PREFIXES + """
            <http://example.org/pizza> a owl:Ontology .
            :Meat a owl:Class ; rdfs:label "Meat pizza"@en .
            :Veg a owl:Class ; rdfs:label "Vegetarian pizza"@en ; owl:disjointWith :Meat .
            """;

    @TempDir
    Path folder;

    @BeforeAll
    static void allowDoctype() {
        RdfXmlDefaults.apply();
    }

    @Test
    void explainsAClassThatCannotHaveMembers() throws IOException {
        var report = check(CLASSES + ":Both a owl:Class ; rdfs:label \"Both\"@en ; rdfs:subClassOf :Meat , :Veg .", 0).getFirst();

        assertEquals(List.of("http://example.org/pizza#Both"), report.get("impossible"));
        var reasons = reasons(report);
        assertEquals(List.of("it is a kind of Meat pizza", "it is a kind of Vegetarian pizza",
                "Meat pizza and Vegetarian pizza cannot overlap"), reasons.stream().map(r -> r.get("text")).toList());
        assertEquals(List.of("http://example.org/pizza#Both", "http://www.w3.org/2000/01/rdf-schema#subClassOf",
                "http://example.org/pizza#Meat"), reasons.getFirst().get("rm"));
    }

    @Test
    void explainsAContradiction() throws IOException {
        var report = check(CLASSES + ":one a owl:NamedIndividual , :Meat , :Veg .", 0).getFirst();

        assertEquals(false, report.get("consistent"));
        assertTrue(reasons(report).stream().anyMatch(r -> r.get("text").equals("one is a Meat pizza")));
    }

    @Test
    void readsManchesterFilesAndNeverCallsABrokenOneConsistent() throws IOException {
        String text = "Prefix: : <http://example.org/f#>\nOntology: <http://example.org/f>\nClass: Cow\n    SubClassOf: Animal%s\nClass: Animal\n";
        Path file = folder.resolve("farm.owl");

        Files.writeString(file, text.formatted(""));
        assertEquals(true, reportOf(file).get("consistent"));
        Files.writeString(file, text.formatted(" and and"));
        var broken = reportOf(file);
        assertTrue(broken.containsKey("error"));
        assertFalse(broken.containsKey("consistent"));
        assertFalse(broken.containsKey("entities"));
    }

    @Test
    void doesNotCallTheWordsOfShaclUndeclared() throws IOException {
        String rule = """
                @prefix sh: <http://www.w3.org/ns/shacl#> .
                :MeatShape a sh:NodeShape ; sh:targetClass :Meat ; sh:property [ sh:path :topping ; sh:minCount 1 ] .
                :topping a owl:ObjectProperty .
                """;
        var findings = check(CLASSES + rule, 0).getFirst().get("findings").toString();
        assertFalse(findings.contains("never declared"), findings);
        assertTrue(check(CLASSES + rule + ":x :unknown :y .", 0).getFirst().get("findings").toString().contains("never declared: unknown"));
    }

    private static Map<String, Object> reportOf(Path file) {
        List<Map<String, Object>> reports = new ArrayList<>();
        new LocalFileCheck(reports::add).run(new LocalFileCheck.Request(file, file, null, 0));
        return reports.getFirst();
    }

    @Test
    void thoroughCheckFollowsTheQuickOne() throws IOException {
        var reports = check(CLASSES, 30);

        assertEquals(2, reports.size());
        assertEquals(true, reports.getFirst().get("deepComing"));
        assertEquals("done", reports.getLast().get("deep"));
        assertEquals(true, reports.getLast().get("consistent"));
    }

    @Test
    void usesImportsNextToTheFileAndNamesTheMissingOnes() throws IOException {
        Files.writeString(folder.resolve("toppings.ttl"), PREFIXES + "<http://example.org/toppings> a owl:Ontology . :Ham a owl:Class .");
        var report = check(PREFIXES + """
                <http://example.org/menu> a owl:Ontology ;
                    owl:imports <http://example.org/toppings> , <http://example.org/prices> .
                """, 0).getFirst();

        assertEquals(List.of(folder.resolve("toppings.ttl").toString()), report.get("imports"));
        assertEquals(List.of("http://example.org/prices"), report.get("missing"));
        assertEquals(false, report.get("solved"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void namesAnEntityTheWayStudioDoes() throws IOException {
        var report = check(PREFIXES + "<http://example.org/pizza> a owl:Ontology . :Cheese a owl:Class ; "
                + "rdfs:label \"Fromage\"@fr , \"Cheese\"@en .", 0).getFirst();

        assertEquals("Cheese", ((List<Map<String, Object>>) report.get("entities")).getFirst().get("label"));
    }

    @Test
    void pointsAtTheLineOfATypingMistake() throws IOException {
        var report = check(PREFIXES + "\n:Meat a owl:Class ;; rdfs:label \"open .\n", 0).getFirst();

        assertNotNull(report.get("error"));
        assertEquals(5L, report.get("errorLine"));
        assertFalse(String.valueOf(report.get("errorText")).contains("[line"));
    }

    @Test
    void saysWhichPrefixLineIsMissing() throws IOException {
        var report = check("""
                @prefix : <http://example.org/pizza#> .
                @prefix owl: <http://www.w3.org/2002/07/owl#> .
                :Meat a owl:Class ;
                    skos:note "tasty" .
                """, 0).getFirst();

        assertEquals(4L, report.get("errorLine"));
        assertEquals("The prefix 'skos:' is used but never declared. Add this near the top of the file: "
                + "@prefix skos: <http://www.w3.org/2004/02/skos/core#> .", report.get("errorText"));
    }

    @Test
    void readsACatalogWhateverTheOrderOfItsAttributes() throws IOException {
        Files.createDirectory(folder.resolve("parts"));
        Files.writeString(folder.resolve("parts/toppings.ttl"), PREFIXES + "<http://example.org/toppings> a owl:Ontology .");
        Files.writeString(folder.resolve("catalog-v001.xml"), """
                <?xml version="1.0" encoding="UTF-8"?>
                <catalog xmlns="urn:oasis:names:tc:entity:xmlns:xml:catalog">
                    <!-- <uri name="http://example.org/toppings" uri="old.ttl"/> -->
                    <uri uri='parts/toppings.ttl' name='http://example.org/toppings'/>
                </catalog>
                """);
        var report = check(PREFIXES + "<http://example.org/menu> a owl:Ontology ; owl:imports <http://example.org/toppings> .", 0)
                .getFirst();

        assertEquals(List.of(folder.resolve("parts/toppings.ttl").toString()), report.get("imports"));
        assertEquals(true, report.get("solved"));
    }

    @Test
    void explainsAContradictionInAFileThatAlsoUsesDates() throws IOException {
        var reports = check(CLASSES + """
                :baked a owl:DatatypeProperty ; rdfs:range <http://www.w3.org/2001/XMLSchema#date> .
                :weight a owl:DatatypeProperty , owl:FunctionalProperty .
                :one a owl:NamedIndividual , :Meat ; :weight 1 , 2 ;
                    :baked "2026-12-25"^^<http://www.w3.org/2001/XMLSchema#date> .
                """, 30);

        assertEquals("done", reports.getLast().get("deep"), () -> String.valueOf(reports.getLast()));
        assertEquals(false, reports.getLast().get("consistent"));
        assertEquals(List.of("one has weight 1", "one has weight 2", "weight allows only one value"),
                reasons(reports.getLast()).stream().map(r -> String.valueOf(r.get("text"))).sorted().toList());
    }

    @Test
    void reportsTheOlderVersionBriefly() throws IOException {
        Path older = Files.writeString(folder.resolve("older.txt.ttl"), CLASSES);
        Path file = Files.writeString(folder.resolve("menu.ttl"), CLASSES);
        List<Map<String, Object>> reports = new ArrayList<>();
        new LocalFileCheck(reports::add).run(new LocalFileCheck.Request(file, file, older, 0));

        assertEquals(List.of(false, true), reports.stream().map(r -> r.get("brief")).toList());
    }

    @Test
    void neverFollowsAnImportToAnotherComputer() {
        assertEquals(null, NearbyOntologies.resolve(folder, "http://example.org/x.ttl"));
        assertEquals(folder.resolve("a b.ttl").toAbsolutePath(), NearbyOntologies.resolve(folder, "a%20b.ttl"));
        if (System.getProperty("os.name").startsWith("Windows")) {
            assertEquals(null, NearbyOntologies.resolve(folder, "\\\\server\\share\\x.ttl"));
            assertEquals(null, NearbyOntologies.resolve(folder, "file://server/share/x.ttl"));
        }
    }

    private List<Map<String, Object>> check(String text, int thoroughSeconds) throws IOException {
        Path file = Files.writeString(folder.resolve("menu.ttl"), text);
        List<Map<String, Object>> reports = new ArrayList<>();
        new LocalFileCheck(reports::add).run(new LocalFileCheck.Request(file, file, null, thoroughSeconds));
        return reports;
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> reasons(Map<String, Object> report) {
        var why = (List<Map<String, Object>>) report.get("why");
        return (List<Map<String, Object>>) why.getFirst().get("because");
    }
}
