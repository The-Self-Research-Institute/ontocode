package self.research.ontology.owlEditor.service;

import org.apache.jena.graph.Graph;
import org.apache.jena.graph.Node;
import org.apache.jena.rdf.model.Model;
import org.apache.jena.rdf.model.ModelFactory;
import org.apache.jena.rdf.model.Property;
import org.apache.jena.rdf.model.RDFNode;
import org.apache.jena.rdf.model.Resource;
import org.apache.jena.rdf.model.ResourceFactory;
import org.apache.jena.rdf.model.Statement;
import org.apache.jena.riot.out.NodeFmtLib;
import org.apache.jena.shacl.Shapes;
import org.apache.jena.shacl.ValidationReport;
import org.apache.jena.shacl.engine.ShaclPaths;
import org.apache.jena.shacl.engine.ValidationContext;
import org.apache.jena.shacl.validation.VLib;
import org.apache.jena.vocabulary.RDF;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import self.research.ontology.owlEditor.w3c.W3cFiles;
import self.research.ontology.owlEditor.w3c.W3cManifest;
import self.research.ontology.owlEditor.w3c.W3cSuite;

import java.io.IOException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.function.Consumer;

class W3cShaclCoreTest {

    private static final String ROOT_IRI = "https://w3c.github.io/data-shapes/data-shapes-test-suite/tests/";
    private static final String SHT = "http://www.w3.org/ns/shacl-test#";
    private static final Path ROOT = W3cFiles.directory("shacl-core");
    private static final int TESTS = 98;
    private static final Set<String> OPAQUE = Set.of("focusNode", "value", "sourceShape", "sourceConstraint");

    private record Case(String key, String name, Path file, Path data, String dataIri, Path shapes, String shapesIri,
                        Resource report) {
    }

    private static final W3cSuite HEALTH = new W3cSuite("shacl-core", "shacl-core-health", TESTS);
    private static final W3cSuite REPORT = new W3cSuite("shacl-core", "shacl-core-report", TESTS);
    private static final List<Case> CASES = cases();
    private static final List<DynamicTest> HEALTH_TESTS = tests(HEALTH, W3cShaclCoreTest::checkHealthFindings);
    private static final List<DynamicTest> REPORT_TESTS = tests(REPORT, W3cShaclCoreTest::checkFullReport);

    @TestFactory
    List<DynamicTest> healthFindings() {
        return HEALTH_TESTS;
    }

    @TestFactory
    List<DynamicTest> fullValidationReport() {
        return REPORT_TESTS;
    }

    @Test
    void everyTestIsPresentAndEveryListedNameExists() {
        HEALTH.verifyLists();
        REPORT.verifyLists();
    }

    @AfterAll
    static void writeCounts() throws IOException {
        HEALTH.writeCounts();
        REPORT.writeCounts();
    }

    private static List<DynamicTest> tests(W3cSuite suite, Consumer<Case> check) {
        return CASES.stream().map(test -> suite.test(test.key(), test.name(), test.file(), () -> check.accept(test)))
                .toList();
    }

    private static List<Case> cases() {
        List<Case> cases = new ArrayList<>();
        collect(ROOT_IRI + "core/manifest.ttl", cases);
        return cases;
    }

    private static void collect(String iri, List<Case> cases) {
        Path file = W3cManifest.file(ROOT, ROOT_IRI, iri);
        Model model = W3cManifest.model(file, iri);
        Resource manifest = model.getResource(iri);
        manifest.listProperties(W3cManifest.mf("include")).mapWith(row -> row.getResource().getURI()).toList()
                .stream().sorted().forEach(included -> collect(included, cases));
        Statement entries = manifest.getProperty(W3cManifest.mf("entries"));
        if (entries == null) {
            return;
        }
        for (RDFNode entry : entries.getList().asJavaList()) {
            Resource test = entry.asResource();
            Resource action = test.getPropertyResourceValue(W3cManifest.mf("action"));
            String data = action.getPropertyResourceValue(property(SHT, "dataGraph")).getURI();
            String shapes = action.getPropertyResourceValue(property(SHT, "shapesGraph")).getURI();
            String name = test.getURI().substring(test.getURI().lastIndexOf('/') + 1);
            String folder = iri.substring((ROOT_IRI + "core/").length(), iri.lastIndexOf('/'));
            cases.add(new Case(folder + "/" + name, name, file, W3cManifest.file(ROOT, ROOT_IRI, data), data,
                    W3cManifest.file(ROOT, ROOT_IRI, shapes), shapes,
                    test.getPropertyResourceValue(W3cManifest.mf("result"))));
        }
    }

