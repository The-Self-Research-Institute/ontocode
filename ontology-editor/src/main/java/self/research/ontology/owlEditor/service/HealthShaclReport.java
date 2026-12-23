package self.research.ontology.owlEditor.service;

import org.apache.jena.graph.Graph;
import org.apache.jena.graph.Node;
import org.apache.jena.rdf.model.Model;
import org.apache.jena.rdf.model.Property;
import org.apache.jena.rdf.model.RDFNode;
import org.apache.jena.rdf.model.Resource;
import org.apache.jena.rdf.model.ResourceFactory;
import org.apache.jena.riot.Lang;
import org.apache.jena.riot.RDFDataMgr;
import org.apache.jena.shacl.ValidationReport;
import org.apache.jena.shacl.engine.ValidationContext;
import org.apache.jena.shacl.validation.VLib;
import org.apache.jena.vocabulary.RDF;
import self.research.ontology.owlEditor.service.HealthReportService.CheckResult;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;

final class HealthShaclReport {

    private static final String UNIQUE_LANG = HealthShaclTrial.SH + "UniqueLangConstraintComponent";

    static final String TOO_LARGE = "REPORT_LIMIT";
    static final int MAX_BYTES = 8 * 1024 * 1024;
    private static final int RESULT_BYTES = 200;

    private HealthShaclReport() {
    }

    private static long length(Object part) {
        return part == null ? 0 : part.toString().length();
    }

    static Outcome build(String text, Graph data, long deadline, int maxResults) {
        if (text.length() > HealthShaclTrial.SHAPE_CHARS) {
            return new Outcome(HealthShaclTrial.check("FAILED", "SHAPES_LIMIT"), null);
        }
        Graph shapes = null;
        try {
            shapes = HealthShaclTrial.parseShapes(text);
            var parsed = HealthTextPatterns.parse(shapes, deadline);
            var report = ValidationReport.create();
            int results = 0;
            long size = 0;
            for (var shape : parsed.getTargetShapes()) {
                for (Node focus : VLib.focusNodes(data, shape)) {
                    HealthShaclTrial.checkTime(deadline);
                    var context = ValidationContext.create(parsed, data, event -> HealthShaclTrial.checkTime(deadline));
                    VLib.validateShape(context, data, shape, focus);
                    for (var entry : context.generateReport().getEntries()) {
                        HealthShaclTrial.checkTime(deadline);
                        if (++results > maxResults) {
                            return new Outcome(HealthShaclTrial.check("FAILED", "TOO_MANY"), null);
                        }
                        size += RESULT_BYTES + length(entry.message()) + length(entry.value()) + length(entry.focusNode())
                                + length(entry.resultPath());
                        if (size > MAX_BYTES) {
                            throw new HealthShaclTrial.TrialLimit(TOO_LARGE);
                        }
                        report.addReportEntry(entry);
                    }
                }
            }
            return new Outcome(HealthShaclTrial.check("COMPLETE", null), standard(report.build().getModel()));
        } catch (HealthShaclTrial.TrialLimit e) {
            return new Outcome(HealthShaclTrial.stopped(e), null);
        } catch (RuntimeException | StackOverflowError e) {
            return new Outcome(HealthShaclTrial.check("FAILED", "SHAPES_INVALID"), null);
        } finally {
            if (shapes != null) {
                shapes.close();
            }
        }
    }

    private static Model standard(Model report) {
        report.listResourcesWithProperty(sh("sourceConstraintComponent"), ResourceFactory.createResource(UNIQUE_LANG))
                .toList().forEach(result -> result.removeAll(sh("value")));
        report.listObjectsOfProperty(sh("resultPath")).filterKeep(RDFNode::isAnon).toList()
                .forEach(path -> flatten(path.asResource()));
        return report;
    }

    private static void flatten(Resource path) {
        if (path.hasProperty(RDF.first)) {
            flattenList(path, false);
            return;
        }
        path.listProperties().filterKeep(row -> row.getObject().isAnon()).toList().forEach(row -> {
            if (row.getPredicate().equals(sh("alternativePath"))) {
                flattenList(row.getResource(), true);
            } else {
                flatten(row.getResource());
            }
        });
    }

    private static void flattenList(Resource list, boolean alternatives) {
        for (Resource inner = nested(list, alternatives); inner != null; inner = nested(list, alternatives)) {
            splice(list, inner);
        }
        for (Resource cell = list; cell != null; cell = next(cell)) {
            if (cell.getProperty(RDF.first).getObject().isAnon()) {
                flatten(cell.getPropertyResourceValue(RDF.first));
            }
        }
    }

    private static Resource nested(Resource list, boolean alternatives) {
        if (!list.getProperty(RDF.first).getObject().isAnon()) {
            return null;
        }
        Resource first = list.getPropertyResourceValue(RDF.first);
        if (!alternatives) {
            return first.hasProperty(RDF.first) ? first : null;
        }
        Resource inner = first.getPropertyResourceValue(sh("alternativePath"));
        if (inner != null) {
            first.removeProperties();
        }
        return inner;
    }

    private static void splice(Resource cell, Resource inner) {
        Resource last = inner;
        for (Resource next = next(inner); next != null; next = next(next)) {
            last = next;
        }
        RDFNode after = cell.getProperty(RDF.rest).getObject();
        last.removeAll(RDF.rest).addProperty(RDF.rest, after);
        RDFNode first = inner.getProperty(RDF.first).getObject();
        RDFNode rest = inner.getProperty(RDF.rest).getObject();
        inner.removeProperties();
        cell.removeAll(RDF.first).removeAll(RDF.rest).addProperty(RDF.first, first).addProperty(RDF.rest, rest);
    }

    private static Resource next(Resource cell) {
        Resource rest = cell.getPropertyResourceValue(RDF.rest);
        return rest == null || rest.equals(RDF.nil) ? null : rest;
    }

    private static Property sh(String name) {
        return ResourceFactory.createProperty(HealthShaclTrial.SH, name);
    }

    record Outcome(CheckResult check, Model report) {

        String turtle(long deadline) {
            var out = new LimitedOutput(deadline);
            RDFDataMgr.write(out, report, Lang.TURTLE);
            return out.toString(StandardCharsets.UTF_8);
        }
    }

    private static final class LimitedOutput extends ByteArrayOutputStream {

        private final long deadline;

        private LimitedOutput(long deadline) {
            this.deadline = deadline;
        }

        @Override
        public synchronized void write(int b) {
            check(1);
            super.write(b);
        }

        @Override
        public synchronized void write(byte[] bytes, int offset, int length) {
            check(length);
            super.write(bytes, offset, length);
        }

        private void check(int more) {
            HealthShaclTrial.checkTime(deadline);
            if (count + (long) more > MAX_BYTES) {
                throw new HealthShaclTrial.TrialLimit(TOO_LARGE);
            }
        }
    }
}
