package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.Literal;
import org.eclipse.rdf4j.query.BindingSet;
import org.eclipse.rdf4j.query.TupleQueryResult;
import self.research.ontology.owlEditor.dto.ClassListPage;
import self.research.ontology.owlEditor.dto.OntologyDto;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.Executor;
import java.util.function.Consumer;
import java.util.function.Supplier;

final class ClassListReader {

    static final int MAX_CLASSES = 50_000;
    static final int MAX_SCAN_ROWS = 250_000;
    static final int MAX_PARENT_ROWS = 400_000;

    private static final String OWL = "http://www.w3.org/2002/07/owl#";
    private static final String RDF = "http://www.w3.org/1999/02/22-rdf-syntax-ns#";
    private static final String PREFIXES = "PREFIX owl: <" + OWL + "> PREFIX rdf: <" + RDF + "> PREFIX rdfs: <"
            + EntityTextLookup.RDFS + "> ";
    private static final List<String> BUILT_IN = List.of("http://www.w3.org/2001/XMLSchema#", EntityTextLookup.RDFS, RDF);
    private static final String USED_AS_PARENT = "?any rdfs:subClassOf ?c .";
    private static final String OF_A_CLASS = "FILTER(EXISTS { ?c a owl:Class } || EXISTS { ?c rdfs:subClassOf ?any })";
    private static final List<String> ABOVE_AN_EXPRESSION = List.of("?any rdfs:subClassOf ?c . FILTER(isBlank(?any))");
    private static final List<String> USED_AS_FILLER = List.of(
            "?any owl:someValuesFrom ?c .",
            "?any owl:allValuesFrom ?c .",
            "?any owl:onClass ?c .",
            "?any rdfs:domain ?c .",
            "?any a owl:ObjectProperty . ?any rdfs:range ?c .");
    private static final List<String> HAS_PARENT = List.of("?c rdfs:subClassOf ?any .");

    private final SparqlDatasetService datasetService;
    private final EntityTextLookup texts;
    private final RestrictionListReader restrictions;
    private final int maxScanRows;
    private final int maxParentRows;

    ClassListReader(SparqlDatasetService datasetService) {
        this(datasetService, MAX_SCAN_ROWS);
    }

    ClassListReader(SparqlDatasetService datasetService, int maxScanRows) {
        this(datasetService, maxScanRows, MAX_PARENT_ROWS);
    }

    ClassListReader(SparqlDatasetService datasetService, int maxScanRows, int maxParentRows) {
        this.maxParentRows = maxParentRows;
        this.datasetService = datasetService;
        this.texts = new EntityTextLookup(datasetService);
        this.restrictions = new RestrictionListReader(datasetService);
        this.maxScanRows = maxScanRows;
    }

    ClassListPage read(String projectId, int limit, Executor executor, Consumer<List<OntologyDto.TreeNode>> relations) {
        Found found = find(projectId, executor);
        List<OntologyDto.TreeNode> nodes = firstByLabel(found.labels(), Math.max(1, Math.min(MAX_CLASSES, limit)));
        fill(projectId, nodes, executor, relations);
        return new ClassListPage(nodes, Math.max(found.total(), nodes.size()));
    }

    void fill(String projectId, List<OntologyDto.TreeNode> nodes, Executor executor, Consumer<List<OntologyDto.TreeNode>> relations) {
        if (nodes.isEmpty()) {
            return;
        }
        Map<String, OntologyDto.TreeNode> byId = new HashMap<>();
        nodes.forEach(node -> byId.put(node.getId(), node));
        together(executor, () -> {
            texts.texts(projectId, byId.keySet(), EntityTextLookup.COMMENT)
                    .forEach((iri, text) -> byId.get(iri).setDescription(text));
            restrictions.addTo(projectId, nodes);
            return null;
        }, () -> {
            addParents(projectId, byId);
            relations.accept(nodes);
            return null;
        });
    }

