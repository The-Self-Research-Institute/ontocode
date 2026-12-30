package self.research.ontology.owlEditor.service;

import org.apache.jena.graph.Graph;
import org.apache.jena.graph.Node;
import org.apache.jena.graph.NodeFactory;
import org.apache.jena.graph.Triple;
import org.apache.jena.rdf.model.ModelFactory;
import org.apache.jena.riot.Lang;
import org.apache.jena.riot.RDFParser;
import org.apache.jena.riot.out.NodeFmtLib;
import org.apache.jena.riot.system.ErrorHandlerFactory;
import org.apache.jena.riot.system.StreamRDFBase;
import org.apache.jena.shacl.engine.ValidationContext;
import org.apache.jena.shacl.validation.ReportEntry;
import org.apache.jena.shacl.validation.VLib;
import org.apache.jena.sparql.path.P_Link;
import org.eclipse.rdf4j.model.*;
import org.eclipse.rdf4j.model.impl.SimpleValueFactory;
import org.eclipse.rdf4j.query.impl.SimpleDataset;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.rio.Rio;
import org.eclipse.rdf4j.rio.helpers.AbstractRDFHandler;
import org.springframework.stereotype.Component;
import self.research.ontology.common.owl.InvalidEscapeException;
import self.research.ontology.common.owl.SafeRdfParsing;
import self.research.ontology.owlEditor.service.HealthReportService.*;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.UUID;

@Component
class HealthShaclTrial {
    static final String SHAPES_PROPERTY = "urn:ontocode:health:shacl-shapes";
    static final String SH = "http://www.w3.org/ns/shacl#";
    private static final String RDF_TYPE = "http://www.w3.org/1999/02/22-rdf-syntax-ns#type";
    private static final String OWL = "http://www.w3.org/2002/07/owl#";
    private static final String RDFS_LABEL = "http://www.w3.org/2000/01/rdf-schema#label";
    private static final String OWL_IMPORTS = OWL + "imports";
    static final int DATA_ROWS = 20_000;
    private static final int DATA_BYTES = 4 * 1024 * 1024;
    static final int SHAPE_CHARS = 131_072;
    private static final int UNMATCHED_SHOWN = 10;
    static final String CODE = "SHACL_SHAPES";
    private static final List<String> EXCLUDED = List.of("sparql", "select", "ask", "js", "jsFunctionName",
            "jsLibrary", "jsLibraryURL", "rule", "target", "nodeValidator", "propertyValidator", "validator",
            "function", "expression");
    private final boolean enabled;

    HealthShaclTrial(@org.springframework.beans.factory.annotation.Value("${ontocode.health.shacl-trial:true}") boolean enabled) {
        this.enabled = enabled;
    }

    boolean enabled() { return enabled; }

    TrialResult inspect(HealthReportGraphs.ReadScope scope, Path file, HealthScanOptions options) {
        return inspect(scope, file, options, null);
    }

    TrialResult inspect(HealthReportGraphs.ReadScope scope, Path file, HealthScanOptions options, String rulesOverride) {
        return read(scope, file, options, rulesOverride,
                (shapes, data) -> validate(shapes, data, options.deadlineNanos(), options.maxIssues()),
                check -> new TrialResult(check, List.of()));
    }

    HealthShaclReport.Outcome report(HealthReportGraphs.ReadScope scope, Path file, HealthScanOptions options, String rulesOverride) {
        return read(scope, file, options, rulesOverride,
                (shapes, data) -> HealthShaclReport.build(shapes, data, options.deadlineNanos(), options.maxIssues()),
                check -> new HealthShaclReport.Outcome(check, null));
    }

    static <T> T read(HealthReportGraphs.ReadScope scope, Path file, HealthScanOptions options, String rulesOverride,
                              java.util.function.BiFunction<String, Graph, T> use, java.util.function.Function<CheckResult, T> none) {
        long deadline = options.deadlineNanos();
        Graph data = ModelFactory.createDefaultModel().getGraph();
        try {
            String shapes;
            if (file == null) {
                shapes = readShapes(scope);
                if (shapes == null) return none.apply(check("SKIPPED", "NO_SHAPES"));
                loadGraph(scope, data, deadline);
            } else {
                loadFile(file, data, deadline);
                shapes = rulesOverride == null ? localShapes(data) : rulesOverride.isBlank() ? null : rulesOverride;
                if (shapes == null) return none.apply(check("SKIPPED", "NO_SHAPES"));
            }
            return use.apply(shapes, data);
        } catch (TrialLimit e) {
            return none.apply(stopped(e));
        } catch (InvalidEscapeException e) {
            return none.apply(check("UNAVAILABLE", HealthStreamScan.brokenEscape(e)));
        } catch (RuntimeException | java.io.IOException e) {
            return none.apply(check("UNAVAILABLE", "SHACL_DATA_UNAVAILABLE"));
        } finally {
            data.close();
        }
    }

