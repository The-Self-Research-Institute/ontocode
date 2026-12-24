package self.research.ontology.owlEditor.service;

import org.apache.jena.graph.Graph;
import org.apache.jena.graph.Node;
import org.apache.jena.graph.NodeFactory;
import org.apache.jena.graph.Triple;
import self.research.ontology.owlEditor.service.HealthShapeSummaryService.Rule;
import self.research.ontology.owlEditor.service.HealthShapeSummaryService.Summary;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;

final class HealthShapeSummary {
    private static final String SH = HealthShaclTrial.SH;
    private static final String RDF = "http://www.w3.org/1999/02/22-rdf-syntax-ns#";
    private static final String RDFS = "http://www.w3.org/2000/01/rdf-schema#";
    private static final String XSD = "http://www.w3.org/2001/XMLSchema#";
    private static final int LIST_LIMIT = 64;
    private static final int MESSAGE_LIMIT = 300;
    private static final Node ANY = Node.ANY;
    private static final Node RDF_TYPE = NodeFactory.createURI(RDF + "type");
    private static final Node RDF_FIRST = NodeFactory.createURI(RDF + "first");
    private static final Node RDF_REST = NodeFactory.createURI(RDF + "rest");
    private static final Node RDF_NIL = NodeFactory.createURI(RDF + "nil");
    private static final Node RDFS_LABEL = NodeFactory.createURI(RDFS + "label");
    private static final List<String> TARGETS = List.of("targetClass", "targetNode", "targetSubjectsOf", "targetObjectsOf");
    private static final Set<String> QUIET = Set.of("path", "severity", "message", "deactivated", "name",
            "description", "order", "group", "targetClass", "targetNode", "targetSubjectsOf", "targetObjectsOf",
            "minCount", "maxCount");
    private static final Map<String, String> NODE_KINDS = Map.of(
            "IRI", "a reference to another item (an IRI)",
            "Literal", "a plain value, not a reference",
            "BlankNode", "an unnamed item",
            "BlankNodeOrIRI", "an item, named or unnamed",
            "BlankNodeOrLiteral", "an unnamed item or a plain value",
            "IRIOrLiteral", "a reference or a plain value");
    private static final Map<String, String> DATATYPES = Map.ofEntries(
            Map.entry("decimal", "a decimal number"), Map.entry("integer", "a whole number"),
            Map.entry("int", "a whole number"), Map.entry("long", "a whole number"),
            Map.entry("short", "a whole number"), Map.entry("double", "a floating-point number"),
            Map.entry("float", "a floating-point number"), Map.entry("string", "text"),
            Map.entry("boolean", "true or false"), Map.entry("date", "a date"),
            Map.entry("dateTime", "a date and time"), Map.entry("anyURI", "a web address"));
    private static final Map<String, String> COMPARISONS = Map.of(
            "minInclusive", "at least ", "maxInclusive", "at most ",
            "minExclusive", "greater than ", "maxExclusive", "less than ");

    private HealthShapeSummary() {}

    static Summary summarize(String text) {
        if (text == null || text.isBlank()) return new Summary("EMPTY", null, List.of());
        if (text.length() > HealthShaclTrial.SHAPE_CHARS) return new Summary("FAILED", "SHAPES_LIMIT", List.of());
        Graph graph;
        try {
            graph = HealthShaclTrial.parseShapes(text);
        } catch (HealthShaclTrial.TrialLimit e) {
            return new Summary("FAILED", e.getMessage(), List.of());
        } catch (RuntimeException | StackOverflowError e) {
            return new Summary("FAILED", "SHAPES_INVALID", List.of());
        }
        try {
            return new Summary("COMPLETE", null, rules(graph), HealthShapeWarnings.of(graph));
        } catch (HealthShaclTrial.TrialLimit e) {
            return new Summary("FAILED", e.getMessage(), List.of());
        } finally {
            graph.close();
        }
    }

