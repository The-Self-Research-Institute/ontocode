package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.vocabulary.RDFS;
import org.eclipse.rdf4j.query.BindingSet;
import org.eclipse.rdf4j.query.QueryResults;
import org.eclipse.rdf4j.query.TupleQueryResult;
import org.eclipse.rdf4j.repository.Repository;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.repository.sparql.SPARQLRepository;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class PreferredNamesTest {

    private static final String PREFIXES = "PREFIX rdfs: <" + RDFS.NAMESPACE + ">\n";
    private static final String DATA = PREFIXES + """
            INSERT DATA {
              <http://ex/heart> rdfs:label "Coeur"@fr , "Heart"@en , "Herz"@de ; rdfs:subClassOf <http://ex/organ> .
              <http://ex/lung> rdfs:label "Lunge"@de , "Poumon"@fr ; rdfs:subClassOf <http://ex/organ> .
              <http://ex/skin> rdfs:label "Zz skin" , "Aa skin"@en ; rdfs:subClassOf <http://ex/organ> .
              <http://ex/eye> rdfs:subClassOf <http://ex/organ> .
              <http://ex/odd> rdfs:label <http://ex/notText> , "Odd"@en ; rdfs:subClassOf <http://ex/organ> .
              <http://ex/organ> rdfs:label "Organ"@en-GB , "Orgue"@fr .
            }""";
    private Repository store;
    private final SparqlDatasetService datasets = mock(SparqlDatasetService.class);

    @BeforeEach
    void open() {
        String fuseki = System.getenv("FUSEKI_URL");
        store = fuseki == null ? new SailRepository(new MemoryStore()) : new SPARQLRepository(fuseki + "/sparql", fuseki + "/update");
        store.init();
        update("DELETE WHERE { ?s ?p ?o }");
        update(DATA);
        when(datasets.execSelect(anyString(), anyString())).thenAnswer(call -> run(call.getArgument(1)));
    }

    @AfterEach
    void close() {
        update("DELETE WHERE { ?s ?p ?o }");
        store.shutDown();
    }

    @Test
    void everyRowOfAClassCarriesItsBestName() {
        assertEquals(List.of("eye -", "heart Heart", "lung Lunge", "odd Odd", "skin Zz skin"), rows("""
                SELECT DISTINCT ?c ?label WHERE { ?c rdfs:subClassOf ?p . OPTIONAL { ?c rdfs:label ?label . FILTER(isLiteral(?label)) } }
                """).stream().sorted().toList());
    }

    @Test
    void groupedQueriesGetTheBestNameToo() {
        assertEquals(List.of("eye -", "heart Heart", "lung Lunge", "odd Odd", "skin Zz skin"), rows("""
                SELECT ?c (SAMPLE(?l) AS ?label) WHERE { ?c rdfs:subClassOf ?p . OPTIONAL { ?c rdfs:label ?l } } GROUP BY ?c
                """).stream().sorted().toList());
    }

    @Test
    void sortingByNameUsesTheNameThatIsShown() {
        List<String> byName = List.of("eye -", "heart Heart", "lung Lunge", "odd Odd", "skin Zz skin");
        assertEquals(byName, rows("""
                SELECT DISTINCT ?c ?label WHERE { ?c rdfs:subClassOf ?p . OPTIONAL { ?c rdfs:label ?label . FILTER(isLiteral(?label)) } }
                ORDER BY ?label
                """));
        assertEquals(List.of("heart Heart", "eye -", "lung Lunge", "odd Odd", "skin Zz skin"), rows("""
                SELECT ?c (SAMPLE(?l) AS ?label) WHERE { ?c rdfs:subClassOf ?p . OPTIONAL { ?c rdfs:label ?l } } GROUP BY ?c
                ORDER BY COALESCE(LCASE(?label), STR(?c))
                """));
    }

    @Test
    void namesOfAFixedClassAndOfTwoClassesInOneRowAreChosenSeparately() {
        assertEquals(List.of("Heart"), column("SELECT DISTINCT ?label WHERE { <http://ex/heart> rdfs:label ?label }", "label"));
        List<BindingSet> both = QueryResults.asList(PreferredNames.select(datasets, "p", PREFIXES + """
                SELECT DISTINCT ?c ?p ?cl ?pl WHERE {
                  VALUES ?c { <http://ex/lung> } ?c rdfs:subClassOf ?p . OPTIONAL { ?c rdfs:label ?cl } OPTIONAL { ?p rdfs:label ?pl } }"""));
        assertEquals(1, both.size());
        assertEquals("Lunge", both.get(0).getValue("cl").stringValue());
        assertEquals("Organ", both.get(0).getValue("pl").stringValue());
    }

    @Test
    void queriesThatDoNotReadNamesAreLeftAlone() {
        String query = "SELECT (SAMPLE(?x) AS ?any) WHERE { ?c rdfs:comment ?x } ORDER BY ?any";
        assertSame(query, PreferredNames.Reads.of(query).query());
        TupleQueryResult rows = mock(TupleQueryResult.class);
        assertSame(rows, PreferredNames.Reads.of(query).choose(rows));
    }

    private List<String> rows(String query) {
        return QueryResults.asList(PreferredNames.select(datasets, "p", PREFIXES + query)).stream().map(row ->
                row.getValue("c").stringValue().substring("http://ex/".length()) + " "
                        + (row.hasBinding("label") ? row.getValue("label").stringValue() : "-")).toList();
    }

    private List<String> column(String query, String name) {
        return QueryResults.asList(PreferredNames.select(datasets, "p", PREFIXES + query)).stream()
                .map(row -> row.getValue(name).stringValue()).toList();
    }

    private TupleQueryResult run(String query) {
        try (RepositoryConnection connection = store.getConnection(); TupleQueryResult rows = connection.prepareTupleQuery(query).evaluate()) {
            List<String> columns = rows.getBindingNames();
            return new SimpleTupleQueryResult(columns, QueryResults.asList(rows));
        }
    }

    private void update(String text) {
        try (RepositoryConnection connection = store.getConnection()) {
            connection.prepareUpdate(text).execute();
        }
    }
}
