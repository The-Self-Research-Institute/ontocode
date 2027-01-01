package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.query.QueryResults;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.repository.sail.SailRepositoryConnection;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.io.StringReader;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ProjectGraphBlockTest {

    private static final String PREFIXES = "PREFIX : <http://ex/> PREFIX owl: <http://www.w3.org/2002/07/owl#> "
            + "PREFIX rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#> ";
    private static final String OWN = "urn:own";
    private static final String IMPORT = "urn:import";

    private final SailRepository repo = new SailRepository(new MemoryStore());
    private SailRepositoryConnection connection;

    @BeforeEach
    void store() throws Exception {
        connection = repo.getConnection();
        load(OWN, """
                :A a owl:Class ; rdfs:label "a" ; rdfs:subClassOf :B , [ a owl:Restriction ; owl:onProperty :p ; owl:someValuesFrom :C ] .
                :B a owl:Class ; owl:equivalentClass [ owl:intersectionOf ( :A :C ) ] .
                :C a owl:Class .
                """);
        load(IMPORT, ":A rdfs:label \"imported a\" . :D a owl:Class .");
        load("urn:other-project", ":A rdfs:label \"secret\" . :Secret a owl:Class ; rdfs:subClassOf :A .");
    }

    @AfterEach
    void close() {
        connection.close();
        repo.shutDown();
    }

    private void load(String graph, String turtle) throws Exception {
        String prefixes = PREFIXES.replaceAll("PREFIX (\\S+) (\\S+)", "@prefix $1 $2 .");
        connection.add(new StringReader(prefixes + turtle), "", RDFFormat.TURTLE, repo.getValueFactory().createIRI(graph));
    }

    private Map<String, Long> rows(String query) {
        return QueryResults.asList(connection.prepareTupleQuery(query).evaluate()).stream()
                .map(row -> row.toString().replaceAll("_:[^;\\]]+", "blank"))
                .collect(Collectors.groupingBy(Function.identity(), Collectors.counting()));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "SELECT ?c ?text WHERE { ?c a owl:Class . FILTER(isIRI(?c)) OPTIONAL { ?c rdfs:label ?text } } LIMIT 100",
            "SELECT DISTINCT ?c WHERE { ?any rdfs:subClassOf ?c . FILTER(isIRI(?c)) }",
            "SELECT ?c ?k ?v WHERE { VALUES ?c { :A :B } VALUES ?rel { rdfs:subClassOf owl:equivalentClass } ?c ?rel ?r . ?r ?k ?v }",
            "SELECT ?c ?m WHERE { ?c owl:equivalentClass ?r . ?r owl:intersectionOf ?l . ?l rdf:rest*/rdf:first ?m }",
            "SELECT ?c WHERE { ?c a owl:Class . FILTER NOT EXISTS { ?x rdfs:subClassOf ?c } }",
            "SELECT (COUNT(DISTINCT ?c) AS ?n) WHERE { ?c a owl:Class }"
    })
    void oneGraphGivesTheSameRowsAsBefore(String query) {
        String before = SparqlDatasetService.scopedTo(List.of(OWN), PREFIXES + query, false);
        String now = SparqlDatasetService.scopedTo(List.of(OWN), PREFIXES + query, true);

        assertTrue(now.contains("GRAPH <urn:own>"));
        assertFalse(now.contains("FROM"));
        assertFalse(rows(before).isEmpty());
        assertEquals(rows(before), rows(now));
        assertTrue(rows(now).keySet().stream().noneMatch(row -> row.toLowerCase().contains("secret")));
    }

    @Test
    void severalGraphsStillUseTheCombinedView() {
        String query = PREFIXES + "SELECT ?c ?text WHERE { ?c a owl:Class . ?c rdfs:label ?text }";

        String now = SparqlDatasetService.scopedTo(List.of(OWN, IMPORT), query, true);

        assertEquals(SparqlDatasetService.scopedTo(List.of(OWN, IMPORT), query, false), now);
        assertEquals(2, rows(now).size());
    }
}