    ClassTree readTree(String projectId, Executor executor) {
        Map<String, Set<String>> direct = new HashMap<>();
        Map<String, Set<String>> defined = new HashMap<>();
        Set<String> usedAsParent = new HashSet<>();
        List<Object> both = together(executor, () -> {
            requireWhole(scanParents(projectId, "?c rdfs:subClassOf ?parent .", direct, usedAsParent));
            Map<String, String> names = new HashMap<>();
            return new Object[]{names, readOtherNames(projectId, names)};
        }, () -> {
            requireWhole(scanParents(projectId, "VALUES ?rel { rdfs:subClassOf owl:equivalentClass } ?expr owl:intersectionOf ?list . "
                    + "?c ?rel ?expr . FILTER(isIRI(?c)) ?list rdf:rest*/rdf:first ?parent .", defined, new HashSet<>()));
            Declared declared = declared(projectId);
            Set<String> used = used(projectId, USED_AS_FILLER);
            used.addAll(used(projectId, ABOVE_AN_EXPRESSION));
            return new Object[]{declared, used};
        });
        Object[] first = (Object[]) both.get(0);
        @SuppressWarnings("unchecked")
        Map<String, String> otherNames = (Map<String, String>) first[0];
        Object[] second = (Object[]) both.get(1);
        @SuppressWarnings("unchecked")
        Set<String> used = (Set<String>) second[1];
        used.addAll(usedAsParent);
        Found found = named(projectId, (Declared) second[0], used);
        Map<String, Set<String>> parents = direct;
        defined.forEach((iri, above) -> parents.computeIfAbsent(iri, key -> new TreeSet<>()).addAll(above));
        Set<String> deprecated = iris(projectId, "SELECT DISTINCT ?c WHERE { ?c owl:deprecated ?flag . "
                + "FILTER(isIRI(?c) && LCASE(STR(?flag)) IN (\"true\", \"1\")) } LIMIT " + maxScanRows);
        found.otherNames().forEach((iri, names) -> otherNames.merge(iri, names, (more, labels) -> labels + "\n" + more));
        return ClassTree.of(found.labels(), otherNames, parents, deprecated, found.total(),
                (boolean) first[1] && ((Declared) second[0]).allNames());
    }

    private boolean readOtherNames(String projectId, Map<String, String> into) {
        TupleQueryResult rows = datasetService.execSelectInProjectGraph(projectId, PREFIXES + "SELECT ?c ?text WHERE { VALUES ?named { "
                + EntityTextLookup.values(EntityTextLookup.OTHER_NAMES) + "} ?c ?named ?text . FILTER(isIRI(?c) && isLiteral(?text)) "
                + OF_A_CLASS + " } LIMIT " + maxScanRows);
        int read = 0;
        while (rows.hasNext()) {
            BindingSet row = rows.next();
            read++;
            String iri = SparqlRows.resource(row, "c");
            if (iri != null && row.getValue("text") instanceof Literal text) {
                into.merge(iri, EntityTextLookup.joined("", text.getLabel()), EntityTextLookup::joined);
            }
        }
        return read < maxScanRows;
    }

    private static void requireWhole(boolean whole) {
        if (!whole) {
            throw new TreeTooLargeException();
        }
    }

    private boolean scanParents(String projectId, String pattern, Map<String, Set<String>> into, Set<String> above) {
        TupleQueryResult rows = datasetService.execSelectInProjectGraph(projectId, PREFIXES + "SELECT ?c ?parent WHERE { "
                + pattern + " FILTER(isIRI(?c) && isIRI(?parent)) } LIMIT " + maxParentRows);
        int read = 0;
        while (rows.hasNext()) {
            BindingSet row = rows.next();
            read++;
            String iri = SparqlRows.resource(row, "c");
            String parent = SparqlRows.resource(row, "parent");
            if (parent != null) {
                above.add(parent);
            }
            if (iri != null && parent != null && !iri.equals(parent)) {
                into.computeIfAbsent(iri, key -> new TreeSet<>()).add(parent);
            }
        }
        return read < maxParentRows;
    }

    private record Found(Map<String, String> labels, Map<String, String> otherNames, long total) {
    }

    private record Declared(Map<String, String> labels, Map<String, String> otherNames, boolean cutShort, boolean allNames,
                            Set<String> withParents) {
    }

    private Found find(String projectId, Executor executor) {
        List<Object> both = together(executor, () -> declared(projectId), () -> {
            Set<String> found = used(projectId, List.of(USED_AS_PARENT));
            found.addAll(used(projectId, USED_AS_FILLER));
            return found;
        });
        Declared declared = (Declared) both.get(0);
        @SuppressWarnings("unchecked")
        Set<String> undeclared = (Set<String>) both.get(1);
        return named(projectId, declared, undeclared);
    }

