package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.rio.Rio;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.Mockito;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class HealthStreamParityTest {

    private static final String PREFIXES = """
            @prefix owl: <http://www.w3.org/2002/07/owl#> .
            @prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .
            @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
            @prefix skos: <http://www.w3.org/2004/02/skos/core#> .
            @prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
            @prefix : <http://ex.org/> .
            """;

    private final OntologyValidationService validation = new OntologyValidationService(Mockito.mock(SparqlDatasetService.class));

    private static Path write(Path dir, String name, String content) throws IOException {
        Path file = dir.resolve(name);
        Files.write(file, content.getBytes(StandardCharsets.UTF_8));
        return file;
    }

    private static RDFFormat format(Path file) {
        return Rio.getParserFormatForFileName(file.getFileName().toString()).orElse(RDFFormat.RDFXML);
    }

    private static List<String> checks(OntologyValidationService.HealthFindings found) {
        return found.checks().stream().map(c -> c.code() + ":" + c.status() + ":" + c.reason()).toList();
    }

    private static boolean importFinding(OntologyValidationService.Finding finding) {
        return finding.code().equals("BROKEN_IMPORT") || finding.code().equals(HealthGraphScan.IMPORT_NOT_CHECKED);
    }

    private void assertSame(Path file) {
        assertSame(file, false, false);
    }

    private void assertSame(Path file, boolean everyCheckFinds) {
        assertSame(file, everyCheckFinds, false);
    }

    private boolean assertSame(Path file, boolean everyCheckFinds, boolean skipUnreadable) {
        var reference = DesktopSavedHealthGraph.inspectFile(validation, new DesktopSavedHealthGraph.SavedFile(file, "r"),
                HealthScanOptions.all(), new HealthFileLimits(Integer.MAX_VALUE / 2, 5_000_000), 1);
        var streamed = HealthStreamScan.inspect(file, format(file), HealthScanOptions.all(), 5_000_000);
        boolean unreadable = reference.checks().stream().anyMatch(c -> c.reason() != null && c.reason().startsWith("SAVED_"));
        if (unreadable && skipUnreadable) return false;
        assertTrue(!unreadable,
                "reference could not read " + file.getFileName() + " " + checks(reference));
        assertEquals(checks(reference), checks(streamed), file.getFileName().toString());
        assertEquals(reference.findings().stream().filter(f -> !importFinding(f)).toList(),
                streamed.findings().stream().filter(f -> !importFinding(f)).toList(), file.getFileName().toString());
        if (everyCheckFinds) {
            var codes = new HashSet<String>();
            reference.findings().forEach(f -> codes.add(f.code()));
            assertEquals(new HashSet<>(List.of("SUBCLASS_CYCLE", "MISSING_LABEL", HealthGraphScan.IMPORT_NOT_CHECKED,
                    "DEPRECATED_IN_USE", "UNUSED_PROPERTY", "LABEL_LANGUAGE", "ISOLATED_CLASS", "STRUCTURAL_INTEGRITY")), codes);
            assertTrue(reference.checks().stream().allMatch(c -> "COMPLETE".equals(c.status())), checks(reference).toString());
        }
        assertEquals(new HashSet<>(reference.findings().stream().filter(HealthStreamParityTest::importFinding).toList()),
                new HashSet<>(streamed.findings().stream().filter(HealthStreamParityTest::importFinding).toList()));
        return true;
    }

    @Test
    void everyTestDataOntologyGivesTheSameAnswer() throws IOException {
        Path root = Path.of("..", "test-data").toAbsolutePath().normalize();
        List<Path> files = new ArrayList<>();
        try (Stream<Path> all = Files.list(root)) {
            all.filter(p -> p.toString().endsWith(".owl")).forEach(files::add);
        }
        assertTrue(files.size() > 5, "expected test-data ontologies under " + root);
        int compared = 0;
        for (Path file : files) {
            if (Files.size(file) > 5_000_000) continue;
            if (assertSame(file, false, true)) compared++;
        }
        assertTrue(compared > 5, "only compared " + compared);
    }

    @Test
    void handBuiltCasesForEveryCheck(@TempDir Path dir) throws IOException {
        assertSame(write(dir, "cases.ttl", PREFIXES + """
                <http://ex.org/onto> a owl:Ontology ; owl:imports <http://ex.org/other>, <http://ex.org/more> .
                :A a owl:Class ; rdfs:label "A"@en .
                :B a owl:Class ; rdfs:subClassOf :A ; rdfs:label "B" .
                :C a owl:Class ; rdfs:subClassOf :B ; skos:prefLabel "C"@en, "Cee"@en .
                :Loop1 a owl:Class ; rdfs:subClassOf :Loop2 ; rdfs:label "l1" .
                :Loop2 a owl:Class ; rdfs:subClassOf :Loop1 ; rdfs:label "l2" .
                :Alone a owl:Class .
                :Mixed a owl:Class ; rdfs:subClassOf :A ; rdfs:label "x"@en, "y" , "z"@fr, "w"@fr .
                :Old a owl:Class ; owl:deprecated true ; rdfs:label "Old" .
                :Old2 a owl:Class, owl:NamedIndividual ; owl:deprecated "1" ; rdfs:label "Old2" .
                :User1 a owl:Class ; rdfs:subClassOf :Old ; rdfs:label "u1" .
                :ind1 a owl:NamedIndividual, :Old2 ; rdfs:label "i1" .
                :ind2 a :Old2 ; :obj :ind1 .
                :obj a owl:ObjectProperty ; rdfs:label "obj" .
                :unusedObj a owl:ObjectProperty .
                :unusedData a owl:DatatypeProperty ; rdfs:label "ud" .
                :both a owl:ObjectProperty, owl:DatatypeProperty .
                :func a owl:ObjectProperty, owl:FunctionalProperty ; rdfs:label "f" .
                :sup a owl:ObjectProperty ; rdfs:subPropertyOf :func .
                :dom a owl:DatatypeProperty ; rdfs:domain :A .
                :inList a owl:Class ; rdfs:label "il" .
                :Eq a owl:Class ; owl:equivalentClass [ a owl:Class ; owl:intersectionOf ( :A :inList ) ] .
                :keyed a owl:Class ; owl:hasKey ( :hk ) ; rdfs:label "k" .
                :hk a owl:DatatypeProperty ; rdfs:label "hk" .
                :chainP a owl:ObjectProperty ; owl:propertyChainAxiom ( :c1 :c2 ) ; rdfs:label "cp" .
                :c1 a owl:ObjectProperty . :c2 a owl:ObjectProperty .
                [ a owl:AllDisjointClasses ; owl:members ( :dj1 :dj2 ) ] .
                :dj1 a owl:Class . :dj2 a owl:Class .
                [ a owl:AllDisjointProperties ; owl:members ( :dp1 :dp2 ) ] .
                :dp1 a owl:ObjectProperty . :dp2 a owl:DatatypeProperty .
                [ a owl:Axiom ; owl:annotatedSource :Old ; owl:annotatedProperty rdfs:label ; owl:annotatedTarget "Old" ] .
                :ann a owl:AnnotationProperty ; owl:deprecated true .
                :ann2 a owl:AnnotationProperty .
                :Old :ann2 :Old2 .
                :ind3 :ann "note" .
                :Annot a owl:Class ; rdfs:label "a" ; rdfs:comment "c" .
                owl:Thing a owl:Class .
                [ a owl:Restriction ; owl:onProperty :restrP ; owl:someValuesFrom :OnlyInRestriction ] .
                :restrP a owl:ObjectProperty . :OnlyInRestriction a owl:Class .
                [ a owl:Axiom ; owl:assertionProperty :assertP ] .
                :assertP a owl:DatatypeProperty .
                """), true);
    }

    @Test
    void statementOrderDoesNotChangeTheAnswer(@TempDir Path dir) throws IOException {
        String body = """
                :Old a owl:Class ; owl:deprecated true ; rdfs:label "Old" .
                :U a owl:Class ; rdfs:subClassOf :Old .
                :dj1 a owl:Class . :dj2 a owl:Class .
                [ a owl:AllDisjointClasses ; owl:members ( :dj1 :dj2 ) ] .
                :ind a :Old .
                """;
        var lines = new ArrayList<>(List.of(body.split("\n")));
        Path first = write(dir, "one.ttl", PREFIXES + String.join("\n", lines));
        assertSame(first);
        java.util.Collections.reverse(lines);
        assertSame(write(dir, "two.ttl", PREFIXES + String.join("\n", lines)));
    }

    @Test
    void emptyAndMinimalFiles(@TempDir Path dir) throws IOException {
        assertSame(write(dir, "empty.ttl", PREFIXES));
        assertSame(write(dir, "one.ttl", PREFIXES + ":A a owl:Class .\n"));
    }

    @Test
    void randomFilesGiveTheSameAnswer(@TempDir Path dir) throws IOException {
        String[] things = {":a", ":b", ":c", ":d", ":e", ":f", ":g", ":h", "owl:Thing", "_:x", "_:y", "_:l1", "_:l2", "_:l3"};
        String[] predicates = {"rdf:type", "rdf:type", "rdf:type", "rdfs:subClassOf", "rdfs:subClassOf", "rdfs:label", "skos:prefLabel",
                "owl:deprecated", "owl:equivalentClass", "owl:disjointWith", "owl:complementOf", "owl:intersectionOf", "owl:unionOf",
                "owl:oneOf", "owl:disjointUnionOf", "rdfs:domain", "rdfs:range", "owl:someValuesFrom", "owl:onClass", "owl:onProperty",
                "rdfs:subPropertyOf", "owl:inverseOf", "owl:equivalentProperty", "owl:propertyChainAxiom", "owl:hasKey", "owl:members",
                "owl:assertionProperty", "rdf:first", "rdf:rest", "owl:sameAs", "rdfs:seeAlso", "owl:imports", ":a", ":b", ":c", ":d"};
        String[] types = {"owl:Class", "owl:ObjectProperty", "owl:DatatypeProperty", "owl:AnnotationProperty", "owl:NamedIndividual",
                "owl:FunctionalProperty", "owl:AllDisjointClasses", "owl:AllDisjointProperties", ":a", ":b"};
        String[] literals = {"\"x\"", "\"x\"@en", "\"y\"@en", "\"y\"", "\"z\"@fr", "true", "\"1\"", "\"false\"", "\"TRUE\""};
        for (int seed = 0; seed < 60; seed++) {
            var random = new java.util.Random(seed);
            var sb = new StringBuilder(PREFIXES);
            int count = 20 + random.nextInt(120);
            for (int i = 0; i < count; i++) {
                String subject = things[random.nextInt(things.length)];
                String predicate = predicates[random.nextInt(predicates.length)];
                String object;
                if (predicate.equals("rdf:type")) {
                    object = types[random.nextInt(types.length)];
                } else if (random.nextInt(3) == 0) {
                    object = literals[random.nextInt(literals.length)];
                } else if (predicate.equals("rdf:rest") && random.nextInt(4) == 0) {
                    object = "rdf:nil";
                } else {
                    object = things[random.nextInt(things.length)];
                }
                if (subject.equals("owl:Thing") && !predicate.startsWith("rdf")) subject = ":a";
                sb.append(subject).append(' ').append(predicate).append(' ').append(object).append(" .\n");
            }
            assertSame(write(dir, "r" + seed + ".ttl", sb.toString()));
        }
    }
}
