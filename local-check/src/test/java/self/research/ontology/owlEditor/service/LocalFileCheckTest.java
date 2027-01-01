package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.semanticweb.elk.owlapi.ElkReasonerFactory;
import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.io.StringDocumentSource;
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
    void explainsTheClassAtTheTopOfAChainBeforeTheOnesUnderIt() throws IOException {
        StringBuilder file = new StringBuilder(CLASSES)
                .append(":Zone a owl:Class ; rdfs:subClassOf :Meat , :Veg .\n");
        for (int i = 10; i < 40; i++) {
            file.append(":Kind").append(i).append(" a owl:Class ; rdfs:subClassOf :Zone .\n");
        }

        var report = check(file.toString(), 0).getFirst();

        assertEquals(31, ((List<?>) report.get("impossible")).size());
        @SuppressWarnings("unchecked")
        var why = (List<Map<String, Object>>) report.get("why");
        assertEquals(List.of("http://example.org/pizza#Zone"), why.stream().map(w -> w.get("iri")).toList());
        assertEquals(30, ((List<?>) report.get("follows")).size());
    }

    @Test
    void followsAMustHaveRuleAndAnAllOfRuleFromTheEmptyClass() throws IOException {
        String file = CLASSES + """
                :p a owl:ObjectProperty .
                :Zone a owl:Class ; rdfs:subClassOf :Meat , :Veg .
                :Needs a owl:Class ; rdfs:subClassOf [ a owl:Restriction ; owl:onProperty :p ; owl:someValuesFrom :Zone ] .
                :Both a owl:Class ; owl:equivalentClass [ a owl:Class ; owl:intersectionOf ( :Needs :Other ) ] .
                :Other a owl:Class .
                :Only a owl:Class ; rdfs:subClassOf [ a owl:Restriction ; owl:onProperty :p ; owl:allValuesFrom :Zone ] .
                """;

        var report = check(file, 0).getFirst();

        assertEquals(3, ((List<?>) report.get("impossible")).size());
        @SuppressWarnings("unchecked")
        var follows = (List<Map<String, Object>>) report.get("follows");
        assertEquals(List.of("http://example.org/pizza#Needs", "http://example.org/pizza#Both"),
                follows.stream().map(f -> f.get("iri")).toList());
    }

    @Test
    void explainsAClashThatRunsRoundALoopOnceForAllClassesUnderIt() throws IOException {
        StringBuilder file = new StringBuilder(PREFIXES).append("""
                :A a owl:Class ; rdfs:subClassOf :B .
                :B a owl:Class ; rdfs:subClassOf :A , :C ; owl:disjointWith :C .
                :C a owl:Class .
                """);
        for (int i = 0; i < 60; i++) {
            file.append(":Kind").append(i).append(" a owl:Class ; rdfs:subClassOf ")
                    .append(i < 30 ? ":A" : ":Kind" + (i - 30)).append(" .\n");
        }

        var report = check(file.toString(), 0).getFirst();

        assertEquals(62, ((List<?>) report.get("impossible")).size());
        assertEquals(2, ((List<?>) report.get("why")).size());
        assertEquals(61, ((List<?>) report.get("follows")).size());
    }

    private static final String KENNEL = PREFIXES + """
            <http://example.org/pizza> a owl:Ontology .
            :Horse rdfs:subClassOf :MiniPony .
            :Vehicle rdfs:subClassOf :MiniPony .
            :MiniPony a owl:Class .
            :GuideDog rdfs:subClassOf :Dog .
            """;
    private static final String SAME = ":GuideDog owl:equivalentClass :MiniPony .\n";
    private static final String APART = ":GuideDog owl:disjointWith :MiniPony .\n";

    @Test
    void sameMembersCanBeRemovedWhenItJoinsTwoClasses() throws IOException {
        var report = check(KENNEL + SAME + APART, 0).getFirst();

        var same = reasons(report).stream().filter(r -> r.get("text").toString().contains("is the same as")).findFirst().orElseThrow();
        assertEquals(List.of("http://example.org/pizza#GuideDog", "http://www.w3.org/2002/07/owl#equivalentClass",
                "http://example.org/pizza#MiniPony"), same.get("rm"));
    }

    @Test
    void sameMembersOfThreeClassesIsNotOneStatement() throws IOException {
        var report = check(KENNEL + "[] a owl:AllDisjointClasses ; owl:members ( :GuideDog :MiniPony :Dog ) .\n"
                + SAME, 0).getFirst();

        assertTrue(reasons(report).stream().filter(r -> r.get("text").toString().endsWith("cannot overlap"))
                .noneMatch(r -> r.containsKey("rm")));
    }

    @Test
    void saysWhatStartsToFollowWhenAClashIsRemoved() throws IOException {
        var kinds = kinds(KENNEL + SAME + APART, KENNEL + SAME);

        assertEquals(List.of("Vehicle: Dog, GuideDog"), lines(kinds, "gained").stream().filter(l -> l.startsWith("Vehicle")).toList());
        assertEquals(List.of("MiniPony: Dog"), lines(kinds, "gained").stream().filter(l -> l.startsWith("MiniPony")).toList());
        assertEquals(List.of(), lines(kinds, "lost"));
    }

    @Test
    void saysNothingNewWhenTheHarmlessStatementIsRemoved() throws IOException {
        var kinds = kinds(KENNEL + SAME + APART, KENNEL + APART);

        assertEquals(List.of(), lines(kinds, "gained"));
        assertEquals(List.of(), lines(kinds, "lost"));
    }

    @Test
    void saysWhatStopsFollowing() throws IOException {
        var kinds = kinds(KENNEL, KENNEL.replace(":GuideDog rdfs:subClassOf :Dog .", ""));

        assertEquals(List.of("GuideDog: Dog"), lines(kinds, "lost"));
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> kinds(String before, String after) throws IOException {
        Path earlier = Files.writeString(folder.resolve("before.ttl"), before);
        Path file = Files.writeString(folder.resolve("after.ttl"), after);
        List<Map<String, Object>> reports = new ArrayList<>();
        new LocalFileCheck(reports::add).run(new LocalFileCheck.Request(file, file, null, earlier, 0));
        return (Map<String, Object>) reports.getFirst().get("kinds");
    }

    @SuppressWarnings("unchecked")
    private static List<String> lines(Map<String, Object> kinds, String side) {
        return ((List<Map<String, Object>>) ((Map<String, Object>) kinds.get(side)).get("classes")).stream()
                .map(row -> shortName(row.get("iri")) + ": " + String.join(", ",
                        ((List<String>) row.get("kinds")).stream().map(LocalFileCheckTest::shortName).toList()))
                .toList();
    }

    private static String shortName(Object iri) {
        return iri.toString().substring(iri.toString().indexOf('#') + 1);
    }

    @Test
    void explainsAContradiction() throws IOException {
        var report = check(CLASSES + ":one a owl:NamedIndividual , :Meat , :Veg .", 0).getFirst();

        assertEquals(false, report.get("consistent"));
        assertTrue(reasons(report).stream().anyMatch(r -> r.get("text").equals("one is a Meat pizza")));
    }

    @Test
    void alsoNamesTheImpossibleClassesOfAFileThatContradictsItself() throws IOException {
        var reports = check(CLASSES + """
                :Both a owl:Class ; rdfs:label "Both"@en ; rdfs:subClassOf :Meat , :Veg .
                :one a owl:NamedIndividual , :Meat , :Veg .
                """, 30);

        for (var report : List.of(reports.getFirst(), reports.getLast())) {
            assertEquals(false, report.get("consistent"));
            assertEquals(List.of("http://example.org/pizza#Both"), report.get("impossible"));
            assertEquals(List.of("", "http://example.org/pizza#Both"),
                    ((List<?>) report.get("why")).stream().map(why -> ((Map<?, ?>) why).get("iri")).toList());
        }
    }

    @Test
    void saysSoWhenAContradictionWasFoundBeforeTheClassesWereLookedAt() throws Exception {
        var ontology = OWLManager.createOWLOntologyManager().loadOntologyFromOntologyDocument(
                new StringDocumentSource(CLASSES + ":one a owl:NamedIndividual , :Meat , :Veg ."));
        List<ContradictionSearch.Result> found = new ArrayList<>();
        new ContradictionSearch(ontology, new ReasonSentences(ontology), new ElkReasonerFactory()).run(true, found::add);

        assertEquals(List.of(false, true), found.stream().map(ContradictionSearch.Result::complete).toList());
        assertEquals(found.getLast().why(), found.getFirst().why());
    }

    @Test
    void doesNotBlameTheClassesWhenOnlyAnIndividualIsWrong() throws IOException {
        var report = check(CLASSES + ":one a owl:NamedIndividual , :Meat , :Veg .", 0).getFirst();

        assertEquals(List.of(), report.get("impossible"));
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
        new LocalFileCheck(reports::add).run(new LocalFileCheck.Request(file, file, null, null, 0));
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
        new LocalFileCheck(reports::add).run(new LocalFileCheck.Request(file, file, older, null, 0));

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
        new LocalFileCheck(reports::add).run(new LocalFileCheck.Request(file, file, null, null, thoroughSeconds));
        return reports;
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> reasons(Map<String, Object> report) {
        var why = (List<Map<String, Object>>) report.get("why");
        return (List<Map<String, Object>>) why.getFirst().get("because");
    }
}
