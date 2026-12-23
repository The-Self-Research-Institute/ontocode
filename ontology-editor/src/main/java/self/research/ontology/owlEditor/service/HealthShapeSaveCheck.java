package self.research.ontology.owlEditor.service;

import org.apache.jena.graph.Graph;
import org.apache.jena.shacl.Shapes;

import java.util.List;

final class HealthShapeSaveCheck {

    record Problem(String reason, String message) {}

    private static final int DETAIL_CHARS = 160;

    private HealthShapeSaveCheck() {}

    static Problem inspect(String text) {
        if (text == null || text.isBlank()) {
            return new Problem("SHAPES_EMPTY", "Write at least one shape rule before saving.");
        }
        if (text.length() > HealthShaclTrial.SHAPE_CHARS) {
            return new Problem("SHAPES_LIMIT", "The shape rules are over the "
                    + String.format("%,d", HealthShaclTrial.SHAPE_CHARS) + " character limit. Shorten them.");
        }
        Graph graph;
        try {
            graph = HealthShaclTrial.parseShapes(text);
        } catch (HealthShaclTrial.TrialLimit e) {
            return limit(e);
        } catch (RuntimeException | StackOverflowError e) {
            return new Problem("SHAPES_INVALID", "The shape rules are not valid Turtle: " + detail(e));
        }
        try {
            Shapes.parse(graph);
            return null;
        } catch (RuntimeException | StackOverflowError e) {
            return new Problem("SHAPES_INVALID", "The shape rules are not valid SHACL: " + detail(e));
        } finally {
            graph.close();
        }
    }

    private static Problem limit(HealthShaclTrial.TrialLimit e) {
        if ("SHAPES_UNSUPPORTED".equals(e.getMessage())) {
            String feature = feature(e.detail());
            return new Problem("SHAPES_UNSUPPORTED", "Health does not support " + feature
                    + " in shape rules. Remove or simplify it, or the rules cannot be checked.");
        }
        return new Problem("SHAPES_LIMIT", "The shape rules have too many statements for the check. Split or shorten them.");
    }

    private static String feature(String detail) {
        if (detail == null) {
            return "a feature";
        }
        if (List.of("sh:sparql", "sh:select", "sh:ask").contains(detail)) {
            return "SPARQL constraints (sh:sparql)";
        }
        if (detail.startsWith(HealthTextPatterns.FEATURE)) {
            return "the text pattern " + detail.substring(HealthTextPatterns.FEATURE.length()) + " (sh:pattern)";
        }
        return detail.startsWith("sh:js") ? "JavaScript constraints (sh:js)" : detail;
    }

    private static String detail(Throwable error) {
        String message = error.getMessage();
        if (message == null || message.isBlank()) {
            return "the text could not be read.";
        }
        String line = message.strip().split("\\R", 2)[0].replaceAll("\\p{Cntrl}", " ");
        return line.length() > DETAIL_CHARS ? line.substring(0, DETAIL_CHARS) + "…" : line;
    }
}
