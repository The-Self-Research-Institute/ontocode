package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.query.BindingSet;
import org.eclipse.rdf4j.query.TupleQueryResult;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

import static self.research.ontology.owlEditor.service.SparqlRows.literal;
import static self.research.ontology.owlEditor.service.SparqlRows.localName;
import static self.research.ontology.owlEditor.service.SparqlRows.resource;
import static self.research.ontology.owlEditor.service.SparqlRows.resourceOrBlank;

final class AncestorAxioms {

    static final int MOST_ROWS = 10_000;
    static final int MOST_SHOWN = 500;

    private AncestorAxioms() {
    }

    static String query(String classIri) {
        return """
            SELECT ?ancestor ?super ?label ?fromDefinition
                   ?prop ?propLabel ?restrictionType ?filler ?fillerLabel ?card ?unqualified ?datatype ?facet ?bound %2$s
            WHERE {
              <%1$s> rdfs:subClassOf+ ?ancestor .
              { ?ancestor rdfs:subClassOf ?super . }
              UNION
              { ?ancestor owl:equivalentClass ?super . FILTER(isBlank(?super)) BIND(true AS ?fromDefinition) }
              FILTER(?ancestor != <%1$s>)
              FILTER(isBlank(?super) || (?super != owl:Thing && ?super != owl:Nothing && ?super != <%1$s>))
              OPTIONAL { ?super rdfs:label ?label }
              OPTIONAL {
                {
                  ?super owl:onProperty ?prop .
                  {
                    ?super owl:someValuesFrom ?filler . BIND("some" AS ?restrictionType)
                  } UNION {
                    ?super owl:allValuesFrom ?filler . BIND("only" AS ?restrictionType)
                  } UNION {
                    ?super owl:hasValue ?filler . BIND("value" AS ?restrictionType)
                  } UNION {
                    ?super owl:hasSelf true . BIND("Self" AS ?filler) BIND("some" AS ?restrictionType)
                  } UNION {
                    ?super owl:minQualifiedCardinality ?card ; owl:onClass|owl:onDataRange ?filler . BIND("min" AS ?restrictionType)
                  } UNION {
                    ?super owl:maxQualifiedCardinality ?card ; owl:onClass|owl:onDataRange ?filler . BIND("max" AS ?restrictionType)
                  } UNION {
                    ?super owl:qualifiedCardinality ?card ; owl:onClass|owl:onDataRange ?filler . BIND("exactly" AS ?restrictionType)
                  } UNION {
                    ?super owl:minCardinality ?card . BIND("min" AS ?restrictionType) BIND(owl:Thing AS ?filler) BIND(true AS ?unqualified)
                  } UNION {
                    ?super owl:maxCardinality ?card . BIND("max" AS ?restrictionType) BIND(owl:Thing AS ?filler) BIND(true AS ?unqualified)
                  } UNION {
                    ?super owl:cardinality ?card . BIND("exactly" AS ?restrictionType) BIND(owl:Thing AS ?filler) BIND(true AS ?unqualified)
                  }
                  %3$s
                } UNION %4$s
              }
            }
            LIMIT %5$d
            """.formatted(classIri, ClassGroupText.VARS, ClassRestrictionDisplay.NAMES, ClassGroupText.pattern("?super"), MOST_ROWS);
    }

    static List<Map<String, String>> of(TupleQueryResult rows, Function<String, String> formatIri) {
        Map<String, List<BindingSet>> entries = new LinkedHashMap<>();
        String entry = null;
        int read = 0;
        while (rows.hasNext()) {
            BindingSet row = rows.next();
            read++;
            String target = resourceOrBlank(row, "super");
            if (target != null) {
                entry = target + "|" + resource(row, "ancestor");
                entries.computeIfAbsent(entry, key -> new ArrayList<>()).add(row);
            }
        }
        if (read >= MOST_ROWS) {
            entries.remove(entry);
        }
        List<Map<String, String>> axioms = new ArrayList<>();
        entries.values().stream().limit(MOST_SHOWN).forEach(found -> axioms.add(axiom(found, formatIri)));
        return axioms;
    }

    private static Map<String, String> axiom(List<BindingSet> rows, Function<String, String> formatIri) {
        BindingSet first = rows.getFirst();
        String target = resourceOrBlank(first, "super");
        boolean nameless = target.startsWith("_:");
        Map<String, String> axiom = new LinkedHashMap<>();
        axiom.put("id", target);
        axiom.put("type", "SubClassOf");
        axiom.put("ancestorIri", resource(first, "ancestor"));
        axiom.put("navigable", String.valueOf(!nameless));
        if (first.hasBinding("fromDefinition")) {
            axiom.put("fromDefinition", "true");
        }
        if (!nameless) {
            axiom.put("definition", first.hasBinding("label") ? literal(first, "label") : localName(target));
            return axiom;
        }
        String shown;
        if (first.hasBinding("restrictionType")) {
            List<BindingSet> qualified = rows.stream().filter(row -> !row.hasBinding("unqualified")).toList();
            shown = ClassRestrictionDisplay.format(qualified.isEmpty() ? rows : qualified, formatIri);
            if (!qualified.isEmpty() && resource(first, "prop") != null) {
                axiom.putAll(ClassRestrictionDisplay.parts(qualified.getFirst()));
            }
        } else {
            shown = ClassGroupText.of(rows, formatIri);
        }
        if (shown != null && !shown.isBlank()) {
            axiom.put("manchester", shown);
        }
        axiom.put("definition", shown != null && !shown.isBlank() ? shown : "Anonymous superclass");
        return axiom;
    }
}