    private static List<Rule> rules(Graph g) {
        Set<Node> targeted = new LinkedHashSet<>();
        for (String target : TARGETS) {
            g.find(ANY, sh(target), ANY).forEachRemaining(t -> targeted.add(t.getSubject()));
        }
        Set<Node> shapes = new LinkedHashSet<>();
        for (String type : List.of("NodeShape", "PropertyShape")) {
            g.find(ANY, RDF_TYPE, sh(type)).forEachRemaining(t -> shapes.add(t.getSubject()));
        }
        for (Node shape : shapes) {
            if (g.contains(shape, RDF_TYPE, NodeFactory.createURI(RDFS + "Class"))) targeted.add(shape);
        }
        Set<Node> referenced = new HashSet<>();
        g.find(ANY, sh("property"), ANY).forEachRemaining(t -> referenced.add(t.getObject()));

        List<Rule> out = new HealthRuleList();
        for (Node shape : targeted) {
            String applies = appliesTo(g, shape);
            boolean off = deactivated(g, shape);
            if (g.contains(shape, sh("path"), ANY)) {
                out.add(propertyRule(g, shape, applies, off));
                continue;
            }
            Parts own = new Parts();
            constraints(g, shape, null, own);
            if (!own.sentences.isEmpty() || !own.unsummarized.isEmpty()) {
                out.add(rule(g, shape, applies, null, own, off));
            }
            for (Node property : objects(g, shape, "property")) {
                out.add(propertyRule(g, property, applies, off || deactivated(g, property)));
            }
        }
        for (Node shape : shapes) {
            if (targeted.contains(shape) || referenced.contains(shape)) continue;
            Parts parts = new Parts();
            parts.sentences.add("This shape has no target, so the check does not apply it on its own.");
            out.add(rule(g, shape, null, null, parts, deactivated(g, shape)));
        }
        out.sort(Comparator.comparing((Rule r) -> r.appliesTo() == null ? "" : r.appliesTo())
                .thenComparing(Rule::shape).thenComparing(r -> r.path() == null ? "" : r.path())
                .thenComparing(r -> String.join("|", r.sentences())));
        return out;
    }

    private static Rule propertyRule(Graph g, Node shape, String applies, boolean off) {
        List<Node> paths = objects(g, shape, "path");
        Parts parts = new Parts();
        String path = paths.size() == 1 && paths.get(0).isURI() ? title(g, paths.get(0)) : null;
        if (path == null) {
            parts.unsummarized.add("sh:path");
            return rule(g, shape, applies, null, parts, off);
        }
        constraints(g, shape, path, parts);
        return rule(g, shape, applies, path, parts, off);
    }

    private static Rule rule(Graph g, Node shape, String applies, String path, Parts parts, boolean off) {
        String severity = "error";
        List<Node> severities = objects(g, shape, "severity");
        if (severities.size() == 1 && severities.get(0).isURI()) {
            String uri = severities.get(0).getURI();
            if (uri.equals(SH + "Warning")) severity = "warning";
            else if (uri.equals(SH + "Info")) severity = "info";
            else if (!uri.equals(SH + "Violation")) parts.unsummarized.add("sh:severity");
        } else if (!severities.isEmpty()) {
            parts.unsummarized.add("sh:severity");
        }
        return new Rule(title(g, shape), applies, path, List.copyOf(parts.sentences),
                List.copyOf(new TreeSet<>(parts.unsummarized)), severity, off, message(g, shape));
    }

    private static String appliesTo(Graph g, Node shape) {
        List<String> phrases = new ArrayList<>();
        for (Node n : objects(g, shape, "targetClass")) {
            phrases.add("every " + title(g, n) + " (including its subclasses)");
        }
        if (g.contains(shape, RDF_TYPE, NodeFactory.createURI(RDFS + "Class")) && shape.isURI()) {
            phrases.add("every " + title(g, shape) + " (including its subclasses)");
        }
        for (Node n : objects(g, shape, "targetNode")) phrases.add("the item " + name(g, n));
        for (Node n : objects(g, shape, "targetSubjectsOf")) phrases.add("anything that has a " + valueOf(title(g, n)));
        for (Node n : objects(g, shape, "targetObjectsOf")) phrases.add("anything that is a " + valueOf(title(g, n)));
        if (phrases.isEmpty()) return null;
        phrases.sort(Comparator.naturalOrder());
        String joined = String.join(" or ", phrases);
        return Character.toUpperCase(joined.charAt(0)) + joined.substring(1);
    }

