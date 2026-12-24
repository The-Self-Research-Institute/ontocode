package self.research.ontology.owlEditor.service;

import org.apache.jena.graph.Graph;
import org.apache.jena.graph.Node;
import org.apache.jena.graph.NodeFactory;

import java.math.BigDecimal;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;

final class HealthShapeLint {
    private static final String SH = HealthShaclTrial.SH;
    private static final String RDF = "http://www.w3.org/1999/02/22-rdf-syntax-ns#";
    private static final Node RDF_TYPE = NodeFactory.createURI(RDF + "type");
    private static final Node RDF_NIL = NodeFactory.createURI(RDF + "nil");
    private static final Node TRUE = NodeFactory.createLiteralDT("true", org.apache.jena.datatypes.xsd.XSDDatatype.XSDboolean);
    private static final Set<String> SEVERITIES = Set.of("Violation", "Warning", "Info");
    private static final List<String> LISTS = List.of("in", "languageIn");
    private static final Set<String> CONSTRAINTS = Set.of("class", "datatype", "nodeKind", "minCount", "maxCount",
            "minExclusive", "minInclusive", "maxExclusive", "maxInclusive", "minLength", "maxLength", "languageIn",
            "uniqueLang", "equals", "disjoint", "lessThan", "lessThanOrEquals", "not", "and", "or", "xone", "node",
            "property", "qualifiedValueShape", "closed", "hasValue", "in", "pattern");
    private static final List<String> NUMBERS = List.of("minCount", "maxCount", "minLength", "maxLength",
            "minInclusive", "maxInclusive", "minExclusive", "maxExclusive");

    private HealthShapeLint() {}

    static List<String> of(Graph g) {
        Set<String> found = new TreeSet<>();
        for (Node subject : subjects(g)) {
            String name = HealthShapeNames.name(g, subject);
            counts(g, subject, name, found);
            order(g, subject, name, "minCount", "maxCount", "sh:minCount", "sh:maxCount", found);
            order(g, subject, name, "minLength", "maxLength", "sh:minLength", "sh:maxLength", found);
            bounds(g, subject, name, found);
            emptyLists(g, subject, name, found);
            severity(g, subject, name, found);
            noConstraints(g, subject, name, found);
        }
        return List.copyOf(found);
    }

    private static Set<Node> subjects(Graph g) {
        Set<Node> out = new LinkedHashSet<>();
        g.find(Node.ANY, Node.ANY, Node.ANY).forEachRemaining(t -> {
            if (t.getPredicate().isURI() && t.getPredicate().getURI().startsWith(SH)) out.add(t.getSubject());
        });
        return out;
    }

    private static Node sh(String name) {
        return NodeFactory.createURI(SH + name);
    }

    private static BigDecimal number(Graph g, Node subject, String name) {
        var found = g.find(subject, sh(name), Node.ANY);
        try {
            if (!found.hasNext()) return null;
            Node object = found.next().getObject();
            if (found.hasNext() || !object.isLiteral() || !(object.getLiteralValue() instanceof Number n)) return null;
            return new BigDecimal(n.toString());
        } catch (NumberFormatException e) {
            return null;
        } finally {
            found.close();
        }
    }

    private static void counts(Graph g, Node subject, String name, Set<String> found) {
        for (String property : List.of("minCount", "maxCount")) {
            BigDecimal value = number(g, subject, property);
            if (value != null && value.signum() < 0) {
                found.add(name + ": sh:" + property + " " + value.toPlainString() + " is below zero, so it is not a valid count.");
            }
        }
    }

    private static void order(Graph g, Node subject, String name, String low, String high, String lowLabel,
                              String highLabel, Set<String> found) {
        BigDecimal min = number(g, subject, low);
        BigDecimal max = number(g, subject, high);
        if (min != null && max != null && min.compareTo(max) > 0) {
            found.add(name + ": " + lowLabel + " " + min.toPlainString() + " is bigger than " + highLabel + " "
                    + max.toPlainString() + ", so nothing can pass.");
        }
    }

    private static void bounds(Graph g, Node subject, String name, Set<String> found) {
        BigDecimal lowIn = number(g, subject, "minInclusive");
        BigDecimal lowEx = number(g, subject, "minExclusive");
        BigDecimal highIn = number(g, subject, "maxInclusive");
        BigDecimal highEx = number(g, subject, "maxExclusive");
        BigDecimal low = max(lowIn, lowEx);
        BigDecimal high = min(highIn, highEx);
        if (low == null || high == null) return;
        boolean exclusive = (lowEx != null && lowEx.compareTo(low) == 0) || (highEx != null && highEx.compareTo(high) == 0);
        int order = low.compareTo(high);
        if (order > 0 || (order == 0 && exclusive)) {
            found.add(name + ": the lowest allowed value (" + low.toPlainString() + ") is above the highest allowed value ("
                    + high.toPlainString() + "), so no value can pass.");
        }
    }

    private static BigDecimal max(BigDecimal a, BigDecimal b) {
        return a == null ? b : b == null ? a : a.max(b);
    }

    private static BigDecimal min(BigDecimal a, BigDecimal b) {
        return a == null ? b : b == null ? a : a.min(b);
    }

    private static void emptyLists(Graph g, Node subject, String name, Set<String> found) {
        for (String property : LISTS) {
            if (g.contains(subject, sh(property), RDF_NIL)) {
                found.add(name + ": sh:" + property + " is an empty list, so no value can pass.");
            }
        }
    }

    private static void severity(Graph g, Node subject, String name, Set<String> found) {
        g.find(subject, sh("severity"), Node.ANY).forEachRemaining(t -> {
            Node value = t.getObject();
            boolean known = value.isURI() && value.getURI().startsWith(SH) && SEVERITIES.contains(value.getURI().substring(SH.length()));
            if (!known) found.add(name + ": sh:severity should be sh:Violation, sh:Warning or sh:Info.");
        });
    }

    private static void noConstraints(Graph g, Node subject, String name, Set<String> found) {
        boolean shape = g.contains(subject, RDF_TYPE, sh("NodeShape")) || g.contains(subject, RDF_TYPE, sh("PropertyShape"));
        if (!shape || g.contains(subject, sh("deactivated"), TRUE)) return;
        for (String constraint : CONSTRAINTS) {
            if (g.contains(subject, sh(constraint), Node.ANY)) return;
        }
        found.add(name + " has no constraints, so it checks nothing.");
    }
}
