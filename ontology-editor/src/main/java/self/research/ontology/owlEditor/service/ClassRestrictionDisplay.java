package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.BNode;
import org.eclipse.rdf4j.model.Literal;
import org.eclipse.rdf4j.query.BindingSet;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.vocab.OWLFacet;
import self.research.ontology.common.owl.ManchesterNames;

import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;

final class ClassRestrictionDisplay {
    static final String NAMES = """
            OPTIONAL { ?prop rdfs:label ?propLabel }
            OPTIONAL { ?filler rdfs:label ?fillerLabel }
            OPTIONAL {
              ?filler owl:onDatatype ?datatype ; owl:withRestrictions/rdf:rest*/rdf:first ?facetNode .
              ?facetNode ?facet ?bound . FILTER(isLiteral(?bound))
            }
            """ + BlankFillerText.pattern("?filler");

    private ClassRestrictionDisplay() {}

    static Map<String, String> parts(BindingSet row) {
        Map<String, String> parts = new LinkedHashMap<>();
        parts.put("isRestriction", "true");
        parts.put("propertyIri", SparqlRows.resource(row, "prop"));
        parts.put("restrictionType", row.hasBinding("restrictionType") ? value(row, "restrictionType") : "some");
        parts.put("fillerIri", value(row, "filler"));
        if (!value(row, "card").isEmpty()) {
            parts.put("cardinality", value(row, "card"));
        }
        return parts;
    }

    static String format(List<BindingSet> rows, Function<String, String> formatIri) {
        BindingSet first = rows.getFirst();
        String property = label(rows, "propLabel");
        property = property != null ? property : formatIri.apply(value(first, "prop"));
        String type = first.hasBinding("restrictionType") ? value(first, "restrictionType") : "some";
        String filler = label(rows, "fillerLabel");
        filler = filler != null ? filler : formatIri.apply(value(first, "filler"));
        if (first.getValue("filler") instanceof BNode node) {
            filler = BlankFillerText.of(rows).render(node, formatIri);
        }
        String datatype = value(first, "datatype");
        if (!datatype.isEmpty()) {
            List<String> facets = rows.stream().map(ClassRestrictionDisplay::formatFacet)
                    .filter(facet -> !facet.isEmpty()).distinct().sorted().toList();
            filler = formatIri.apply(datatype) + (facets.isEmpty() ? "" : "[" + String.join(", ", facets) + "]");
        }
        String cardinality = value(first, "card");
        if ("Self".equals(filler)) return property + " some Self";
        if (cardinality.isEmpty()) return property + " " + type + " " + filler;
        return property + " " + type + " " + cardinality + (first.hasBinding("unqualified") ? "" : " " + filler);
    }

    static String name(String label) {
        return ManchesterNames.quote(label);
    }

    private static String label(List<BindingSet> rows, String variable) {
        return rows.stream()
                .map(row -> row.getValue(variable) instanceof Literal literal ? literal : null)
                .filter(Objects::nonNull)
                .min(Comparator.comparingInt(literal -> ManchesterNames.languageRank(literal.getLanguage().orElse(""))))
                .map(literal -> name(literal.getLabel()))
                .orElse(null);
    }

    private static String formatFacet(BindingSet row) {
        String predicate = value(row, "facet");
        if (predicate.isEmpty() || !(row.getValue("bound") instanceof Literal bound)) return "";
        OWLFacet facet = OWLFacet.getFacet(IRI.create(predicate));
        if (facet == null) return "";
        return facet.getSymbolicForm() + " " + BlankFillerText.literalText(bound);
    }

    private static String value(BindingSet row, String name) {
        return row.hasBinding(name) ? row.getValue(name).stringValue() : "";
    }
}