    private static void constraints(Graph g, Node shape, String path, Parts parts) {
        Map<String, List<Node>> values = new TreeMap<>();
        g.find(shape, ANY, ANY).forEachRemaining(t -> {
            String p = t.getPredicate().getURI();
            if (p.startsWith(SH)) values.computeIfAbsent(p.substring(SH.length()), k -> new ArrayList<>()).add(t.getObject());
        });
        String each = path == null ? "it" : "each " + valueOf(path);
        counts(values, path, parts);
        for (Map.Entry<String, List<Node>> entry : values.entrySet()) {
            String key = entry.getKey();
            List<Node> objects = entry.getValue();
            if (QUIET.contains(key) || (key.equals("property") && path == null)) continue;
            switch (key) {
                case "in" -> list(g, objects, parts, "sh:in", items ->
                        parts.sentences.add(each + " must be one of: " + join(g, items)));
                case "languageIn" -> list(g, objects, parts, "sh:languageIn", items ->
                        parts.sentences.add("the language of " + each + " must be one of: " + join(g, items)));
                case "hasValue" -> {
                    for (String value : sorted(g, objects)) {
                        parts.sentences.add(path == null ? "it must be " + value
                                : "at least one " + valueOf(path) + " must be " + value);
                    }
                }
                case "datatype" -> single(objects, parts, "sh:datatype", node -> parts.sentences.add(
                        each + " must be " + datatype(node)));
                case "class" -> single(objects, parts, "sh:class", node -> parts.sentences.add(
                        each + " must be a " + title(g, node)));
                case "nodeKind" -> single(objects, parts, "sh:nodeKind", node -> {
                    String kind = node.isURI() && node.getURI().startsWith(SH) ? NODE_KINDS.get(node.getURI().substring(SH.length())) : null;
                    if (kind == null) parts.unsummarized.add("sh:nodeKind");
                    else parts.sentences.add(each + " must be " + kind);
                });
                case "minLength", "maxLength" -> single(objects, parts, "sh:" + key, node -> {
                    Integer n = integer(node);
                    if (n == null) parts.unsummarized.add("sh:" + key);
                    else parts.sentences.add(each + " must have " + (key.equals("minLength") ? "at least " : "at most ")
                            + n + (n == 1 ? " character" : " characters"));
                });
                case "minInclusive", "maxInclusive", "minExclusive", "maxExclusive" -> single(objects, parts, "sh:" + key,
                        node -> {
                            if (node.isLiteral()) parts.sentences.add(each + " must be " + COMPARISONS.get(key) + node.getLiteralLexicalForm());
                            else parts.unsummarized.add("sh:" + key);
                        });
                case "uniqueLang" -> single(objects, parts, "sh:uniqueLang", node -> {
                    String lex = node.isLiteral() ? node.getLiteralLexicalForm() : "";
                    if (lex.equals("true")) parts.sentences.add(path == null ? "it must not have two values in the same language"
                            : "no two " + path + " values may be in the same language");
                    else if (!lex.equals("false")) parts.unsummarized.add("sh:uniqueLang");
                });
                case "pattern" -> single(objects, parts, "sh:pattern", node -> parts.sentences.add(each
                        + " must match the pattern " + (node.isLiteral() ? node.getLiteralLexicalForm() : name(g, node))));
                case "not" -> negation(g, objects, each, parts);
                default -> parts.unsummarized.add("sh:" + key);
            }
        }
    }