    private Found named(String projectId, Declared declared, Set<String> undeclared) {
        Map<String, String> labels = declared.labels();
        undeclared.addAll(declared.withParents());
        undeclared.removeAll(labels.keySet());
        Map<String, String> undeclaredLabels = texts.texts(projectId, undeclared, EntityTextLookup.LABEL, declared.otherNames());
        undeclared.forEach(iri -> labels.put(iri, undeclaredLabels.get(iri)));

        labels.keySet().removeIf(iri -> (OWL + "Thing").equals(iri) || BUILT_IN.stream().anyMatch(iri::startsWith));
        if (!labels.isEmpty()) {
            labels.keySet().removeAll(iris(projectId, "SELECT ?c WHERE { ?c a rdfs:Datatype . FILTER(isIRI(?c)) }"));
        }
        hideCitationClasses(projectId, labels);
        long total = declared.cutShort() ? Math.max(labels.size(), countDeclared(projectId)) : labels.size();
        return new Found(labels, declared.otherNames(), total);
    }

    private Declared declared(String projectId) {
        Map<String, String> labels = new HashMap<>();
        Map<String, String> otherNames = new HashMap<>();
        EntityTextLookup.Names names = new EntityTextLookup.Names(labels, new HashMap<>(), otherNames);
        TupleQueryResult rows = datasetService.execSelectInProjectGraph(projectId, PREFIXES
                + "SELECT ?c ?text WHERE { ?c a owl:Class . FILTER(isIRI(?c)) OPTIONAL { ?c rdfs:label ?text . FILTER(isLiteral(?text)) } } LIMIT "
                + maxScanRows);
        int read = 0;
        String last = null;
        while (rows.hasNext()) {
            BindingSet row = rows.next();
            read++;
            String iri = SparqlRows.resource(row, "c");
            if (iri == null) {
                continue;
            }
            last = iri;
            if (row.getValue("text") instanceof Literal text) {
                names.add(iri, text);
            } else {
                labels.putIfAbsent(iri, null);
            }
        }
        boolean allNames = read < maxScanRows;
        boolean cutShort = !allNames && addUnreadClasses(projectId, labels, last);
        return new Declared(labels, otherNames, cutShort, allNames, used(projectId, HAS_PARENT));
    }

    private boolean addUnreadClasses(String projectId, Map<String, String> labels, String last) {
        Set<String> classes = iris(projectId, "SELECT DISTINCT ?c WHERE { ?c a owl:Class . FILTER(isIRI(?c)) } LIMIT " + maxScanRows);
        Set<String> unread = new HashSet<>(classes);
        unread.removeAll(labels.keySet());
        if (last != null) {
            unread.add(last);
        }
        Map<String, String> names = texts.texts(projectId, unread, EntityTextLookup.LABEL);
        unread.forEach(iri -> labels.put(iri, names.get(iri)));
        return classes.size() >= maxScanRows;
    }

    private Set<String> used(String projectId, List<String> uses) {
        Set<String> found = new HashSet<>();
        for (String use : uses) {
            found.addAll(iris(projectId, "SELECT DISTINCT ?c WHERE { " + use + " FILTER(isIRI(?c)) } LIMIT " + maxScanRows));
        }
        return found;
    }

    long countTreeLines(String projectId, long most) {
        return count(projectId, "SELECT (COUNT(*) AS ?n) WHERE { { SELECT ?c WHERE { { ?c a owl:Class } "
                + "UNION { ?c rdfs:subClassOf ?parent } UNION { VALUES ?named { " + EntityTextLookup.values(EntityTextLookup.OTHER_NAMES)
                + "} ?c ?named ?text " + OF_A_CLASS + " } } LIMIT " + most + " } }");
    }

    long countLabels(String projectId, long most) {
        return count(projectId, "SELECT (COUNT(*) AS ?n) WHERE { { SELECT ?c WHERE { ?c a owl:Class . ?c rdfs:label ?text } LIMIT "
                + most + " } }");
    }

    private long countDeclared(String projectId) {
        return count(projectId, "SELECT (COUNT(DISTINCT ?c) AS ?n) WHERE { ?c a owl:Class . FILTER(isIRI(?c)) }");
    }

