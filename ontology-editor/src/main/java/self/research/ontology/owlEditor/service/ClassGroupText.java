package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.BNode;
import org.eclipse.rdf4j.model.Value;
import org.eclipse.rdf4j.query.BindingSet;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

import static self.research.ontology.owlEditor.service.SparqlRows.literal;
import static self.research.ontology.owlEditor.service.SparqlRows.localName;
import static self.research.ontology.owlEditor.service.SparqlRows.resource;

final class ClassGroupText {

    static final String VARS = "?exprType ?member ?memberLabel ?memberOnProp ?memberPropLabel ?memberRestrictionType"
            + " ?memberFiller ?memberFillerLabel ?memberCard " + BlankFillerText.VARS;

    static final String MEMBER = """
            OPTIONAL { ?member rdfs:label ?memberLabel }
            OPTIONAL {
              {
                ?member owl:onProperty ?memberOnProp .
                OPTIONAL { ?memberOnProp rdfs:label ?memberPropLabel }
                {
                  ?member owl:someValuesFrom ?memberFiller . BIND("some" AS ?memberRestrictionType)
                } UNION {
                  ?member owl:allValuesFrom ?memberFiller . BIND("only" AS ?memberRestrictionType)
                } UNION {
                  ?member owl:hasValue ?memberFiller . BIND("value" AS ?memberRestrictionType)
                } UNION {
                  ?member owl:minQualifiedCardinality ?memberCard ; owl:onClass|owl:onDataRange ?memberFiller . BIND("min" AS ?memberRestrictionType)
                } UNION {
                  ?member owl:maxQualifiedCardinality ?memberCard ; owl:onClass|owl:onDataRange ?memberFiller . BIND("max" AS ?memberRestrictionType)
                } UNION {
                  ?member owl:qualifiedCardinality ?memberCard ; owl:onClass|owl:onDataRange ?memberFiller . BIND("exactly" AS ?memberRestrictionType)
                }
                OPTIONAL { ?memberFiller rdfs:label ?memberFillerLabel }
                %s
              } UNION {
                ?member owl:intersectionOf|owl:unionOf|owl:complementOf|owl:oneOf|owl:hasSelf|owl:minCardinality|owl:maxCardinality|owl:cardinality|(owl:onProperty/owl:inverseOf) ?part .
                %s
              }
            }
            """.formatted(BlankFillerText.pattern("?memberFiller"), BlankFillerText.inside("?member"));

    private ClassGroupText() {
    }

    static String pattern(String group) {
        return """
            {
              {
                { %1$s owl:intersectionOf ?list . BIND("intersection" AS ?exprType) }
                UNION
                { %1$s owl:unionOf ?list . BIND("union" AS ?exprType) }
                UNION
                { %1$s owl:oneOf ?list . BIND("oneOf" AS ?exprType) }
                ?list rdf:rest*/rdf:first ?member .
              }
              UNION
              { %1$s owl:complementOf ?member . BIND("complement" AS ?exprType) }
              %2$s
            }
            """.formatted(group, MEMBER);
    }

    static String of(List<BindingSet> rows, Function<String, String> formatIri) {
        List<String> members = members(rows, formatIri);
        if (members.isEmpty()) {
            return null;
        }
        return switch (literal(rows.getFirst(), "exprType")) {
            case "intersection" -> String.join(" and ", members);
            case "union" -> String.join(" or ", members);
            case "complement" -> "not " + members.getFirst();
            case "oneOf" -> "{" + String.join(", ", members) + "}";
            default -> String.join(", ", members);
        };
    }

    static List<String> members(List<BindingSet> rows, Function<String, String> formatIri) {
        BlankFillerText inner = BlankFillerText.of(rows);
        Map<Value, String> members = new LinkedHashMap<>();
        for (BindingSet row : rows) {
            if (row.getValue("member") != null) {
                members.computeIfAbsent(row.getValue("member"), member -> member(member, row, inner, formatIri));
            }
        }
        return List.copyOf(members.values());
    }

    private static String member(Value member, BindingSet row, BlankFillerText inner, Function<String, String> formatIri) {
        String property = resource(row, "memberOnProp");
        if (property != null) {
            return restriction(property, row, inner, formatIri);
        }
        return member instanceof BNode ? inner.member(member, formatIri)
                : ClassRestrictionDisplay.name(row.hasBinding("memberLabel") ? literal(row, "memberLabel") : localName(member.stringValue()));
    }

    private static String restriction(String property, BindingSet row, BlankFillerText inner, Function<String, String> formatIri) {
        Value filler = row.getValue("memberFiller");
        String count = literal(row, "memberCard");
        return (row.hasBinding("memberPropLabel") ? ClassRestrictionDisplay.name(literal(row, "memberPropLabel")) : formatIri.apply(property))
                + " " + literal(row, "memberRestrictionType") + " " + (count.isEmpty() ? "" : count + " ")
                + (row.hasBinding("memberFillerLabel") ? ClassRestrictionDisplay.name(literal(row, "memberFillerLabel"))
                : filler instanceof BNode ? inner.render(filler, formatIri) : filler == null ? "" : formatIri.apply(filler.stringValue()));
    }
}
