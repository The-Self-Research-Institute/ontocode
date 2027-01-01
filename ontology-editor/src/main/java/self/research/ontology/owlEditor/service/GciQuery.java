package self.research.ontology.owlEditor.service;

final class GciQuery {

    static final int MANY_USES = 100;
    private static final String PARTS = "rdf:first|rdf:rest|owl:intersectionOf|owl:unionOf|owl:complementOf"
            + "|owl:someValuesFrom|owl:allValuesFrom|owl:onClass";
    private static final String PART_OF = "^" + PARTS.replace("|", "|^");

    private GciQuery() {
    }

    private static String uses(String compared, String classIri) {
        return "{ SELECT (COUNT(*) AS ?uses) WHERE { { SELECT ?use WHERE { ?use %1$s <%2$s> } LIMIT %3$d } } HAVING (COUNT(*) %4$s %3$d) }"
                .formatted(PARTS, classIri, MANY_USES, compared);
    }

    static String of(String classIri) {
        return """
            SELECT ?subExpr ?superClass ?superClassLabel %7$s WHERE {
              { SELECT DISTINCT ?subExpr ?superClass WHERE {
                  {
                    ?subExpr rdfs:subClassOf <%1$s> . BIND(<%1$s> AS ?superClass)
                  } UNION {
                    %3$s
                    <%1$s> (%5$s)+ ?subExpr . ?subExpr rdfs:subClassOf ?superClass .
                  } UNION {
                    %4$s
                    ?subExpr rdfs:subClassOf ?superClass . FILTER(isBlank(?subExpr)) ?subExpr (%6$s)+ <%1$s> .
                  }
                  FILTER(isBlank(?subExpr))
              } }
              OPTIONAL { ?superClass rdfs:label ?superClassLabel }
              OPTIONAL {
                {
                  { ?subExpr owl:intersectionOf ?list . BIND("intersection" AS ?exprType) }
                  UNION
                  { ?subExpr owl:unionOf ?list . BIND("union" AS ?exprType) }
                  ?list rdf:rest*/rdf:first ?member .
                }
                UNION
                { ?subExpr owl:complementOf ?member . BIND("complement" AS ?exprType) }
                UNION
                { ?subExpr owl:onProperty ?soloProperty . BIND(?subExpr AS ?member) BIND("restriction" AS ?exprType) }
                %2$s
              }
            }
            LIMIT 500
            """.formatted(classIri, ClassGroupText.MEMBER, uses("<", classIri), uses("=", classIri), PART_OF, PARTS, ClassGroupText.VARS);
    }
}
