package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.BNode;
import org.eclipse.rdf4j.model.IRI;
import org.eclipse.rdf4j.model.Literal;
import org.eclipse.rdf4j.model.Model;
import org.eclipse.rdf4j.model.Resource;
import org.eclipse.rdf4j.model.Value;
import org.eclipse.rdf4j.model.datatypes.XMLDatatypeUtil;
import org.eclipse.rdf4j.model.impl.LinkedHashModel;
import org.eclipse.rdf4j.model.util.Models;
import org.eclipse.rdf4j.model.vocabulary.OWL;
import org.eclipse.rdf4j.model.vocabulary.RDF;
import org.eclipse.rdf4j.query.BindingSet;
import org.eclipse.rdf4j.rio.helpers.NTriplesUtil;
import org.semanticweb.owlapi.vocab.OWLFacet;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class BlankFillerText {

    static final String VARS = "?fs ?fp ?fo ?foLabel";
    private static final String PATH = "(owl:withRestrictions|owl:unionOf|owl:intersectionOf|owl:complementOf"
            + "|owl:datatypeComplementOf|owl:oneOf|owl:someValuesFrom|owl:allValuesFrom|owl:onClass|owl:onDataRange"
            + "|owl:onProperty|owl:inverseOf|owl:hasValue|rdf:first|rdf:rest)*";
    private static final Pattern TOKEN = Pattern.compile("\u0001([^\u0001]+)\u0001");
    private static final int MAX_DEPTH = 16;
    private static final IRI DATATYPE_COMPLEMENT = OWL.DATATYPECOMPLEMENTOF;

    private final Model triples = new LinkedHashModel();
    private final Map<Value, String> labels = new HashMap<>();
    private final Map<String, BNode> nodes = new HashMap<>();

    static String pattern(String fillerVar) {
        return """
                OPTIONAL {
                  FILTER(isBlank(%1$s))
                  %1$s %2$s ?fs .
                  FILTER(isBlank(?fs))
                  ?fs ?fp ?fo .
                  OPTIONAL { ?fo rdfs:label ?foLabel }
                }
                """.formatted(fillerVar, PATH);
    }

    static BlankFillerText of(Iterable<BindingSet> rows) {
        BlankFillerText text = new BlankFillerText();
        rows.forEach(text::add);
        return text;
    }

    void add(BindingSet row) {
        if (row.getValue("fs") instanceof Resource s && row.getValue("fp") instanceof IRI p && row.getValue("fo") != null) {
            triples.add(s, p, row.getValue("fo"));
            if (row.getValue("foLabel") != null) {
                labels.putIfAbsent(row.getValue("fo"), row.getValue("foLabel").stringValue());
            }
        }
    }

    String token(Value filler, Function<String, String> formatIri) {
        if (filler instanceof BNode node) {
            nodes.put(node.getID(), node);
            return "\u0001" + node.getID() + "\u0001";
        }
        return filler == null ? "" : formatIri.apply(filler.stringValue());
    }

    String resolve(String text, Function<String, String> formatIri) {
        if (text == null || text.indexOf('\u0001') < 0) {
            return text;
        }
        Matcher matcher = TOKEN.matcher(text);
        StringBuilder out = new StringBuilder();
        while (matcher.find()) {
            BNode node = nodes.get(matcher.group(1));
            String rendered = node == null ? matcher.group(1) : render(node, formatIri);
            matcher.appendReplacement(out, Matcher.quoteReplacement(rendered));
        }
        matcher.appendTail(out);
        return out.toString();
    }

    String render(Value filler, Function<String, String> formatIri) {
        return render(filler, formatIri, 0);
    }

    private String render(Value value, Function<String, String> formatIri, int depth) {
        if (value instanceof IRI iri) {
            String label = labels.get(iri);
            return label != null ? ClassRestrictionDisplay.name(label) : formatIri.apply(iri.stringValue());
        }
        if (value instanceof Literal literal) {
            return literalText(literal);
        }
        if (!(value instanceof Resource node) || depth > MAX_DEPTH || triples.filter(node, null, null).isEmpty()) {
            return value == null ? "" : formatIri.apply(value.stringValue());
        }
        Value datatype = object(node, OWL.ONDATATYPE);
        if (datatype != null) {
            List<String> facets = new ArrayList<>();
            for (Value facetNode : list(object(node, OWL.WITHRESTRICTIONS))) {
                if (facetNode instanceof Resource facetResource) {
                    triples.filter(facetResource, null, null).forEach(statement -> {
                        OWLFacet facet = OWLFacet.getFacet(org.semanticweb.owlapi.model.IRI.create(statement.getPredicate().stringValue()));
                        if (facet != null && statement.getObject() instanceof Literal bound) {
                            facets.add(facet.getSymbolicForm() + " " + literalText(bound));
                        }
                    });
                }
            }
            facets.sort(null);
            return render(datatype, formatIri, depth + 1) + (facets.isEmpty() ? "" : "[" + String.join(", ", facets) + "]");
        }
        Value members = object(node, OWL.INTERSECTIONOF);
        if (members != null) {
            return "(" + join(members, " and ", formatIri, depth) + ")";
        }
        members = object(node, OWL.UNIONOF);
        if (members != null) {
            return "(" + join(members, " or ", formatIri, depth) + ")";
        }
        members = object(node, OWL.ONEOF);
        if (members != null) {
            return "{" + join(members, ", ", formatIri, depth) + "}";
        }
        Value complement = object(node, OWL.COMPLEMENTOF);
        if (complement == null) {
            complement = object(node, DATATYPE_COMPLEMENT);
        }
        if (complement != null) {
            return "not " + render(complement, formatIri, depth + 1);
        }
        Value inverse = object(node, OWL.INVERSEOF);
        if (inverse != null) {
            return "inverse (" + render(inverse, formatIri, depth + 1) + ")";
        }
        Value property = object(node, OWL.ONPROPERTY);
        if (property != null) {
            return "(" + restriction(node, render(property, formatIri, depth + 1), formatIri, depth) + ")";
        }
        return formatIri.apply(node.stringValue());
    }

    private String restriction(Resource node, String property, Function<String, String> formatIri, int depth) {
        String[][] simple = {{OWL.SOMEVALUESFROM.stringValue(), "some"}, {OWL.ALLVALUESFROM.stringValue(), "only"},
                {OWL.HASVALUE.stringValue(), "value"}};
        for (String[] kind : simple) {
            Value filler = object(node, org.eclipse.rdf4j.model.util.Values.iri(kind[0]));
            if (filler != null) {
                return property + " " + kind[1] + " " + render(filler, formatIri, depth + 1);
            }
        }
        if (object(node, OWL.HASSELF) != null) {
            return property + " some Self";
        }
        String[][] counted = {{"minQualifiedCardinality", "min"}, {"maxQualifiedCardinality", "max"}, {"qualifiedCardinality", "exactly"},
                {"minCardinality", "min"}, {"maxCardinality", "max"}, {"cardinality", "exactly"}};
        for (String[] kind : counted) {
            Value count = object(node, org.eclipse.rdf4j.model.util.Values.iri(OWL.NAMESPACE + kind[0]));
            if (count != null) {
                Value filler = object(node, OWL.ONCLASS);
                if (filler == null) {
                    filler = object(node, OWL.ONDATARANGE);
                }
                return property + " " + kind[1] + " " + count.stringValue()
                        + (filler == null ? "" : " " + render(filler, formatIri, depth + 1));
            }
        }
        return property;
    }

    private String join(Value list, String separator, Function<String, String> formatIri, int depth) {
        List<String> parts = new ArrayList<>();
        for (Value member : list(list)) {
            parts.add(render(member, formatIri, depth + 1));
        }
        return String.join(separator, parts);
    }

    private List<Value> list(Value head) {
        List<Value> out = new ArrayList<>();
        Value cell = head;
        int guard = 0;
        while (cell instanceof Resource resource && !RDF.NIL.equals(cell) && guard++ < 1000) {
            Value first = object(resource, RDF.FIRST);
            if (first != null) {
                out.add(first);
            }
            cell = object(resource, RDF.REST);
        }
        return out;
    }

    private Value object(Resource subject, IRI predicate) {
        return Models.object(triples.filter(subject, predicate, null)).orElse(null);
    }

    static String literalText(Literal literal) {
        return XMLDatatypeUtil.isNumericDatatype(literal.getDatatype()) ? literal.getLabel() : NTriplesUtil.toNTriplesString(literal);
    }
}