    private static void checkHealthFindings(Case test) {
        var result = new HealthShaclTrial(true).inspect(null, test.data(), HealthScanOptions.all(),
                W3cFiles.text(test.shapes()));
        if (!"COMPLETE".equals(result.check().status())) {
            throw new W3cSuite.Mismatch("check did not complete: " + result.check().status() + " " + result.check().reason());
        }
        boolean conforms = test.report().getProperty(sh("conforms")).getBoolean();
        if (conforms != result.findings().isEmpty()) {
            throw new W3cSuite.Mismatch("expected conforms=" + conforms + " but got " + result.findings());
        }
        List<String> expected = test.report().listProperties(sh("result"))
                .mapWith(row -> expectedFinding(row.getResource())).toList().stream().sorted().toList();
        List<String> actual = result.findings().stream().map(W3cShaclCoreTest::finding).sorted().toList();
        if (!expected.equals(actual)) {
            throw new W3cSuite.Mismatch("findings differ, expected " + expected + " but got " + actual);
        }
    }

    private static String finding(HealthReportService.Issue issue) {
        var shacl = issue.shacl();
        return String.join(" | ", issue.severity().name(), String.valueOf(issue.navigationTarget().entityIri()),
                String.valueOf(shacl.shapeIri()), String.valueOf(shacl.path()),
                String.valueOf(shacl.value()), shacl.constraint());
    }

    private static String expectedFinding(Resource result) {
        Resource path = result.getPropertyResourceValue(sh("resultPath"));
        Statement value = result.getProperty(sh("value"));
        String severity = switch (result.getPropertyResourceValue(sh("resultSeverity")).getLocalName()) {
            case "Info" -> "INFO";
            case "Warning" -> "WARNING";
            default -> "ERROR";
        };
        return String.join(" | ", severity, iri(result.getProperty(sh("focusNode"))),
                iri(result.getProperty(sh("sourceShape"))),
                path == null ? "null" : ShaclPaths.parsePath(result.getModel().getGraph(), path.asNode()).toString(),
                value == null || value.getObject().isAnon() ? "null" : NodeFmtLib.strNT(value.getObject().asNode()),
                result.getPropertyResourceValue(sh("sourceConstraintComponent")).getLocalName());
    }

    private static String iri(Statement row) {
        return row.getObject().isURIResource() ? row.getResource().getURI() : "null";
    }

    private static void checkFullReport(Case test) {
        Graph data = W3cManifest.model(test.data(), test.dataIri()).getGraph();
        Shapes shapes = Shapes.parse(W3cManifest.model(test.shapes(), test.shapesIri()).getGraph());
        var builder = ValidationReport.create();
        for (var shape : shapes.getTargetShapes()) {
            for (Node focus : VLib.focusNodes(data, shape)) {
                var context = ValidationContext.create(shapes, data);
                VLib.validateShape(context, data, shape, focus);
                context.generateReport().getEntries().forEach(builder::addReportEntry);
            }
        }
        Model expected = reportOnly(test.report());
        boolean messages = expected.contains(null, sh("resultMessage"));
        Model actual = reportOnly(builder.build().getResource());
        if (!messages) {
            actual.removeAll(null, sh("resultMessage"), null);
        }
        if (!expected.isIsomorphicWith(actual)) {
            throw new W3cSuite.Mismatch("reports differ, missing " + expected.difference(actual).listStatements().toList()
                    + " extra " + actual.difference(expected).listStatements().toList());
        }
    }

    private static Model reportOnly(Resource report) {
        Model copy = ModelFactory.createDefaultModel();
        copy(report, copy);
        return copy;
    }

    private static void copy(Resource node, Model target) {
        if (target.contains(node, null)) {
            return;
        }
        List<Statement> rows = node.listProperties().toList();
        target.add(rows);
        for (Statement row : rows) {
            boolean opaque = row.getPredicate().getNameSpace().equals(HealthShaclTrial.SH)
                    && OPAQUE.contains(row.getPredicate().getLocalName());
            if (row.getObject().isAnon() && !opaque && !row.getPredicate().equals(RDF.type)) {
                copy(row.getResource(), target);
            }
        }
    }

    private static Property sh(String name) {
        return property(HealthShaclTrial.SH, name);
    }

    private static Property property(String namespace, String name) {
        return ResourceFactory.createProperty(namespace, name);
    }
}