    static Graph parseShapes(String text) {
        Graph shapes = ModelFactory.createDefaultModel().getGraph();
        int most = Limit.HEALTH_MAX_RULE_STATEMENTS.value();
        try {
            RDFParser.create().fromString(text).lang(Lang.TURTLE)
                    .errorHandler(ErrorHandlerFactory.errorHandlerNoLogging).parse(new StreamRDFBase() {
                @Override public void triple(Triple triple) {
                    String predicate = triple.getPredicate().getURI();
                    if (predicate.equals(OWL_IMPORTS)) {
                        if (isShaclVocabulary(triple.getObject())) return;
                        throw new TrialLimit("SHAPES_UNSUPPORTED", "owl:imports");
                    }
                    if (predicate.startsWith(SH) && EXCLUDED.contains(predicate.substring(SH.length()))) {
                        throw new TrialLimit("SHAPES_UNSUPPORTED", "sh:" + predicate.substring(SH.length()));
                    }
                    if (shapes.size() >= most) throw new TrialLimit("SHAPES_LIMIT");
                    shapes.add(triple);
                }
            });
            HealthTextPatterns.check(shapes);
            return shapes;
        } catch (RuntimeException | StackOverflowError e) {
            shapes.close();
            throw e;
        }
    }

    private static boolean isShaclVocabulary(Node imported) {
        return imported.isURI() && (imported.getURI().equals(SH) || (imported.getURI() + "#").equals(SH));
    }

    static TrialResult validate(String text, Graph data, long deadline, int maxIssues) {
        return validate(text, data, deadline, maxIssues, focus -> true);
    }

    static TrialResult validate(String text, Graph data, long deadline, int maxIssues, java.util.function.Predicate<Node> wanted) {
        if (text.length() > SHAPE_CHARS) return outcome("FAILED", "SHAPES_LIMIT");
        Graph shapes = null;
        try {
            shapes = parseShapes(text);
            var parsed = HealthTextPatterns.parse(shapes, deadline);
            var findings = new java.util.ArrayList<Issue>();
            var unmatched = new java.util.LinkedHashSet<String>();
            boolean unstable = false;
            for (var shape : parsed.getTargetShapes()) {
                boolean matched = false;
                for (Node focus : VLib.focusNodes(data, shape)) {
                    if (!wanted.test(focus)) continue;
                    matched = true;
                    checkTime(deadline);
                    var focusContext = ValidationContext.create(parsed, data, event -> checkTime(deadline));
                    VLib.validateShape(focusContext, data, shape, focus);
                    for (ReportEntry entry : focusContext.generateReport().getEntries()) {
                        checkTime(deadline);
                        if (findings.size() >= maxIssues) return outcome("FAILED", "TOO_MANY");
                        Found found = issue(entry, shapes, data);
                        if (!found.verified()) unstable = true;
                        findings.add(found.issue());
                    }
                }
                if (!matched && !shape.deactivated()) unmatched.add(HealthShapeNames.name(shapes, shape.getShapeNode()));
            }
            return new TrialResult(new CheckResult(CODE, "COMPLETE", unstable ? "SHACL_IDENTITY_UNVERIFIED" : null, null,
                    HealthShapeNames.capped(unmatched, UNMATCHED_SHOWN)), findings.stream().distinct().toList());
        } catch (TrialLimit e) {
            return new TrialResult(stopped(e), List.of());
        } catch (RuntimeException | StackOverflowError e) {
            return outcome("FAILED", "SHAPES_INVALID");
        } finally {
            if (shapes != null) shapes.close();
        }
    }

