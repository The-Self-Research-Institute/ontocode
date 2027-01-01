package self.research.ontology.owlEditor.service;

import org.apache.jena.rdf.model.Model;
import org.apache.jena.rdf.model.ModelFactory;
import org.apache.jena.riot.Lang;
import org.apache.jena.riot.RDFParser;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import self.research.ontology.owlEditor.util.OWLFormatConverter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.*;

class HealthShaclUnitRulesTest {
    private static final String NS = "http://example.org/vitals#";
    private static final String HAS_UNIT = NS + "hasUnit";
    private static final String HAS_VALUE = NS + "hasNumericValue";
    private static final String XSD_DECIMAL = "http://www.w3.org/2001/XMLSchema#decimal";
    private static final List<String> BAD = List.of("bp_kpa", "hrv_tbd", "hrv_nounit", "bp_two_units",
            "bp_no_value", "bp_text_value", "hrv_bogus_unit", "hrv_kpa");

    @TempDir
    Path dir;

    private String owl;
    private final HealthShaclTrial trial = new HealthShaclTrial(true);

    @BeforeEach
    void readFixture() throws IOException {
        try (var stream = HealthShaclUnitRulesTest.class.getResourceAsStream("/shacl/vitals-unit-rules.owl")) {
            owl = new String(stream.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    @Test
    void theFileGivesExactlyTheExpectedFindings() throws IOException {
        var result = inspect(owl);
        assertEquals("COMPLETE", result.check().status());
        assertNull(result.check().reason());
        assertEquals(11, result.findings().size());
        assertEquals(Map.of("bp_kpa", 1L, "hrv_tbd", 2L, "hrv_nounit", 1L, "bp_two_units", 2L, "bp_no_value", 1L,
                "bp_text_value", 1L, "hrv_bogus_unit", 2L, "hrv_kpa", 1L), perEntity(result));
        assertEquals(10, count(result, HealthReportService.Severity.ERROR));
        assertEquals(1, count(result, HealthReportService.Severity.WARNING));
        assertEquals(11, result.findings().stream().map(HealthReportService.Issue::id).distinct().count());
    }

    @Test
    void theFileThatFailedOnDevGivesTheSameFindingsAfterTheImportCleanUp() throws IOException {
        String atPrefix = owl.replaceAll("PREFIX (\\w+): <([^>]+)>", "@prefix $1: <$2> .");
        assertTrue(atPrefix.contains("@prefix sh:"));
        Path file = dir.resolve("import-" + System.nanoTime() + ".owl");
        Files.writeString(file, atPrefix);

        OWLFormatConverter.sanitizeFileOnDisk(file, false, RDFFormat.RDFXML);

        var result = trial.inspect(null, file, options(1_000));
        assertEquals("COMPLETE", result.check().status());
        assertNull(result.check().reason());
        assertEquals(11, result.findings().size());
        assertEquals(perEntity(inspect(owl)), perEntity(result));
    }

    @Test
    void correctObservationsAndRulesThatDoNotApplyProduceNothing() throws IOException {
        var names = perEntity(inspect(owl)).keySet();
        assertFalse(names.contains("bp_ok"));
        assertFalse(names.contains("hrv_ok"));
        assertFalse(names.contains("base_obs_kpa"));
    }

    @Test
    void eachWrongUnitNamesTheRuleTheEntityAndTheValue() throws IOException {
        var result = inspect(owl);
        var kpa = only(result, "bp_kpa");
        assertEquals("InConstraintComponent", kpa.shacl().constraint());
        assertEquals("http://example.org/vitals/shapes#BloodPressureUnit", kpa.shacl().shapeIri());
        assertEquals(HealthReportService.Severity.ERROR, kpa.severity());
        assertEquals("Blood pressure must be recorded in mmHg", kpa.message());
        assertTrue(kpa.shacl().value().contains("kPa"));
        assertTrue(kpa.shacl().path().contains("hasUnit"));
        assertEquals("ENTITY", kpa.navigationTarget().type());
        assertEquals("INDIVIDUAL", kpa.navigationTarget().entityType());
        assertEquals("bp in kPa (wrong unit)", kpa.navigationTarget().entityLabel());
        assertEquals("InConstraintComponent", only(result, "hrv_kpa").shacl().constraint());
    }

    @Test
    void aPlaceholderUnitIsAWarningAndTheWrongUnitIsAnErrorOnTheSameObservation() throws IOException {
        var findings = entity(inspect(owl), "hrv_tbd");
        var byConstraint = findings.stream().collect(Collectors.toMap(f -> f.shacl().constraint(), f -> f));
        assertEquals(Set.of("InConstraintComponent", "NotConstraintComponent"), byConstraint.keySet());
        assertEquals(HealthReportService.Severity.ERROR, byConstraint.get("InConstraintComponent").severity());
        assertEquals(HealthReportService.Severity.WARNING, byConstraint.get("NotConstraintComponent").severity());
        assertEquals("The unit is still a placeholder", byConstraint.get("NotConstraintComponent").message());
    }

    @Test
    void missingTooManyAndWrongTypeAreEachReportedByTheRightConstraint() throws IOException {
        var result = inspect(owl);
        assertEquals("MinCountConstraintComponent", only(result, "hrv_nounit").shacl().constraint());
        assertTrue(only(result, "hrv_nounit").shacl().path().contains("hasUnit"));
        assertEquals("MinCountConstraintComponent", only(result, "bp_no_value").shacl().constraint());
        assertTrue(only(result, "bp_no_value").shacl().path().contains("hasNumericValue"));
        assertEquals("DatatypeConstraintComponent", only(result, "bp_text_value").shacl().constraint());
        assertEquals(Set.of("MaxCountConstraintComponent", "InConstraintComponent"), constraints(result, "bp_two_units"));
        assertEquals(Set.of("ClassConstraintComponent", "InConstraintComponent"), constraints(result, "hrv_bogus_unit"));
    }

    @Test
    void theSameFileGivesTheSameIdsEveryTime() throws IOException {
        var first = inspect(owl).findings().stream().map(HealthReportService.Issue::id).sorted().toList();
        var second = inspect(owl).findings().stream().map(HealthReportService.Issue::id).sorted().toList();
        assertEquals(first, second);
    }

    @Test
    void fixingOneObservationRemovesOnlyItsFindings() throws IOException {
        var model = load(owl);
        setUnit(model, "bp_kpa", "mmHg");
        var result = validate(model, shapes(model));
        assertEquals("COMPLETE", result.check().status());
        assertEquals(10, result.findings().size());
        assertFalse(perEntity(result).containsKey("bp_kpa"));
        assertEquals(2L, perEntity(result).get("hrv_tbd"));
    }

    @Test
    void fixingEveryObservationLeavesNoFindings() throws IOException {
        var model = load(owl);
        for (String name : BAD) {
            String unit = name.startsWith("bp") ? "mmHg" : "ms";
            setUnit(model, name, unit);
            model.removeAll(model.createResource(NS + name), model.createProperty(HAS_VALUE), null);
            model.add(model.createResource(NS + name), model.createProperty(HAS_VALUE),
                    model.createTypedLiteral("120", XSD_DECIMAL));
        }
        var result = validate(model, shapes(model));
        assertEquals("COMPLETE", result.check().status());
        assertEquals(List.of(), result.findings());
    }

    @Test
    void allowingKpaInTheShapesRemovesOnlyTheFindingsThatDependedOnIt() throws IOException {
        var model = load(owl);
        var relaxed = shapes(model).replace("sh:in ( ex:mmHg )", "sh:in ( ex:mmHg ex:kPa )");
        var result = validate(model, relaxed);
        assertEquals(9, result.findings().size());
        assertFalse(perEntity(result).containsKey("bp_kpa"));
        assertEquals(Set.of("MaxCountConstraintComponent"), constraints(result, "bp_two_units"));
    }

    @Test
    void aTypoInTheTargetClassSilentlyChecksNothing() throws IOException {
        var model = load(owl);
        var typo = shapes(model).replace("ex:BloodPressureObservation", "ex:BloodPresureObservation");
        var result = validate(model, typo);
        assertEquals("COMPLETE", result.check().status());
        assertFalse(constraints(result, "bp_kpa").contains("InConstraintComponent"));
        assertEquals(0L, perEntity(result).getOrDefault("bp_kpa", 0L));
    }

    @Test
    void anEmptyGraphAndEmptyShapesAreCleanNotFailed() {
        var empty = ModelFactory.createDefaultModel().getGraph();
        var result = HealthShaclTrial.validate(shapesText(), empty, deadline(), 1_000);
        assertEquals("COMPLETE", result.check().status());
        assertTrue(result.findings().isEmpty());
        var none = HealthShaclTrial.validate("", load(owl).getGraph(), deadline(), 1_000);
        assertEquals("COMPLETE", none.check().status());
        assertTrue(none.findings().isEmpty());
    }

    @Test
    void shapeFeaturesThatCanRunCodeOrQueriesAreRefused() {
        var data = load(owl).getGraph();
        for (String feature : List.of("sparql", "select", "ask", "target", "rule", "js", "validator", "function", "expression")) {
            String text = "@prefix sh: <http://www.w3.org/ns/shacl#> . <urn:s:S> sh:" + feature + " \"x\" .";
            var result = HealthShaclTrial.validate(text, data, deadline(), 1_000);
            assertEquals("FAILED", result.check().status(), feature);
            assertEquals("SHAPES_UNSUPPORTED", result.check().reason(), feature);
        }
        var imports = "<urn:s:S> <http://www.w3.org/2002/07/owl#imports> <urn:s:Other> .";
        assertEquals("SHAPES_UNSUPPORTED", HealthShaclTrial.validate(imports, data, deadline(), 1_000).check().reason());
    }

    @Test
    void brokenOversizedAndOverlargeShapesFailWithAReason() {
        var data = load(owl).getGraph();
        assertEquals("SHAPES_INVALID", HealthShaclTrial.validate("this is not turtle", data, deadline(), 1_000).check().reason());
        assertEquals("SHAPES_LIMIT", HealthShaclTrial.validate("# " + "x".repeat(HealthShaclTrial.SHAPE_CHARS), data, deadline(), 1_000).check().reason());
        String many = "@prefix sh: <http://www.w3.org/ns/shacl#> .\n" + IntStream.range(0, 5_001)
                .mapToObj(i -> "<a:" + i + "> a sh:NodeShape .").collect(Collectors.joining("\n"));
        assertEquals("SHAPES_LIMIT", HealthShaclTrial.validate(many, data, deadline(), 1_000).check().reason());
    }

    @Test
    void rulesWithExactlyTheMostStatementsAreChecked() {
        var data = load(owl).getGraph();
        String most = "@prefix sh: <http://www.w3.org/ns/shacl#> .\n" + IntStream.range(0, 5_000)
                .mapToObj(i -> "<a:" + i + "> a sh:NodeShape .").collect(Collectors.joining("\n"));
        assertEquals("COMPLETE", HealthShaclTrial.validate(most, data, deadline(), 1_000).check().status());
    }

    @Test
    void aSmallerServerKeepsASmallerLimit() {
        String rules = "@prefix sh: <http://www.w3.org/ns/shacl#> .\n" + IntStream.range(0, 2_001)
                .mapToObj(i -> "<urn:s:S" + i + "> a sh:NodeShape .").collect(Collectors.joining("\n"));
        Limit.install(Limit.resolve(Limit.Profile.SMALL, java.util.Map.of()));
        try {
            assertEquals("SHAPES_LIMIT", HealthShapeSaveCheck.inspect(rules).reason());
        } finally {
            Limit.install(Limit.resolve(Limit.Profile.STANDARD, java.util.Map.of()));
        }
        assertEquals(null, HealthShapeSaveCheck.inspect(rules));
    }

    @Test
    void tooManyFindingsAndAnExpiredClockFailOutRatherThanShowingPartResults() {
        var data = load(owl).getGraph();
        var tooMany = HealthShaclTrial.validate(shapesText(), data, deadline(), 3);
        assertEquals("FAILED", tooMany.check().status());
        assertEquals("TOO_MANY", tooMany.check().reason());
        assertTrue(tooMany.findings().isEmpty());
        var late = HealthShaclTrial.validate(shapesText(), data, System.nanoTime() - 1, 1_000);
        assertEquals("NOT_RUN", late.check().status());
        assertEquals(HealthScanOptions.TIME_LIMIT, late.check().reason());
        assertTrue(late.findings().isEmpty());
    }

    @Test
    void unnamedPropertyShapesStillFindProblemsAndAreIdentifiedByTheirContent() {
        String text = """
                @prefix sh: <http://www.w3.org/ns/shacl#> .
                @prefix ex: <http://example.org/vitals#> .
                <urn:s:Bp> a sh:NodeShape ; sh:targetClass ex:BloodPressureObservation ;
                    sh:property [ sh:path ex:hasUnit ; sh:in ( ex:mmHg ) ] .
                """;
        var result = HealthShaclTrial.validate(text, load(owl).getGraph(), deadline(), 1_000);
        assertEquals("COMPLETE", result.check().status());
        assertNull(result.check().reason());
        assertEquals(2, result.findings().size());
        assertEquals(2, result.findings().stream().map(HealthReportService.Issue::id).distinct().count());
    }

    @Test
    void aFileWithoutShapesIsSkippedNotFailed() throws IOException {
        var result = inspect(owl.replaceAll("(?s)<health:shacl-shapes.*?</health:shacl-shapes>", ""));
        assertEquals("SKIPPED", result.check().status());
        assertEquals("NO_SHAPES", result.check().reason());
        assertTrue(result.findings().isEmpty());
    }

    @Test
    void shapesOnSomethingOtherThanTheOntologyAreIgnored() throws IOException {
        var moved = owl.replaceAll("(?s)(<health:shacl-shapes.*?</health:shacl-shapes>)", "")
                .replace("<rdfs:label>Observation</rdfs:label>", "<rdfs:label>Observation</rdfs:label>"
                        + "<health:shacl-shapes>x</health:shacl-shapes>");
        var result = inspect(moved);
        assertEquals("SKIPPED", result.check().status());
        assertEquals("NO_SHAPES", result.check().reason());
    }

    @Test
    void twoShapeAnnotationsOrOneThatIsNotTextFailAsInvalid() throws IOException {
        var two = owl.replace("</owl:Ontology>", "<health:shacl-shapes><![CDATA[@prefix a: <urn:a:> .]]></health:shacl-shapes></owl:Ontology>");
        assertEquals("SHAPES_INVALID", inspect(two).check().reason());
        var notText = owl.replaceAll("(?s)<health:shacl-shapes.*?</health:shacl-shapes>",
                "<health:shacl-shapes rdf:resource=\"http://example.org/x\"/>");
        assertEquals("FAILED", inspect(notText).check().status());
        assertEquals("SHAPES_INVALID", inspect(notText).check().reason());
    }

    @Test
    void anUnreadableOrOversizedFileFailsWithAReason() throws IOException {
        var broken = inspect("this is not an ontology");
        assertEquals("UNAVAILABLE", broken.check().status());
        assertEquals("SHACL_DATA_UNAVAILABLE", broken.check().reason());
        Path big = dir.resolve("big.owl");
        Files.write(big, new byte[4 * 1024 * 1024 + 10]);
        var tooBig = trial.inspect(null, big, options(1_000));
        assertEquals("FAILED", tooBig.check().status());
        assertEquals("SHACL_DATA_LIMIT", tooBig.check().reason());
    }

    @Test
    void moreThanTwentyThousandStatementsFailsWithAReason() throws IOException {
        Path rows = dir.resolve("rows.ttl");
        var text = IntStream.range(0, 20_001).mapToObj(i -> "<urn:a:s" + i + "> <urn:a:p> <urn:a:o> .")
                .collect(Collectors.joining("\n"));
        Files.writeString(rows, text);
        var result = trial.inspect(null, rows, options(1_000));
        assertEquals("FAILED", result.check().status());
        assertEquals("SHACL_DATA_LIMIT", result.check().reason());
    }

    @Test
    void aPlainIndividualWithoutADeclarationIsReportedButCannotBeOpened() {
        var data = ModelFactory.createDefaultModel();
        data.add(data.createResource(NS + "loose"), data.createProperty("http://www.w3.org/1999/02/22-rdf-syntax-ns#type"),
                data.createResource(NS + "BloodPressureObservation"));
        data.add(data.createResource(NS + "loose"), data.createProperty(HAS_UNIT), data.createResource(NS + "kPa"));
        var result = HealthShaclTrial.validate(shapesText(), data.getGraph(), deadline(), 1_000);
        assertFalse(result.findings().isEmpty());
        assertTrue(result.findings().stream().allMatch(f -> "NONE".equals(f.navigationTarget().type())));
    }

    private HealthShaclTrial.TrialResult inspect(String text) throws IOException {
        Path file = dir.resolve("case-" + System.nanoTime() + ".owl");
        Files.writeString(file, text);
        return trial.inspect(null, file, options(1_000));
    }

    private static HealthScanOptions options(int maxIssues) {
        return new HealthScanOptions(Set.of(HealthShaclTrial.CODE), deadline(), maxIssues, 1_000,
                HealthScanOptions.QUIET, () -> false);
    }

    private HealthShaclTrial.TrialResult validate(Model model, String shapes) {
        return HealthShaclTrial.validate(shapes, model.getGraph(), deadline(), 1_000);
    }

    private String shapesText() {
        return shapes(load(owl));
    }

    private static String shapes(Model model) {
        return model.listObjectsOfProperty(model.createProperty(HealthShaclTrial.SHAPES_PROPERTY)).next().asLiteral().getString();
    }

    private static Model load(String text) {
        var model = ModelFactory.createDefaultModel();
        RDFParser.fromString(text, Lang.RDFXML).parse(model);
        return model;
    }

    private static void setUnit(Model model, String name, String unit) {
        var subject = model.createResource(NS + name);
        model.removeAll(subject, model.createProperty(HAS_UNIT), null);
        model.add(subject, model.createProperty(HAS_UNIT), model.createResource(NS + unit));
    }

    private static Map<String, Long> perEntity(HealthShaclTrial.TrialResult result) {
        return result.findings().stream().collect(Collectors.groupingBy(f -> shortName(f), TreeMap::new, Collectors.counting()));
    }

    private static List<HealthReportService.Issue> entity(HealthShaclTrial.TrialResult result, String name) {
        return result.findings().stream().filter(f -> name.equals(shortName(f))).toList();
    }

    private static HealthReportService.Issue only(HealthShaclTrial.TrialResult result, String name) {
        var found = entity(result, name);
        assertEquals(1, found.size(), name);
        return found.getFirst();
    }

    private static Set<String> constraints(HealthShaclTrial.TrialResult result, String name) {
        return entity(result, name).stream().map(f -> f.shacl().constraint()).collect(Collectors.toSet());
    }

    private static long count(HealthShaclTrial.TrialResult result, HealthReportService.Severity severity) {
        return result.findings().stream().filter(f -> f.severity() == severity).count();
    }

    private static String shortName(HealthReportService.Issue issue) {
        String iri = issue.navigationTarget().entityIri();
        return iri == null ? "?" : iri.substring(iri.lastIndexOf('#') + 1);
    }

    private static long deadline() {
        return System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
    }
}