    private static void counts(Map<String, List<Node>> values, String path, Parts parts) {
        List<Node> mins = values.getOrDefault("minCount", List.of());
        List<Node> maxs = values.getOrDefault("maxCount", List.of());
        if (mins.isEmpty() && maxs.isEmpty()) return;
        Integer min = mins.size() == 1 ? integer(mins.get(0)) : null;
        Integer max = maxs.size() == 1 ? integer(maxs.get(0)) : null;
        boolean minOk = mins.isEmpty() || min != null;
        boolean maxOk = maxs.isEmpty() || max != null;
        if (path == null || !minOk || !maxOk || (min != null && max != null && min > max)) {
            if (!mins.isEmpty()) parts.unsummarized.add("sh:minCount");
            if (!maxs.isEmpty()) parts.unsummarized.add("sh:maxCount");
            return;
        }
        if (min != null && min == 0) min = null;
        if (min != null && max != null) {
            parts.sentences.add(min.equals(max) ? "must have exactly " + times(min, path)
                    : "must have between " + min + " and " + max + " values for " + path);
        } else if (min != null) {
            parts.sentences.add("must have at least " + times(min, path));
        } else if (max != null) {
            parts.sentences.add("must have at most " + times(max, path));
        }
    }

    private static String times(int n, String path) {
        return n == 1 ? "one value for " + path : n + " values for " + path;
    }

    private static void negation(Graph g, List<Node> objects, String each, Parts parts) {
        if (objects.size() != 1 || objects.get(0).isLiteral()) {
            parts.unsummarized.add("sh:not");
            return;
        }
        Node inner = objects.get(0);
        Map<String, List<Node>> found = new TreeMap<>();
        g.find(inner, ANY, ANY).forEachRemaining(t -> {
            String p = t.getPredicate().getURI();
            if (p.startsWith(SH)) found.computeIfAbsent(p.substring(SH.length()), k -> new ArrayList<>()).add(t.getObject());
        });
        boolean otherTriples = g.find(inner, ANY, ANY).toList().stream().anyMatch(t -> {
            String p = t.getPredicate().getURI();
            return !p.startsWith(SH) && !p.equals(RDF + "type") && !p.equals(RDFS + "label");
        });
        if (found.size() != 1 || otherTriples) {
            parts.unsummarized.add("sh:not");
            return;
        }
        Map.Entry<String, List<Node>> only = found.entrySet().iterator().next();
        List<Node> inside = only.getValue();
        switch (only.getKey()) {
            case "class" -> {
                if (inside.size() == 1) parts.sentences.add(each + " must not be a " + title(g, inside.get(0)));
                else parts.unsummarized.add("sh:not");
            }
            case "hasValue" -> {
                if (inside.size() == 1) parts.sentences.add(each + " must not be " + render(g, inside.get(0)));
                else parts.unsummarized.add("sh:not");
            }
            case "datatype" -> {
                if (inside.size() == 1 && inside.get(0).isURI()) parts.sentences.add(each + " must not be " + datatype(inside.get(0)));
                else parts.unsummarized.add("sh:not");
            }
            case "in" -> {
                List<Node> items = inside.size() == 1 ? listItems(g, inside.get(0)) : null;
                if (items == null) parts.unsummarized.add("sh:not");
                else parts.sentences.add(each + " must not be one of: " + join(g, items));
            }
            default -> parts.unsummarized.add("sh:not");
        }
    }

    private static void list(Graph g, List<Node> objects, Parts parts, String label, java.util.function.Consumer<List<Node>> done) {
        List<Node> items = objects.size() == 1 ? listItems(g, objects.get(0)) : null;
        if (items == null || items.isEmpty()) parts.unsummarized.add(label);
        else done.accept(items);
    }

    private static void single(List<Node> objects, Parts parts, String label, java.util.function.Consumer<Node> done) {
        if (objects.size() == 1) done.accept(objects.get(0));
        else parts.unsummarized.add(label);
    }

    private static List<Node> listItems(Graph g, Node head) {
        List<Node> items = new ArrayList<>();
        Set<Node> seen = new HashSet<>();
        Node cell = head;
        while (!cell.equals(RDF_NIL)) {
            if (items.size() >= LIST_LIMIT || !seen.add(cell)) return null;
            List<Triple> first = g.find(cell, RDF_FIRST, ANY).toList();
            List<Triple> rest = g.find(cell, RDF_REST, ANY).toList();
            if (first.size() != 1 || rest.size() != 1) return null;
            items.add(first.get(0).getObject());
            cell = rest.get(0).getObject();
        }
        return items;
    }

