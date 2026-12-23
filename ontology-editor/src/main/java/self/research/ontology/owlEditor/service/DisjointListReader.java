package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.query.BindingSet;
import org.eclipse.rdf4j.query.TupleQueryResult;
import self.research.ontology.owlEditor.dto.OntologyDto;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

final class DisjointListReader {

    static final int LOOKUP_LIMIT = 1_000;
    private static final String PREFIXES = "PREFIX owl: <http://www.w3.org/2002/07/owl#> "
            + "PREFIX rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> ";
    private static final String GROUPS = PREFIXES
            + "SELECT ?members ?c WHERE { ?group a owl:AllDisjointClasses ; owl:members ?members . "
            + "?members rdf:rest*/rdf:first ?c . FILTER(isIRI(?c)) }";

    private final SparqlDatasetService datasetService;
    private final EntityTextLookup texts;

    DisjointListReader(SparqlDatasetService datasetService) {
        this.datasetService = datasetService;
        this.texts = new EntityTextLookup(datasetService);
    }

    void addTo(String projectId, List<OntologyDto.TreeNode> nodes) {
        if (nodes.isEmpty()) {
            return;
        }
        Set<String> wanted = new HashSet<>();
        nodes.forEach(node -> wanted.add(node.getId()));
        Map<String, Set<String>> others = new HashMap<>();
        addPairs(projectId, wanted, others);
        addGroups(projectId, wanted, others);
        if (others.isEmpty()) {
            return;
        }
        Set<String> named = new HashSet<>();
        others.values().forEach(named::addAll);
        Map<String, String> labels = texts.texts(projectId, named, EntityTextLookup.LABEL);
        for (OntologyDto.TreeNode node : nodes) {
            Set<String> found = others.get(node.getId());
            if (found != null) {
                node.setDisjointWith(entries(found, labels));
            }
        }
    }

    private void addPairs(String projectId, Set<String> wanted, Map<String, Set<String>> others) {
        TupleQueryResult rows = datasetService.execSelectInProjectGraph(projectId, pairsQuery(wanted));
        while (rows.hasNext()) {
            BindingSet row = rows.next();
            String left = SparqlRows.resource(row, "a");
            String right = SparqlRows.resource(row, "b");
            if (left != null && right != null) {
                add(wanted, others, left, right);
                add(wanted, others, right, left);
            }
        }
    }

    private static String pairsQuery(Set<String> wanted) {
        if (wanted.size() > LOOKUP_LIMIT) {
            return PREFIXES + "SELECT ?a ?b WHERE { ?a owl:disjointWith ?b . FILTER(isIRI(?a) && isIRI(?b)) }";
        }
        String values = EntityTextLookup.values(wanted);
        return PREFIXES + "SELECT ?a ?b WHERE { { VALUES ?a { " + values + "} ?a owl:disjointWith ?b } UNION { VALUES ?b { "
                + values + "} ?a owl:disjointWith ?b } }";
    }

    private void addGroups(String projectId, Set<String> wanted, Map<String, Set<String>> others) {
        TupleQueryResult rows = datasetService.execSelectInProjectGraph(projectId, GROUPS);
        Map<String, Set<String>> groups = new LinkedHashMap<>();
        while (rows.hasNext()) {
            BindingSet row = rows.next();
            groups.computeIfAbsent(SparqlRows.resourceOrBlank(row, "members"), key -> new LinkedHashSet<>())
                    .add(SparqlRows.resource(row, "c"));
        }
        for (Set<String> members : groups.values()) {
            for (String member : members) {
                if (wanted.contains(member)) {
                    members.forEach(other -> add(wanted, others, member, other));
                }
            }
        }
    }

    private static void add(Set<String> wanted, Map<String, Set<String>> others, String owner, String other) {
        if (!owner.equals(other) && wanted.contains(owner)) {
            others.computeIfAbsent(owner, key -> new LinkedHashSet<>()).add(other);
        }
    }

    private static List<Map<String, String>> entries(Set<String> others, Map<String, String> labels) {
        List<Map<String, String>> entries = new ArrayList<>(others.size());
        for (String other : others) {
            String label = labels.get(other);
            Map<String, String> entry = new LinkedHashMap<>();
            entry.put("iri", other);
            entry.put("label", label == null || label.isBlank() ? SparqlRows.localName(other) : label);
            entries.add(entry);
        }
        return entries;
    }
}