    private static String readShapes(HealthReportGraphs.ReadScope scope) {
        String text = "SELECT ?shape WHERE { ?ontology a <" + OWL + "Ontology> ; <" + SHAPES_PROPERTY
                + "> ?shape } LIMIT 2";
        try (var conn = scope.repository().getConnection()) {
            var query = conn.prepareTupleQuery(text);
            query.setDataset(scope(scope.graphs()));
            query.setIncludeInferred(false);
            query.setMaxExecutionTime(3);
            try (var rows = query.evaluate()) {
                if (!rows.hasNext()) return null;
                Value value = rows.next().getValue("shape");
                if (rows.hasNext() || !(value instanceof Literal)) throw new TrialLimit("SHAPES_INVALID");
                return value.stringValue();
            }
        }
    }

    private static String localShapes(Graph data) {
        var found = data.find(Node.ANY, NodeFactory.createURI(SHAPES_PROPERTY), Node.ANY);
        try {
            String text = null;
            while (found.hasNext()) {
                var next = found.next();
                if (!data.contains(next.getSubject(), NodeFactory.createURI(RDF_TYPE), NodeFactory.createURI(OWL + "Ontology"))) continue;
                if (text != null || !next.getObject().isLiteral()) throw new TrialLimit("SHAPES_INVALID");
                text = next.getObject().getLiteralLexicalForm();
            }
            return text;
        } finally {
            found.close();
        }
    }

    private static void loadGraph(HealthReportGraphs.ReadScope scope, Graph data, long deadline) {
        try (var conn = scope.repository().getConnection()) {
            var query = conn.prepareGraphQuery("CONSTRUCT { ?s ?p ?o } WHERE { ?s ?p ?o } LIMIT " + (DATA_ROWS + 1));
            query.setDataset(scope(scope.graphs()));
            query.setIncludeInferred(false);
            query.setMaxExecutionTime(3);
            try (var rows = query.evaluate()) {
                int bytes = 0;
                while (rows.hasNext()) {
                    checkTime(deadline);
                    var row = rows.next();
                    bytes += row.getSubject().stringValue().length() + row.getPredicate().stringValue().length()
                            + row.getObject().stringValue().length() + 32;
                    if (data.size() >= DATA_ROWS || bytes > DATA_BYTES) throw new TrialLimit("SHACL_DATA_LIMIT");
                    add(data, row);
                }
            }
        }
    }

    static void loadFile(Path file, Graph data, long deadline) throws java.io.IOException {
        RDFFormat format = Rio.getParserFormatForFileName(file.getFileName().toString()).orElse(RDFFormat.RDFXML);
        if (!List.of(RDFFormat.RDFXML, RDFFormat.TURTLE, RDFFormat.NTRIPLES).contains(format)) {
            throw new TrialLimit("SHACL_DATA_FORMAT");
        }
        try (var stream = Files.newInputStream(file)) {
            byte[] bytes = stream.readNBytes(DATA_BYTES + 1);
            if (bytes.length > DATA_BYTES) throw new TrialLimit("SHACL_DATA_LIMIT");
            var parser = SafeRdfParsing.checked(format);
            parser.setRDFHandler(new AbstractRDFHandler() {
                private int count;
                @Override public void handleStatement(Statement statement) {
                    checkTime(deadline);
                    if (++count > DATA_ROWS) throw new TrialLimit("SHACL_DATA_LIMIT");
                    add(data, statement);
                }
            });
            parser.parse(new ByteArrayInputStream(bytes), file.toUri().toString());
        }
    }

    private static SimpleDataset scope(List<String> graphs) {
        var scope = new SimpleDataset();
        graphs.forEach(uri -> scope.addDefaultGraph(SimpleValueFactory.getInstance().createIRI(uri)));
        return scope;
    }

    private static void add(Graph graph, Statement row) {
        graph.add(Triple.create(node(row.getSubject()), node(row.getPredicate()), node(row.getObject())));
    }

    private static Node node(Value value) {
        if (value instanceof IRI iri) return NodeFactory.createURI(iri.stringValue());
        if (value instanceof BNode blank) return NodeFactory.createBlankNode(blank.getID());
        if (value instanceof Literal literal) {
            if (literal.getLanguage().isPresent()) {
                return NodeFactory.createLiteralLang(literal.getLabel(), literal.getLanguage().get());
            }
            return NodeFactory.createLiteralDT(literal.getLabel(),
                    org.apache.jena.datatypes.TypeMapper.getInstance().getSafeTypeByName(literal.getDatatype().stringValue()));
        }
        throw new TrialLimit("SHACL_DATA_FORMAT");
    }

