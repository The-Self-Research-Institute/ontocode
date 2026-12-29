package self.research.ontology.owlEditor.service;

import org.apache.jena.graph.Node;
import org.apache.jena.graph.Triple;
import org.apache.jena.sparql.core.TriplePath;
import org.apache.jena.sparql.core.Var;
import org.apache.jena.sparql.syntax.Element;
import org.apache.jena.sparql.syntax.ElementGroup;
import org.apache.jena.sparql.syntax.ElementPathBlock;
import org.apache.jena.sparql.syntax.ElementTriplesBlock;
import org.apache.jena.sparql.syntax.syntaxtransform.ElementTransform;
import org.apache.jena.sparql.syntax.syntaxtransform.ElementTransformCopyBase;
import org.apache.jena.sparql.syntax.syntaxtransform.ElementTransformer;
import org.apache.jena.sparql.syntax.syntaxtransform.ExprTransformApplyElementTransform;
import org.apache.jena.vocabulary.RDF;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

final class ListPatternOrder {

    private ListPatternOrder() {
    }

    static Element keep(Element where) {
        if (where == null) {
            return null;
        }
        String unused = unusedName(where.toString());
        ElementTransform transform = new ElementTransformCopyBase() {
            @Override
            public Element transform(ElementPathBlock block) {
                return apart(block.getPattern().getList(), unused);
            }

            @Override
            public Element transform(ElementTriplesBlock block) {
                List<TriplePath> paths = new ArrayList<>();
                block.getPattern().getList().forEach(t -> paths.add(new TriplePath(t)));
                return apart(paths, unused);
            }
        };
        return ElementTransformer.transform(where, transform, new ExprTransformApplyElementTransform(transform));
    }

    private static String unusedName(String query) {
        String name = "unnamed_";
        while (query.contains(name)) {
            name += "x_";
        }
        return name;
    }

    private static Element apart(List<TriplePath> paths, String unused) {
        List<List<TriplePath>> runs = runs(paths);
        Map<Node, Node> named = namesForShared(runs, unused);
        ElementGroup out = new ElementGroup();
        for (List<TriplePath> run : runs) {
            ElementPathBlock block = new ElementPathBlock();
            run.forEach(path -> block.addTriplePath(renamed(path, named)));
            if (isListLine(run.get(0))) {
                ElementGroup wrapped = new ElementGroup();
                wrapped.addElement(block);
                out.addElement(wrapped);
            } else {
                out.addElement(block);
            }
        }
        return out;
    }

    private static List<List<TriplePath>> runs(List<TriplePath> paths) {
        List<List<TriplePath>> runs = new ArrayList<>();
        List<TriplePath> open = null;
        for (TriplePath path : paths) {
            if (isListLine(path)) {
                runs.add(List.of(path));
                open = null;
            } else {
                if (open == null) {
                    open = new ArrayList<>();
                    runs.add(open);
                }
                open.add(path);
            }
        }
        return runs;
    }

    private static boolean isListLine(TriplePath path) {
        return path.isTriple()
                && (RDF.Nodes.first.equals(path.getPredicate()) || RDF.Nodes.rest.equals(path.getPredicate()));
    }

    private static Map<Node, Node> namesForShared(List<List<TriplePath>> runs, String unused) {
        Set<Node> seen = new HashSet<>();
        Map<Node, Node> named = new HashMap<>();
        for (List<TriplePath> run : runs) {
            Set<Node> here = new HashSet<>();
            for (TriplePath path : run) {
                here.add(path.getSubject());
                here.add(path.getObject());
            }
            for (Node node : here) {
                if (Var.isBlankNodeVar(node) && !seen.add(node)) {
                    named.computeIfAbsent(node, shared -> Var.alloc(unused + named.size()));
                }
            }
        }
        return named;
    }

    private static TriplePath renamed(TriplePath path, Map<Node, Node> named) {
        Node subject = named.getOrDefault(path.getSubject(), path.getSubject());
        Node object = named.getOrDefault(path.getObject(), path.getObject());
        return path.isTriple() ? new TriplePath(Triple.create(subject, path.getPredicate(), object))
                : new TriplePath(subject, path.getPath(), object);
    }
}
