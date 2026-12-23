package self.research.ontology.owlEditor.controller;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import org.eclipse.rdf4j.model.BNode;
import org.eclipse.rdf4j.model.Literal;
import org.eclipse.rdf4j.model.Value;
import org.eclipse.rdf4j.model.vocabulary.XSD;
import org.eclipse.rdf4j.query.BindingSet;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.springframework.http.ResponseEntity;
import self.research.ontology.owlEditor.service.SparqlGraphSerializer;
import self.research.ontology.owlEditor.service.SparqlRunPager;
import self.research.ontology.owlEditor.service.SparqlRunStore;
import self.research.ontology.owlEditor.service.SparqlUserQueryResult;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

final class SparqlResponses {

    private SparqlResponses() {}

    record SparqlHead(List<String> vars) {}
    @JsonInclude(JsonInclude.Include.NON_NULL)
    record SparqlQueryResponse(String type, SparqlHead head, List<String> vars, List<Map<String, String>> results,
                               List<Map<String, Map<String, String>>> bindings, long executionTime, Boolean truncated) {}
    record SparqlBooleanResponse(String type, @JsonProperty("boolean") boolean value,
                                 long executionTime) {}
    @JsonInclude(JsonInclude.Include.NON_NULL)
    record SparqlGraphResponse(String type, String format, String content, long tripleCount, Long totalTriples,
                               boolean truncated, long executionTime) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    record SparqlPagedResponse(String type, SparqlHead head, List<String> vars, List<Map<String, String>> results,
                               List<Map<String, Map<String, String>>> bindings, Long executionTime, Boolean truncated,
                               String runId, long totalRows, boolean totalRowsExact, int rowLimit, boolean bytesCapped,
                               int pageSize, int rowCount, int offset, int nextOffset, int filteredRows,
                               int storedRows, boolean pageBytesCapped) {}

    static ResponseEntity<?> select(SparqlUserQueryResult.Select select, long executionTime) {
        List<String> vars = select.vars();
        List<Map<String, String>> rows = new ArrayList<>();
        List<Map<String, Map<String, String>>> bindings = new ArrayList<>();
        for (BindingSet sol : select.rows()) {
            Map<String, String> row = new LinkedHashMap<>();
            Map<String, Map<String, String>> binding = new LinkedHashMap<>();
            for (String var : vars) {
                Value value = sol.hasBinding(var) ? sol.getValue(var) : null;
                row.put(var, toValue(value));
                if (value != null) {
                    binding.put(var, toBinding(value));
                }
            }
            rows.add(row);
            bindings.add(binding);
        }
        ResponseEntity.BodyBuilder ok = ResponseEntity.ok();
        if (select.truncated()) {
            ok.header(SparqlQueryController.TRUNCATED_HEADER, "true");
        }
        return ok.body(new SparqlQueryResponse("select", new SparqlHead(vars), vars, rows, bindings,
                executionTime, select.truncated() ? Boolean.TRUE : null));
    }

    static ResponseEntity<?> graph(SparqlUserQueryResult.Graph graph, RDFFormat format, long startTime) throws Exception {
        String content = SparqlGraphSerializer.serialize(graph.statements(), graph.namespaces(), format);
        SparqlGraphResponse body = new SparqlGraphResponse("graph", SparqlGraphSerializer.formatName(format),
                content, graph.statements().size(), graph.truncated() ? null : (long) graph.statements().size(),
                graph.truncated(), System.currentTimeMillis() - startTime);
        ResponseEntity.BodyBuilder ok = ResponseEntity.ok();
        if (graph.truncated()) {
            ok.header(SparqlQueryController.TRUNCATED_HEADER, "true");
        }
        return ok.body(body);
    }

    static ResponseEntity<?> page(SparqlRunStore.Entry entry, SparqlRunPager.Page page, int pageSize,
                                  Long executionMs) {
        List<String> vars = entry.vars();
        List<Map<String, String>> rows = new ArrayList<>(page.rows().size());
        List<Map<String, Map<String, String>>> bindings = new ArrayList<>(page.rows().size());
        for (String[] cells : page.rows()) {
            Map<String, String> row = new LinkedHashMap<>();
            Map<String, Map<String, String>> binding = new LinkedHashMap<>();
            for (int i = 0; i < vars.size(); i++) {
                Value value = SparqlRunStore.decode(cells[i]);
                row.put(vars.get(i), toValue(value));
                if (value != null) {
                    binding.put(vars.get(i), toBinding(value));
                }
            }
            rows.add(row);
            bindings.add(binding);
        }
        SparqlRunStore.Meta meta = entry.meta();
        SparqlPagedResponse body = new SparqlPagedResponse("select", new SparqlHead(vars), vars, rows, bindings,
                executionMs, meta.truncated() ? Boolean.TRUE : null, entry.id(), meta.totalRows(),
                meta.totalRowsExact(), meta.rowLimit(), meta.bytesCapped(), pageSize, rows.size(), page.offset(),
                page.nextOffset(), page.filteredRows(), entry.rows().length, page.pageBytesCapped());
        ResponseEntity.BodyBuilder ok = ResponseEntity.ok();
        if (meta.truncated()) {
            ok.header(SparqlQueryController.TRUNCATED_HEADER, "true");
        }
        return ok.body(body);
    }

    static Map<String, String> toBinding(Value node) {
        Map<String, String> out = new LinkedHashMap<>();
        if (node.isIRI()) {
            out.put("type", "uri");
            out.put("value", node.stringValue());
        } else if (node.isBNode()) {
            out.put("type", "bnode");
            out.put("value", ((BNode) node).getID());
        } else {
            Literal lit = (Literal) node;
            out.put("type", "literal");
            out.put("value", lit.getLabel());
            if (lit.getLanguage().isPresent()) {
                out.put("xml:lang", lit.getLanguage().get());
            } else if (!XSD.STRING.equals(lit.getDatatype())) {
                out.put("datatype", lit.getDatatype().stringValue());
            }
        }
        return out;
    }

    private static String toValue(Value node) {
        if (node == null) {
            return null;
        }
        if (node.isLiteral()) {
            return node.stringValue();
        }
        if (node.isIRI()) {
            return node.stringValue();
        }
        return node.toString();
    }
}
