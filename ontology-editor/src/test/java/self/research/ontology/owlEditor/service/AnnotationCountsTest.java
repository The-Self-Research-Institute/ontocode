package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.query.QueryResults;
import org.eclipse.rdf4j.query.TupleQueryResult;
import org.eclipse.rdf4j.query.impl.IteratingTupleQueryResult;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.junit.jupiter.api.Test;

import java.io.StringReader;
import java.util.List;
import java.util.Random;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class AnnotationCountsTest {

    private static final String PREVIOUS_QUERY = """
        PREFIX rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#>
        PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
        PREFIX owl: <http://www.w3.org/2002/07/owl#>
        SELECT (COUNT(DISTINCT ?annProp) AS ?count) WHERE {
          {
            ?annProp a owl:AnnotationProperty .
          }
          UNION
          {
            ?s ?annProp ?o .
            FILTER(isLiteral(?o) || isIRI(?o))
            FILTER NOT EXISTS { ?annProp a owl:ObjectProperty }
            FILTER NOT EXISTS { ?annProp a owl:DatatypeProperty }
            FILTER NOT EXISTS { ?annProp a owl:Class }
            FILTER(STRSTARTS(STR(?annProp), "http://www.w3.org/2003/11/swrl#") = false)
            FILTER(?annProp NOT IN (
              rdf:type, rdfs:subClassOf, rdfs:subPropertyOf, rdfs:domain, rdfs:range,
              owl:equivalentClass, owl:disjointWith, owl:equivalentProperty, owl:inverseOf,
              owl:onProperty, owl:someValuesFrom, owl:allValuesFrom, owl:hasValue, owl:onClass, owl:onDataRange,
              owl:intersectionOf, owl:unionOf, owl:complementOf, owl:oneOf, owl:members, owl:distinctMembers,
              rdf:first, rdf:rest, owl:imports, owl:versionIRI, owl:sameAs, owl:differentFrom,
              owl:minCardinality, owl:maxCardinality, owl:cardinality,
              owl:minQualifiedCardinality, owl:maxQualifiedCardinality, owl:qualifiedCardinality,
              owl:propertyChainAxiom, owl:withRestrictions, owl:onDatatype,
              owl:annotatedSource, owl:annotatedProperty, owl:annotatedTarget,
              <http://www.w3.org/2001/XMLSchema#maxExclusive>,
              <http://www.w3.org/2001/XMLSchema#minExclusive>,
              <http://www.w3.org/2001/XMLSchema#maxInclusive>,
              <http://www.w3.org/2001/XMLSchema#minInclusive>,
              <http://www.w3.org/2001/XMLSchema#length>,
              <http://www.w3.org/2001/XMLSchema#minLength>,
              <http://www.w3.org/2001/XMLSchema#maxLength>,
              <http://www.w3.org/2001/XMLSchema#pattern>
            ))
          }
          FILTER(!isBlank(?annProp))
        }
        """;

    private static final String DATA = """
        @prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .
        @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
        @prefix owl: <http://www.w3.org/2002/07/owl#> .
        @prefix ex: <http://ex.org/> .
        @prefix swrl: <http://www.w3.org/2003/11/swrl#> .
        ex:declaredOnly a owl:AnnotationProperty .
        ex:declaredAndUsed a owl:AnnotationProperty .
        ex:A a owl:Class ; rdfs:label "A" ; rdfs:comment "a" ; ex:declaredAndUsed "x" ; ex:undeclaredLiteral "y" .
        ex:B a owl:Class ; rdfs:subClassOf ex:A ; ex:undeclaredIri ex:A ; ex:onlyBlank [ a ex:Thing ] .
        ex:op a owl:ObjectProperty . ex:dp a owl:DatatypeProperty .
        ex:i ex:op ex:j ; ex:dp "1" .
        ex:A ex:B "class used as predicate" .
        ex:rule swrl:body ex:A .
        ex:A owl:deprecated "true" .
        """;

    private static final String PREVIOUS_ASSERTION_QUERY = """
        PREFIX rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#>
        PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
        PREFIX owl: <http://www.w3.org/2002/07/owl#>
        SELECT (COUNT(*) AS ?count) WHERE {
          ?s ?annProp ?o .
          FILTER(isLiteral(?o) || isIRI(?o))
          FILTER(
            EXISTS { ?annProp a owl:AnnotationProperty }
            || ?annProp IN (
              rdfs:label, rdfs:comment, rdfs:seeAlso, rdfs:isDefinedBy,
              owl:deprecated, owl:versionInfo, owl:backwardCompatibleWith, owl:incompatibleWith, owl:priorVersion
            )
          )
          FILTER NOT EXISTS { ?annProp a owl:ObjectProperty }
          FILTER NOT EXISTS { ?annProp a owl:DatatypeProperty }
          FILTER NOT EXISTS {
            ?s a ?excludedType .
            VALUES ?excludedType {
              owl:Ontology owl:Axiom owl:Annotation
              owl:AllDisjointClasses owl:AllDisjointProperties
              owl:AllDifferent owl:NegativePropertyAssertion
            }
          }
          FILTER(STRSTARTS(STR(?annProp), "http://www.w3.org/2003/11/swrl#") = false)
          FILTER(?annProp NOT IN (
            rdf:type, rdfs:subClassOf, rdfs:subPropertyOf, rdfs:domain, rdfs:range,
            owl:equivalentClass, owl:disjointWith, owl:equivalentProperty, owl:inverseOf,
            owl:onProperty, owl:someValuesFrom, owl:allValuesFrom, owl:hasValue, owl:onClass, owl:onDataRange,
            owl:intersectionOf, owl:unionOf, owl:complementOf, owl:oneOf, owl:members, owl:distinctMembers,
            rdf:first, rdf:rest, owl:imports, owl:versionIRI, owl:sameAs, owl:differentFrom,
            owl:minCardinality, owl:maxCardinality, owl:cardinality,
            owl:minQualifiedCardinality, owl:maxQualifiedCardinality, owl:qualifiedCardinality,
            owl:propertyChainAxiom, owl:withRestrictions, owl:onDatatype,
            owl:annotatedSource, owl:annotatedProperty, owl:annotatedTarget
          ))
        }
        """;

    private static int previous(SailRepository repo, String query) {
        try (var connection = repo.getConnection(); TupleQueryResult rows = connection.prepareTupleQuery(query).evaluate()) {
            return Integer.parseInt(rows.next().getValue("count").stringValue());
        }
    }

    private static AnnotationCounts counts(SailRepository repo) {
        SparqlDatasetService data = mock(SparqlDatasetService.class);
        when(data.execSelectInProjectGraph(anyString(), anyString())).thenAnswer(call -> {
            try (var connection = repo.getConnection();
                 TupleQueryResult rows = connection.prepareTupleQuery(call.<String>getArgument(1)).evaluate()) {
                return new IteratingTupleQueryResult(rows.getBindingNames(), QueryResults.asList(rows));
            }
        });
        return new AnnotationCounts(data);
    }

    private static SailRepository store(String turtle) throws Exception {
        SailRepository repo = new SailRepository(new MemoryStore());
        try (var connection = repo.getConnection()) {
            connection.add(new StringReader(turtle), "", RDFFormat.TURTLE);
        }
        return repo;
    }

    @Test
    void countsExactlyWhatThePreviousQueriesCounted() throws Exception {
        SailRepository repo = store(DATA);

        assertEquals(7, counts(repo).properties("p"));
        assertEquals(previous(repo, PREVIOUS_QUERY), counts(repo).properties("p"));
        assertEquals(previous(repo, PREVIOUS_ASSERTION_QUERY), counts(repo).assertions("p"));
        repo.shutDown();
    }

    @Test
    void anEmptyGraphCountsZero() throws Exception {
        SailRepository repo = store("");

        assertEquals(0, counts(repo).properties("p"));
        assertEquals(0, counts(repo).assertions("p"));
        repo.shutDown();
    }

    @Test
    void agreesWithThePreviousQueriesOnFortyMixedOntologies() throws Exception {
        String[] predicates = {"rdfs:label", "rdfs:comment", "rdfs:seeAlso", "owl:deprecated", "owl:versionInfo", "ex:p0", "ex:p1", "ex:p2",
                "ex:p3", "ex:p4", "ex:p5", "rdfs:subClassOf", "owl:annotatedTarget", "swrl:body", "xsd:minLength", "owl:priorVersion"};
        String[] types = {"owl:Class", "owl:ObjectProperty", "owl:DatatypeProperty", "owl:AnnotationProperty", "owl:Ontology", "owl:Axiom",
                "owl:Annotation", "owl:AllDifferent", "owl:NegativePropertyAssertion", "owl:NamedIndividual"};
        int assertions = 0;
        for (int seed = 0; seed < 40; seed++) {
            Random random = new Random(seed);
            StringBuilder text = new StringBuilder(DATA.substring(0, DATA.indexOf("ex:declaredOnly")));
            text.append("@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .\n");
            for (int i = 0; i < 6; i++) {
                for (int t = random.nextInt(3); t > 0; t--) {
                    text.append("ex:p").append(i).append(" a ").append(types[random.nextInt(4)]).append(" .\n");
                }
            }
            for (String builtIn : List.of("rdfs:label", "rdfs:subClassOf", "owl:priorVersion", "swrl:body")) {
                if (random.nextInt(4) == 0) {
                    text.append(builtIn).append(" a ").append(types[1 + random.nextInt(3)]).append(" .\n");
                }
            }
            for (int i = 0; i < 60; i++) {
                String subject = random.nextInt(5) == 0 ? "_:s" + random.nextInt(8) : "ex:s" + random.nextInt(20);
                String object = switch (random.nextInt(4)) {
                    case 0 -> "ex:s" + random.nextInt(20);
                    case 1 -> "_:o" + random.nextInt(5);
                    case 2 -> "\"text " + random.nextInt(9) + "\"@en";
                    default -> String.valueOf(random.nextInt(9));
                };
                text.append(subject).append(' ').append(predicates[random.nextInt(predicates.length)]).append(' ').append(object).append(" .\n");
                if (random.nextInt(4) == 0) {
                    text.append(subject).append(" a ").append(types[random.nextInt(types.length)]).append(" .\n");
                }
            }
            SailRepository repo = store(text.toString());

            assertEquals(previous(repo, PREVIOUS_QUERY), counts(repo).properties("p"), "properties, seed " + seed);
            assertEquals(previous(repo, PREVIOUS_ASSERTION_QUERY), counts(repo).assertions("p"), "assertions, seed " + seed);
            assertions += counts(repo).assertions("p");
            repo.shutDown();
        }
        assertTrue(assertions > 200, "only " + assertions + " assertions compared");
    }
}
