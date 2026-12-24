package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.Value;
import org.eclipse.rdf4j.query.BindingSet;

final class SparqlRows {

    private SparqlRows() {
    }

    static String resourceOrBlank(BindingSet row, String var) {
        Value value = row.getValue(var);
        return value != null && value.isBNode() ? "_:" + value.stringValue() : resource(row, var);
    }

    static String resource(BindingSet row, String var) {
        Value value = row.getValue(var);
        return value != null && value.isIRI() ? value.stringValue() : null;
    }

    static String literal(BindingSet row, String var) {
        Value value = row.getValue(var);
        return value != null && value.isLiteral() ? value.stringValue() : "";
    }

    static String localName(String iri) {
        if (iri == null || iri.isBlank()) {
            return "";
        }
        int idx = Math.max(iri.lastIndexOf('#'), iri.lastIndexOf('/'));
        return idx >= 0 && idx < iri.length() - 1 ? iri.substring(idx + 1) : iri;
    }
}