    private static String datatype(Node node) {
        if (!node.isURI()) return "a value of an unknown type";
        String uri = node.getURI();
        String known = uri.startsWith(XSD) ? DATATYPES.get(uri.substring(XSD.length())) : null;
        return known != null ? known : "a value of type " + local(uri);
    }

    private static String join(Graph g, List<Node> items) {
        return String.join(", ", sorted(g, items));
    }

    private static List<String> sorted(Graph g, List<Node> nodes) {
        List<String> rendered = new ArrayList<>();
        for (Node n : nodes) rendered.add(render(g, n));
        rendered.sort(Comparator.naturalOrder());
        return rendered;
    }

    private static String render(Graph g, Node node) {
        if (node.isLiteral()) {
            String lex = node.getLiteralLexicalForm();
            boolean text = node.getLiteralLanguage() != null && !node.getLiteralLanguage().isEmpty()
                    || (node.getLiteralDatatypeURI() != null && node.getLiteralDatatypeURI().equals(XSD + "string"));
            return text ? "\"" + lex + "\"" : lex;
        }
        return name(g, node);
    }

    private static String name(Graph g, Node node) {
        if (node.isBlank()) return "(unnamed)";
        if (node.isLiteral()) return node.getLiteralLexicalForm();
        List<String> labels = new ArrayList<>();
        g.find(node, RDFS_LABEL, ANY).forEachRemaining(t -> {
            if (t.getObject().isLiteral()) labels.add(t.getObject().getLiteralLexicalForm());
        });
        if (!labels.isEmpty()) {
            labels.sort(Comparator.naturalOrder());
            return labels.get(0);
        }
        return local(node.getURI());
    }

    private static String title(Graph g, Node node) {
        if (!node.isURI()) return name(g, node);
        boolean labelled = g.find(node, RDFS_LABEL, ANY).hasNext();
        return labelled ? name(g, node) : readable(local(node.getURI()));
    }

    private static String valueOf(String name) {
        return name.endsWith(" value") || name.equals("value") ? name : name + " value";
    }

    static String readable(String identifier) {
        String spaced = identifier.replaceAll("(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])", " ");
        if (spaced.equals(identifier)) return identifier;
        StringBuilder out = new StringBuilder();
        String[] words = spaced.split(" ");
        for (int i = 0; i < words.length; i++) {
            String w = words[i];
            boolean acronym = w.length() > 1 && w.equals(w.toUpperCase()) && w.chars().anyMatch(Character::isLetter);
            if (i > 0) out.append(' ');
            out.append(acronym || i == 0 ? w : Character.toLowerCase(w.charAt(0)) + w.substring(1));
        }
        return out.toString();
    }

    private static String local(String uri) {
        int cut = Math.max(uri.lastIndexOf('#'), Math.max(uri.lastIndexOf('/'), uri.lastIndexOf(':')));
        return cut >= 0 && cut < uri.length() - 1 ? uri.substring(cut + 1) : uri;
    }

    private static Integer integer(Node node) {
        if (!node.isLiteral()) return null;
        try {
            int value = Integer.parseInt(node.getLiteralLexicalForm().trim());
            return value < 0 ? null : value;
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private static boolean deactivated(Graph g, Node shape) {
        return objects(g, shape, "deactivated").stream()
                .anyMatch(n -> n.isLiteral() && n.getLiteralLexicalForm().equals("true"));
    }

    private static String message(Graph g, Node shape) {
        List<String> messages = new ArrayList<>();
        for (Node n : objects(g, shape, "message")) {
            if (n.isLiteral()) messages.add(n.getLiteralLexicalForm());
        }
        if (messages.isEmpty()) return null;
        messages.sort(Comparator.naturalOrder());
        String first = messages.get(0);
        return first.length() > MESSAGE_LIMIT ? first.substring(0, MESSAGE_LIMIT) : first;
    }

    private static List<Node> objects(Graph g, Node subject, String predicate) {
        return g.find(subject, sh(predicate), ANY).mapWith(Triple::getObject).toList();
    }

    private static Node sh(String local) {
        return NodeFactory.createURI(SH + local);
    }

    private static final class Parts {
        final List<String> sentences = new ArrayList<>();
        final List<String> unsummarized = new ArrayList<>();
    }
}
