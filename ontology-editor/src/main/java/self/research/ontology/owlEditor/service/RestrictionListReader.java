package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.Literal;
import org.eclipse.rdf4j.model.Value;
import org.eclipse.rdf4j.query.BindingSet;
import org.eclipse.rdf4j.query.TupleQueryResult;
import self.research.ontology.owlEditor.dto.OntologyDto;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

final class RestrictionListReader {

    private static final String OWL = "http://www.w3.org/2002/07/owl#";
    private static final String PREFIXES = "PREFIX owl: <" + OWL + "> PREFIX rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> PREFIX rdfs: <"
            + EntityTextLookup.RDFS + "> ";

    private record Kind(String predicate, String type, boolean counted, boolean qualified) {
    }

    private static final List<Kind> KINDS = List.of(
            new Kind("someValuesFrom", "some", false, false),
            new Kind("allValuesFrom", "only", false, false),
            new Kind("hasValue", "value", false, false),
            new Kind("hasSelf", "some", false, false),
            new Kind("minQualifiedCardinality", "min", true, true),
            new Kind("maxQualifiedCardinality", "max", true, true),
            new Kind("qualifiedCardinality", "exactly", true, true),
            new Kind("minCardinality", "min", true, false),
            new Kind("maxCardinality", "max", true, false),
            new Kind("cardinality", "exactly", true, false));

    private record Shown(String owner, String rel, String property, String type, Value filler, String cardinality, boolean countsAny) {
    }

    private final SparqlDatasetService datasetService;
    private final EntityTextLookup texts;

    RestrictionListReader(SparqlDatasetService datasetService) {
        this.datasetService = datasetService;
        this.texts = new EntityTextLookup(datasetService);
    }

    void addTo(String projectId, List<OntologyDto.TreeNode> nodes) {
        if (nodes.isEmpty()) {
            return;
        }
        List<Shown> found = read(projectId, nodes);
        if (found.isEmpty()) {
            return;
        }
        Set<String> named = new HashSet<>();
        Set<String> counted = new HashSet<>();
        for (Shown shown : found) {
            if (shown.property() != null) {
                named.add(shown.property());
                if (shown.countsAny()) {
                    counted.add(shown.property());
                }
            }
            if (shown.filler() != null && shown.filler().isIRI()) {
                named.add(shown.filler().stringValue());
            }
        }
        if (!counted.isEmpty()) {
            named.add(OWL + "Thing");
            named.add(EntityTextLookup.RDFS + "Literal");
        }
        Map<String, String> labels = texts.texts(projectId, named, EntityTextLookup.LABEL);
        Set<String> dataProperties = dataProperties(projectId, counted);

        Map<String, List<Map<String, String>>> byClass = new HashMap<>();
        for (Shown shown : found) {
            byClass.computeIfAbsent(shown.owner(), key -> new ArrayList<>()).add(entry(shown, labels, dataProperties));
        }
        for (OntologyDto.TreeNode node : nodes) {
            List<Map<String, String>> entries = byClass.get(node.getId());
            if (entries != null) {
                node.setRestrictions(entries);
            }
        }
    }

    private List<Shown> read(String projectId, List<OntologyDto.TreeNode> nodes) {
        String owners = EntityTextLookup.values(nodes.stream().map(OntologyDto.TreeNode::getId).toList());
        TupleQueryResult rows = datasetService.execSelectInProjectGraph(projectId, PREFIXES + """
                SELECT ?owner ?rel ?restriction ?key ?value WHERE {
                  VALUES ?owner { %s }
                  VALUES ?rel { rdfs:subClassOf owl:equivalentClass }
                  ?owner ?rel ?restriction .
                  ?restriction owl:onProperty ?any .
                  ?restriction ?key ?value .
                  FILTER(?key != rdf:type)
                }
                """.replace("%s", owners));
        Map<String, Map<String, Value>> parts = new LinkedHashMap<>();
        Map<String, String[]> links = new HashMap<>();
        while (rows.hasNext()) {
            BindingSet row = rows.next();
            String owner = SparqlRows.resource(row, "owner");
            String rel = SparqlRows.resource(row, "rel");
            String restriction = SparqlRows.resourceOrBlank(row, "restriction");
            String key = SparqlRows.resource(row, "key");
            if (owner == null || rel == null || restriction == null || key == null || !key.startsWith(OWL)) {
                continue;
            }
            String id = owner + "|" + rel + "|" + restriction;
            links.putIfAbsent(id, new String[]{owner, rel});
            parts.computeIfAbsent(id, unused -> new HashMap<>())
                    .merge(key.substring(OWL.length()), row.getValue("value"),
                            (a, b) -> a.stringValue().compareTo(b.stringValue()) <= 0 ? a : b);
        }
        List<Shown> found = new ArrayList<>();
        parts.forEach((id, values) -> {
            Shown shown = shown(links.get(id), values);
            if (shown != null) {
                found.add(shown);
            }
        });
        return found;
    }

    private static Shown shown(String[] link, Map<String, Value> values) {
        Value property = values.get("onProperty");
        String propertyIri = property != null && property.isIRI() ? property.stringValue() : null;
        for (Kind kind : KINDS) {
            Value value = values.get(kind.predicate());
            if (value == null || ("hasSelf".equals(kind.predicate()) && !isTrue(value))) {
                continue;
            }
            if (!kind.counted()) {
                return new Shown(link[0], link[1], propertyIri, kind.type(), value, null, false);
            }
            Value filler = kind.qualified() ? values.getOrDefault("onClass", values.get("onDataRange")) : null;
            return new Shown(link[0], link[1], propertyIri, kind.type(), filler,
                    value.isLiteral() ? value.stringValue() : "", !kind.qualified());
        }
        return null;
    }

    private static boolean isTrue(Value value) {
        return value instanceof Literal literal && ("true".equals(literal.getLabel()) || "1".equals(literal.getLabel()));
    }

    private static Map<String, String> entry(Shown shown, Map<String, String> labels, Set<String> dataProperties) {
        String filler = shown.filler() == null ? "" : shown.filler().stringValue();
        if (shown.countsAny()) {
            filler = dataProperties.contains(shown.property()) ? EntityTextLookup.RDFS + "Literal" : OWL + "Thing";
        } else if (shown.cardinality() == null && shown.filler() instanceof Literal literal && isSelf(shown, literal)) {
            filler = "Self";
        }
        Map<String, String> entry = new LinkedHashMap<>();
        entry.put("propertyIri", shown.property());
        entry.put("propertyLabel", label(labels, shown.property()));
        entry.put("restrictionType", shown.type());
        entry.put("fillerIri", filler);
        entry.put("fillerLabel", label(labels, filler));
        if (shown.cardinality() != null && !shown.cardinality().isEmpty()) {
            entry.put("cardinality", shown.cardinality());
        }
        entry.put("axiomType", (OWL + "equivalentClass").equals(shown.rel()) ? "equivalentClass" : "subClassOf");
        return entry;
    }

    private static boolean isSelf(Shown shown, Literal literal) {
        return "some".equals(shown.type()) && isTrue(literal);
    }

    private static String label(Map<String, String> labels, String iri) {
        String label = iri == null ? null : labels.get(iri);
        return label != null ? label : SparqlRows.localName(iri);
    }

    private Set<String> dataProperties(String projectId, Collection<String> properties) {
        Set<String> found = new HashSet<>();
        texts.eachBatch(projectId, properties, PREFIXES + "SELECT ?c WHERE { VALUES ?c { %s } ?c a owl:DatatypeProperty }",
                (row, iri) -> found.add(iri));
        return found;
    }
}
