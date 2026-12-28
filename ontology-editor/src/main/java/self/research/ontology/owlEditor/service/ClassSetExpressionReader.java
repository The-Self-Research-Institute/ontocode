package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.Value;
import org.eclipse.rdf4j.query.BindingSet;
import org.eclipse.rdf4j.query.TupleQueryResult;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import self.research.ontology.owlEditor.dto.OntologyDto;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static self.research.ontology.owlEditor.service.SparqlRows.literal;
import static self.research.ontology.owlEditor.service.SparqlRows.localName;
import static self.research.ontology.owlEditor.service.SparqlRows.resource;

final class ClassSetExpressionReader {

    private static final Logger log = LoggerFactory.getLogger(ClassSetExpressionReader.class);
    private static final String PREFIXES = """
        PREFIX rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#>
        PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
        PREFIX owl: <http://www.w3.org/2002/07/owl#>
        """;

    private static final int OWNER_LIMIT = 500;

    private final SparqlDatasetService datasetService;

    ClassSetExpressionReader(SparqlDatasetService datasetService) {
        this.datasetService = datasetService;
    }

    private static String ownedBy(Map<String, OntologyDto.TreeNode> nodes) {
        return "VALUES ?c { " + EntityTextLookup.values(nodes.keySet()) + "} VALUES ?owns { rdfs:subClassOf owl:equivalentClass } ?c ?owns ?bnode .";
    }

    void addTo(String projectId, Map<String, OntologyDto.TreeNode> nodeMap) {
        if (nodeMap.isEmpty()) return;
        if (datasetService.isLargeOrUnknownGraph(projectId, 500_000L)) {
            log.info("⏭️ [PERF] attachClassExpressions skipped for large graph (>=500k triples), project {}", projectId);
            return;
        }
        long start = System.currentTimeMillis();
        String query = PREFIXES + """
            SELECT ?c ?rel ?bnode ?member ?memberLabel ?exprType WHERE {
              %s
              {
                { ?bnode owl:intersectionOf ?list . BIND("intersection" AS ?exprType) }
                UNION
                { ?bnode owl:unionOf ?list . BIND("union" AS ?exprType) }
                ?list rdf:rest*/rdf:first ?member .
                FILTER(isIRI(?member))
              }
              UNION
              {
                ?bnode owl:complementOf ?member . BIND("complement" AS ?exprType)
                FILTER(isIRI(?member))
              }
              UNION
              {
                ?bnode owl:oneOf ?list . BIND("oneOf" AS ?exprType)
                ?list rdf:rest*/rdf:first ?member .
                FILTER(isIRI(?member))
              }
              FILTER(isBlank(?bnode))
              {
                ?c rdfs:subClassOf ?bnode . BIND("subClassOf" AS ?rel)
              } UNION {
                ?c owl:equivalentClass ?bnode . BIND("equivalentClass" AS ?rel)
              }
              FILTER(isIRI(?c))
              OPTIONAL { ?member rdfs:label ?memberLabel }
            }
            LIMIT 5000
            """.replace("%s", nodeMap.size() > OWNER_LIMIT ? "" : ownedBy(nodeMap));

        try {
            TupleQueryResult rs = PreferredNames.selectInProjectGraph(datasetService, projectId, query);
            Map<String, OntologyDto.ClassExpressionDto> byKey = new LinkedHashMap<>();
            Map<String, List<String>> operandLabelsByKey = new LinkedHashMap<>();

            while (rs.hasNext()) {
                BindingSet sol = rs.next();
                String classIri = resource(sol, "c");
                String memberIri = resource(sol, "member");
                String exprType = literal(sol, "exprType");
                String rel = literal(sol, "rel");
                Value bnodeVal = sol.getValue("bnode");
                if (classIri == null || memberIri == null || exprType.isBlank() || bnodeVal == null) continue;

                OntologyDto.TreeNode owner = nodeMap.get(classIri);
                if (owner == null) continue;

                String key = classIri + "|" + bnodeVal.stringValue();
                OntologyDto.ClassExpressionDto expr = byKey.get(key);
                if (expr == null) {
                    expr = new OntologyDto.ClassExpressionDto();
                    expr.setId(classIri + "#expr-" + exprType + "-" + byKey.size());
                    expr.setExpressionType(exprType);
                    expr.setAxiomType(rel);
                    expr.setOperands(new ArrayList<>());
                    byKey.put(key, expr);
                    operandLabelsByKey.put(key, new ArrayList<>());

                    List<OntologyDto.ClassExpressionDto> list = owner.getClassExpressions();
                    if (list == null) {
                        list = new ArrayList<>();
                        owner.setClassExpressions(list);
                    }
                    list.add(expr);
                }

                boolean seen = false;
                for (Map<String, String> op : expr.getOperands()) {
                    if (memberIri.equals(op.get("iri"))) { seen = true; break; }
                }
                if (!seen) {
                    String memberLabel = literal(sol, "memberLabel");
                    if (memberLabel.isBlank()) memberLabel = localName(memberIri);
                    Map<String, String> operand = new LinkedHashMap<>();
                    operand.put("iri", memberIri);
                    operand.put("label", memberLabel);
                    expr.getOperands().add(operand);
                    operandLabelsByKey.get(key).add(memberLabel);
                }
            }
            for (Map.Entry<String, OntologyDto.ClassExpressionDto> entry : byKey.entrySet()) {
                OntologyDto.ClassExpressionDto expr = entry.getValue();
                List<String> labels = operandLabelsByKey.get(entry.getKey());
                switch (expr.getExpressionType()) {
                    case "union" -> expr.setDefinition(String.join(" or ", labels));
                    case "intersection" -> expr.setDefinition(String.join(" and ", labels));
                    case "complement" -> expr.setDefinition("not " + (labels.isEmpty() ? "?" : labels.get(0)));
                    case "oneOf" -> expr.setDefinition("{" + String.join(", ", labels) + "}");
                    default -> expr.setDefinition(String.join(", ", labels));
                }
            }
            log.info("⏱️ [PERF] attachClassExpressions: {} expressions in {}ms for project {}",
                    byKey.size(), System.currentTimeMillis() - start, projectId);
        } catch (Exception e) {
            log.warn("Could not attach class expressions for project {} after {}ms: {}",
                    projectId, System.currentTimeMillis() - start, e.getMessage());
        }
    }
}
