package self.research.ontology.owlEditor.service;

import org.apache.jena.graph.Graph;
import org.apache.jena.graph.Node;
import org.apache.jena.graph.NodeFactory;
import org.apache.jena.shacl.vocabulary.SHACL;

import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import java.util.stream.Stream;

final class HealthShapeWarnings {
    private static final String SH = HealthShaclTrial.SH;
    private static final String SH_FAMILY = "http://www.w3.org/ns/sh";
    private static final Set<String> RELATIVES = Set.of("http://www.w3.org/ns/shacl-test#", "http://www.w3.org/ns/shex#");
    private static final Node RDF_TYPE = NodeFactory.createURI("http://www.w3.org/1999/02/22-rdf-syntax-ns#type");
    private static final int VOCABULARY_FLOOR = 20;
    private static final int WARNING_LIMIT = 10;
    private static final Set<String> VOCABULARY = vocabulary();

    private HealthShapeWarnings() {}

    static List<String> of(Graph graph) {
        Set<String> found = new TreeSet<>();
        graph.find(Node.ANY, Node.ANY, Node.ANY).forEachRemaining(triple -> {
            check(triple.getPredicate(), found);
            if (triple.getPredicate().equals(RDF_TYPE)) {
                check(triple.getObject(), found);
            }
        });
        return Stream.concat(found.stream(), HealthShapeLint.of(graph).stream()).distinct().limit(WARNING_LIMIT).toList();
    }

    private static void check(Node node, Set<String> found) {
        if (!node.isURI()) {
            return;
        }
        String uri = node.getURI();
        int cut = Math.max(uri.lastIndexOf('#'), uri.lastIndexOf('/')) + 1;
        String space = uri.substring(0, cut);
        String name = uri.substring(cut);
        if (space.equals(SH)) {
            if (!VOCABULARY.isEmpty() && !VOCABULARY.contains(name)) {
                found.add("sh:" + name + " is not a SHACL term, so it has no effect. Check the spelling.");
            }
        } else if (space.startsWith(SH_FAMILY) && !RELATIVES.contains(space) && VOCABULARY.contains(name)) {
            found.add(name + " comes from " + space + ", not the SHACL namespace " + SH + ", so it has no effect.");
        }
    }

    private static Set<String> vocabulary() {
        Set<String> names = new HashSet<>();
        for (Field field : SHACL.class.getFields()) {
            if (!Modifier.isStatic(field.getModifiers()) || !Node.class.isAssignableFrom(field.getType())) {
                continue;
            }
            try {
                Node node = (Node) field.get(null);
                if (node != null && node.isURI() && node.getURI().length() > SH.length() && node.getURI().startsWith(SH)) {
                    names.add(node.getURI().substring(SH.length()));
                }
            } catch (IllegalAccessException e) {
                continue;
            }
        }
        return names.size() >= VOCABULARY_FLOOR ? names : Set.of();
    }
}