    private long count(String projectId, String query) {
        TupleQueryResult rows = datasetService.execSelectInProjectGraph(projectId, PREFIXES + query);
        return rows.hasNext() ? Long.parseLong(SparqlRows.literal(rows.next(), "n")) : 0;
    }

    private void hideCitationClasses(String projectId, Map<String, String> labels) {
        List<String> present = CitationVisibility.CITATION_CLASSES.stream().filter(labels::containsKey).toList();
        if (present.isEmpty()) {
            return;
        }
        Set<String> visible = iris(projectId, "SELECT ?c WHERE { VALUES ?c { " + EntityTextLookup.values(present) + "} "
                + CitationVisibility.notHiddenClass("?c") + " }");
        present.stream().filter(iri -> !visible.contains(iri)).forEach(labels::remove);
    }

    private Set<String> iris(String projectId, String query) {
        Set<String> found = new HashSet<>();
        TupleQueryResult rows = datasetService.execSelectInProjectGraph(projectId, PREFIXES + query);
        while (rows.hasNext()) {
            String iri = SparqlRows.resource(rows.next(), "c");
            if (iri != null) {
                found.add(iri);
            }
        }
        return found;
    }

    private static List<OntologyDto.TreeNode> firstByLabel(Map<String, String> labels, int limit) {
        Comparator<String> order = Comparator.comparing((String iri) -> sortKey(iri, labels.get(iri)))
                .thenComparing(Comparator.naturalOrder());
        return labels.keySet().stream().sorted(order).limit(limit).map(iri -> {
            String label = labels.get(iri);
            OntologyDto.TreeNode node = new OntologyDto.TreeNode();
            node.setId(iri);
            node.setLabel(label == null || label.isBlank() ? SparqlRows.localName(iri) : label);
            node.setDescription("");
            node.setHasChildren(true);
            return node;
        }).toList();
    }

    private static String sortKey(String iri, String label) {
        return label == null ? iri : label.toLowerCase(Locale.ROOT);
    }

    private void addParents(String projectId, Map<String, OntologyDto.TreeNode> byId) {
        Map<String, Set<String>> direct = new HashMap<>();
        Map<String, Set<String>> defined = new HashMap<>();
        collectParents(projectId, byId.keySet(), direct,
                "SELECT ?c ?parent WHERE { VALUES ?c { %s } ?c rdfs:subClassOf ?parent . FILTER(isIRI(?parent)) }");
        collectParents(projectId, byId.keySet(), defined,
                "SELECT ?c ?parent WHERE { VALUES ?c { %s } VALUES ?rel { rdfs:subClassOf owl:equivalentClass } ?c ?rel ?expr . "
                        + "?expr owl:intersectionOf ?list . ?list rdf:rest*/rdf:first ?parent . FILTER(isIRI(?parent)) }");
        byId.forEach((iri, node) -> {
            Set<String> parents = new LinkedHashSet<>(direct.getOrDefault(iri, Set.of()));
            parents.addAll(defined.getOrDefault(iri, Set.of()));
            if (!parents.isEmpty()) {
                node.setSubClassOf(new ArrayList<>(parents));
                node.setParent(parents.iterator().next());
            }
        });
    }

    private void collectParents(String projectId, Collection<String> iris, Map<String, Set<String>> into, String template) {
        texts.eachBatch(projectId, iris, PREFIXES + template, (row, iri) -> {
            String parent = SparqlRows.resource(row, "parent");
            if (!iri.equals(parent)) {
                into.computeIfAbsent(iri, key -> new TreeSet<>()).add(parent);
            }
        });
    }

    private static List<Object> together(Executor executor, Supplier<Object> first, Supplier<Object> second) {
        CompletableFuture<Object> other = CompletableFuture.supplyAsync(SparqlQueryContext.wrap(first), executor);
        Object secondResult;
        try {
            secondResult = second.get();
        } catch (RuntimeException e) {
            other.exceptionally(ignored -> null).join();
            throw e;
        }
        try {
            Object firstResult = other.join();
            List<Object> results = new ArrayList<>(2);
            results.add(firstResult);
            results.add(secondResult);
            return results;
        } catch (CompletionException e) {
            throw e.getCause() instanceof RuntimeException cause ? cause : e;
        }
    }
}
