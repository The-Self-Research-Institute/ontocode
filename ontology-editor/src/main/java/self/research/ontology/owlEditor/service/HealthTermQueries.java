package self.research.ontology.owlEditor.service;

import java.util.ArrayList;
import java.util.Map;

final class HealthTermQueries {

    static final String DEPRECATED_IN_USE = "DEPRECATED_IN_USE";
    static final String LABEL_LANGUAGE = "LABEL_LANGUAGE";
    static final String DEPRECATED_PROPERTY = "http://www.w3.org/2002/07/owl#deprecated";
    static final String LABEL_PROPERTY = "http://www.w3.org/2000/01/rdf-schema#label";

    private static final String SKOS_PREF = "<http://www.w3.org/2004/02/skos/core#prefLabel>";

    private static final String TYPE_OF = """
            ?entity a ?owlType .
            FILTER(?owlType IN (owl:Class, owl:ObjectProperty, owl:DatatypeProperty, owl:AnnotationProperty, owl:NamedIndividual))
            BIND(IF(?owlType = owl:Class, "CLASS", IF(?owlType = owl:ObjectProperty, "OBJECT_PROPERTY",
                IF(?owlType = owl:DatatypeProperty, "DATA_PROPERTY",
                IF(?owlType = owl:AnnotationProperty, "ANNOTATION_PROPERTY", "INDIVIDUAL")))) AS ?entityType)
            """;

    private static final String DISPLAY = """
            OPTIONAL {
                ?entity (rdfs:label|%s) ?name .
                FILTER(isLiteral(?name))
                BIND(STR(?name) AS ?display)
            }
            """.formatted(SKOS_PREF);

    private HealthTermQueries() {
    }

    static String deprecatedInUse(int limit) {
        return """
                SELECT ?entity ?entityType ?uses (MIN(?display) AS ?entityLabel) WHERE {
                    {
                        SELECT ?entity (COUNT(DISTINCT ?user) AS ?uses) WHERE {
                            ?entity owl:deprecated ?flag .
                            FILTER(isIRI(?entity) && LCASE(STR(?flag)) IN ("true", "1"))
                            {
                                ?user ?link ?entity .
                                FILTER(?link NOT IN (owl:equivalentClass, owl:equivalentProperty, owl:sameAs, owl:inverseOf,
                                    owl:disjointWith, owl:propertyDisjointWith, owl:differentFrom, rdfs:seeAlso,
                                    rdfs:isDefinedBy, owl:annotatedSource, owl:annotatedTarget, owl:annotatedProperty))
                                FILTER NOT EXISTS { ?link a owl:AnnotationProperty }
                            } UNION {
                                ?user ?entity ?value .
                            }
                            FILTER(?user != ?entity)
                        }
                        GROUP BY ?entity
                    }
                """ + TYPE_OF + DISPLAY + """
                }
                GROUP BY ?entity ?entityType ?uses
                ORDER BY ?entity ?entityType
                LIMIT
                """ + limit;
    }

    static String labelLanguage(int limit) {
        return """
                SELECT ?entity ?entityType ?preferredTwice ?labelTwice ?mixedTags ?entityLabel WHERE {
                    {
                        SELECT ?entity (MAX(IF(?p = "pref" && ?n > 1, 1, 0)) AS ?preferredTwice)
                               (MAX(IF(?p = "label" && ?n > 1, 1, 0)) AS ?labelTwice)
                               (MAX(IF(?lang = "", 1, 0)) * MAX(IF(?lang != "", 1, 0)) AS ?mixedTags)
                               (MIN(?display) AS ?entityLabel) WHERE {
                            {
                                SELECT ?entity ?p ?lang (COUNT(DISTINCT STR(?l)) AS ?n) (MIN(STR(?l)) AS ?display) WHERE {
                                    { ?entity rdfs:label ?l . BIND("label" AS ?p) }
                                    UNION { ?entity %s ?l . BIND("pref" AS ?p) }
                                    FILTER(isLiteral(?l) && isIRI(?entity))
                                }
                                GROUP BY ?entity ?p (LANG(?l) AS ?lang)
                            }
                        }
                        GROUP BY ?entity
                        HAVING (MAX(IF(?n > 1, 1, 0)) + MAX(IF(?lang = "", 1, 0)) * MAX(IF(?lang != "", 1, 0)) > 0)
                    }
                """.formatted(SKOS_PREF) + TYPE_OF + """
                }
                ORDER BY ?entity ?entityType
                LIMIT
                """ + limit;
    }

    static String deprecatedMessage(Map<String, String> row) {
        String uses = row.getOrDefault("uses", "0");
        return "Marked deprecated but still used in " + uses + ("1".equals(uses) ? " place." : " places.");
    }

    static String labelMessage(Map<String, String> row) {
        var problems = new ArrayList<String>();
        if ("1".equals(row.get("preferredTwice"))) problems.add("two preferred labels share a language");
        if ("1".equals(row.get("labelTwice"))) problems.add("two labels share a language");
        if ("1".equals(row.get("mixedTags"))) problems.add("some labels have a language tag and some do not");
        String text = String.join("; ", problems);
        return text.isEmpty() ? "Label languages do not add up." : Character.toUpperCase(text.charAt(0)) + text.substring(1) + ".";
    }
}
