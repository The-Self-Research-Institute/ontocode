package self.research.ontology.owlEditor.service;

import org.apache.jena.graph.Graph;
import org.apache.jena.graph.Node;
import org.apache.jena.graph.NodeFactory;

import java.util.List;

final class HealthShapeNames {
    private static final String SH = HealthShaclTrial.SH;
    private static final Node PATH = NodeFactory.createURI(SH + "path");
    private static final Node LABEL = NodeFactory.createURI("http://www.w3.org/2000/01/rdf-schema#label");
    private static final int MAX_CHARS = 80;

    private HealthShapeNames() {}

    static String name(Graph shapes, Node shape) {
        if (shape.isURI()) {
            String label = firstLiteral(shapes, shape, LABEL);
            return limit(label != null ? label : local(shape.getURI()));
        }
        Node path = first(shapes, shape, PATH);
        return path != null && path.isURI() ? limit("the rule on " + local(path.getURI())) : "a shape";
    }

    static String local(String uri) {
        int cut = Math.max(uri.lastIndexOf('#'), Math.max(uri.lastIndexOf('/'), uri.lastIndexOf(':'))) + 1;
        return cut < uri.length() ? uri.substring(cut) : uri;
    }

    private static Node first(Graph graph, Node subject, Node predicate) {
        var found = graph.find(subject, predicate, Node.ANY);
        try {
            return found.hasNext() ? found.next().getObject() : null;
        } finally {
            found.close();
        }
    }

    private static String firstLiteral(Graph graph, Node subject, Node predicate) {
        Node object = first(graph, subject, predicate);
        return object != null && object.isLiteral() && !object.getLiteralLexicalForm().isBlank()
                ? object.getLiteralLexicalForm().strip() : null;
    }

    private static String limit(String text) {
        String clean = text.replaceAll("\\p{Cntrl}", " ");
        return clean.length() > MAX_CHARS ? clean.substring(0, MAX_CHARS) + "…" : clean;
    }

    static List<String> capped(java.util.Collection<String> names, int max) {
        return names.stream().limit(max).toList();
    }
}