    private record Found(Issue issue, boolean verified) { }

    private static Found issue(ReportEntry entry, Graph shapes, Graph data) {
        Node source = entry.source(), focus = entry.focusNode();
        String shape = source != null && source.isURI() ? source.getURI() : null;
        String label = source == null ? null : label(shapes, source);
        String path = entry.resultPath() == null ? null : limited(entry.resultPath().toString());
        String value = entry.value() == null || entry.value().isBlank() ? null : limited(NodeFmtLib.strNT(entry.value()));
        String constraint = entry.sourceConstraintComponent() != null && entry.sourceConstraintComponent().isURI()
                ? entry.sourceConstraintComponent().getLocalName() : "Constraint";
        String type = entityType(data, focus);
        Target target = type != null ? new Target("ENTITY", focus.getURI(), type, label(data, focus), null)
                : focus.isURI() ? new Target("NONE", focus.getURI(), null, label(data, focus), null)
                : new Target("NONE", null, null, null, null);
        String sourceKey = ShaclNodeKeys.of(shapes, source), focusKey = ShaclNodeKeys.of(data, focus),
                valueKey = ShaclNodeKeys.of(data, entry.value());
        boolean verified = sourceKey != null && focusKey != null && valueKey != null
                && (entry.resultPath() == null || entry.resultPath() instanceof P_Link);
        String identity = sourceKey + "|" + focusKey + "|" + entry.resultPath() + "|" + constraint + "|" + valueKey;
        String severityIri = entry.severity().level().getURI();
        Severity severity = severityIri.equals(SH + "Info") ? Severity.INFO
                : severityIri.equals(SH + "Warning") ? Severity.WARNING : Severity.ERROR;
        return new Found(new Issue(UUID.nameUUIDFromBytes(identity.getBytes(StandardCharsets.UTF_8)).toString(), "SHACL_RESULT",
                severity, limited(entry.message()), target, null, false, new ShaclDetails(shape, label, path, value, constraint), null, null), verified);
    }

    private static String entityType(Graph data, Node focus) {
        if (!focus.isURI()) return null;
        var types = java.util.Map.of("Class", "CLASS", "ObjectProperty", "OBJECT_PROPERTY",
                "DatatypeProperty", "DATA_PROPERTY", "NamedIndividual", "INDIVIDUAL",
                "AnnotationProperty", "ANNOTATION_PROPERTY");
        return types.keySet().stream().sorted()
                .filter(type -> data.contains(focus, NodeFactory.createURI(RDF_TYPE), NodeFactory.createURI(OWL + type)))
                .findFirst().map(types::get).orElse(null);
    }

    private static String label(Graph graph, Node node) {
        var matches = graph.find(node, NodeFactory.createURI(RDFS_LABEL), Node.ANY);
        try {
            while (matches.hasNext()) {
                Node value = matches.next().getObject();
                if (value.isLiteral()) return limited(value.getLiteralLexicalForm());
            }
            return null;
        } finally {
            matches.close();
        }
    }

    static void checkTime(long due) {
        if (System.nanoTime() >= due || Thread.currentThread().isInterrupted()) throw new TrialLimit("DEADLINE");
    }

    private static String limited(String value) {
        return value == null ? null : value.substring(0, Math.min(value.length(), 512));
    }

    private static TrialResult outcome(String status, String reason) {
        return new TrialResult(check(status, reason), List.of());
    }

    static CheckResult check(String status, String reason) {
        return new CheckResult(CODE, status, reason);
    }

    static CheckResult stopped(TrialLimit e) {
        return "DEADLINE".equals(e.getMessage()) ? check("NOT_RUN", HealthScanOptions.TIME_LIMIT)
                : check("FAILED", e.getMessage());
    }

    record TrialResult(CheckResult check, List<Issue> findings) {}
    static final class TrialLimit extends RuntimeException {
        private final String detail;

        TrialLimit(String reason) { this(reason, null); }

        TrialLimit(String reason, String detail) {
            super(reason);
            this.detail = detail;
        }

        String detail() { return detail; }
    }
}
