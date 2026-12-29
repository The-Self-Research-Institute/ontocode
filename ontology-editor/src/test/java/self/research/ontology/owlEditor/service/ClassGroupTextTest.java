package self.research.ontology.owlEditor.service;

import org.apache.jena.graph.Node;
import org.apache.jena.query.QueryExecution;
import org.apache.jena.query.QueryFactory;
import org.apache.jena.rdf.model.Model;
import org.apache.jena.rdf.model.ModelFactory;
import org.apache.jena.riot.Lang;
import org.apache.jena.riot.RDFParser;
import org.apache.jena.sparql.algebra.Algebra;
import org.eclipse.rdf4j.model.BNode;
import org.eclipse.rdf4j.model.Value;
import org.eclipse.rdf4j.model.ValueFactory;
import org.eclipse.rdf4j.model.impl.SimpleValueFactory;
import org.eclipse.rdf4j.query.BindingSet;
import org.eclipse.rdf4j.query.QueryResults;
import org.eclipse.rdf4j.query.TupleQueryResult;
import org.eclipse.rdf4j.query.impl.MapBindingSet;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

import java.io.StringReader;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ClassGroupTextTest {

    private static final ValueFactory VALUES = SimpleValueFactory.getInstance();
    private static final String TTL = """
            @prefix : <http://ex/> .
            @prefix owl: <http://www.w3.org/2002/07/owl#> .
            @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
            @prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
            :hasTopping a owl:ObjectProperty ; rdfs:label "hasTopping" .
            :hasSpice a owl:ObjectProperty ; rdfs:label "hasSpice" .
            :Cheese a owl:Class ; rdfs:label "Cheese" .
            :Pepper a owl:Class ; rdfs:label "Pepper" .
            :Pizza a owl:Class ; rdfs:label "Pizza" .
            :Fancy a owl:Class ; rdfs:label "Fancy" ;
              rdfs:subClassOf [ a owl:Class ; owl:intersectionOf ( :Pizza [ a owl:Class ; owl:unionOf ( :Cheese :Pepper ) ] ) ] ,
                [ a owl:Class ; owl:complementOf [ a owl:Class ; owl:unionOf ( :Cheese :Pepper ) ] ] ,
                [ a owl:Class ; owl:unionOf ( :Pepper [ a owl:Restriction ; owl:onProperty :hasSpice ; owl:maxCardinality 3 ] ) ] ,
                [ a owl:Restriction ; owl:onProperty :hasTopping ; owl:cardinality 1 ] ;
              owl:equivalentClass [ a owl:Class ; owl:intersectionOf ( :Pizza [ a owl:Restriction ; owl:onProperty :hasTopping ;
                owl:someValuesFrom [ a owl:Class ; owl:unionOf ( :Cheese :Pepper ) ] ] ) ] .
            :VeryFancy a owl:Class ; rdfs:label "VeryFancy" ; rdfs:subClassOf :Fancy .
            [ a owl:Class ; owl:intersectionOf ( :Pizza [ a owl:Class ; owl:complementOf :Cheese ] ) ] rdfs:subClassOf :Fancy .
            """;
    private static final List<String> SUPERCLASSES = List.of("Pepper or hasSpice max 3", "Pizza and (Cheese or Pepper)",
            "hasTopping exactly 1", "not (Cheese or Pepper)");
    private static final String DEFINITION = "Pizza and hasTopping some (Cheese or Pepper)";

    enum Store { RDF4J, JENA }

    private final List<String> questions = Collections.synchronizedList(new ArrayList<>());
    private final List<Integer> answers = Collections.synchronizedList(new ArrayList<>());

    private Map<String, Object> details(Store store, String ttl, String name) throws Exception {
        Function<String, TupleQueryResult> ask = store == Store.JENA ? jena(ttl) : rdf4j(ttl);
        SparqlDatasetService reads = mock(SparqlDatasetService.class);
        when(reads.execSelect(eq("p"), anyString())).thenAnswer(call -> answer(ask, call.getArgument(1)));
        when(reads.execSelectInProjectGraph(eq("p"), anyString())).thenAnswer(call -> answer(ask, call.getArgument(1)));
        return new OntologyQueryService(reads, mock(TopLevelClassCacheService.class)).classDetails("p", "http://ex/" + name);
    }

    private TupleQueryResult answer(Function<String, TupleQueryResult> ask, String question) {
        TupleQueryResult found = ask.apply(question);
        List<String> names = found.getBindingNames();
        List<BindingSet> rows = new ArrayList<>();
        Map<Value, BNode> named = new HashMap<>();
        while (found.hasNext()) {
            MapBindingSet row = new MapBindingSet();
            found.next().forEach(part -> row.setBinding(part.getName(), part.getValue() instanceof BNode node
                    ? named.computeIfAbsent(node, key -> VALUES.createBNode("b" + named.size())) : part.getValue()));
            rows.add(row);
        }
        questions.add(question);
        answers.add(rows.size());
        return new SimpleTupleQueryResult(names, rows);
    }

    private static Function<String, TupleQueryResult> rdf4j(String ttl) throws Exception {
        SailRepository store = new SailRepository(new MemoryStore());
        try (RepositoryConnection data = store.getConnection()) {
            data.add(new StringReader(ttl), "", RDFFormat.TURTLE);
        }
        return question -> {
            try (RepositoryConnection data = store.getConnection(); TupleQueryResult rows = data.prepareTupleQuery(question).evaluate()) {
                List<String> names = rows.getBindingNames();
                return new SimpleTupleQueryResult(names, QueryResults.asList(rows));
            }
        };
    }

    private static Function<String, TupleQueryResult> jena(String ttl) {
        Model data = ModelFactory.createDefaultModel();
        RDFParser.fromString(ttl, Lang.TURTLE).parse(data);
        return question -> {
            try (QueryExecution run = QueryExecution.model(data).query(question).build()) {
                var found = run.execSelect();
                List<BindingSet> rows = new ArrayList<>();
                found.forEachRemaining(solution -> {
                    MapBindingSet row = new MapBindingSet();
                    solution.varNames().forEachRemaining(name -> row.setBinding(name, value(solution.get(name).asNode())));
                    rows.add(row);
                });
                return new SimpleTupleQueryResult(found.getResultVars(), rows);
            }
        };
    }

    private static Value value(Node node) {
        return node.isURI() ? VALUES.createIRI(node.getURI())
                : node.isBlank() ? VALUES.createBNode(node.getBlankNodeLabel())
                : node.getLiteralLanguage().isEmpty()
                ? VALUES.createLiteral(node.getLiteralLexicalForm(), VALUES.createIRI(node.getLiteralDatatypeURI()))
                : VALUES.createLiteral(node.getLiteralLexicalForm(), node.getLiteralLanguage());
    }

    private static List<String> texts(Map<String, Object> details, String part) {
        return ((List<?>) details.get(part)).stream().map(entry -> String.valueOf(((Map<?, ?>) entry).get("definition"))).sorted().toList();
    }

    @ParameterizedTest
    @EnumSource(Store.class)
    void aGroupInsideAGroupIsShownInFull(Store store) throws Exception {
        Map<String, Object> fancy = details(store, TTL, "Fancy");
        assertEquals(SUPERCLASSES, texts(fancy, "subClassOfAxioms"));
        assertEquals(List.of(DEFINITION), texts(fancy, "equivalentClassesAxioms"));
        assertEquals(List.of("(Pizza and not Cheese) SubClassOf Fancy"), texts(fancy, "generalClassAxioms"));
    }

    @ParameterizedTest
    @EnumSource(Store.class)
    void aClassInheritsTheSameTextsAlthoughEveryAnswerNamesTheGroupsAnew(Store store) throws Exception {
        List<String> all = new ArrayList<>(SUPERCLASSES);
        all.add(DEFINITION);
        Collections.sort(all);
        assertEquals(all, texts(details(store, TTL, "VeryFancy"), "anonymousAncestorAxioms"));
    }

    @ParameterizedTest
    @EnumSource(Store.class)
    void theAnswersStaySmallInALargeOntology(Store store) throws Exception {
        String others = IntStream.range(0, 2_000).mapToObj(i -> ":Other" + i + " a owl:Class ; rdfs:label \"other " + i + "\" .\n").collect(Collectors.joining());
        details(store, TTL + others, "VeryFancy");
        assertTrue(Collections.max(answers) < 100, answers.toString());
    }

    @Test
    void theDatabaseFollowsEachGroupInsteadOfReadingAllOfThem() throws Exception {
        details(Store.JENA, TTL, "VeryFancy");
        List<String> groups = questions.stream().filter(question -> question.contains("?exprType")).toList();
        assertEquals(3, groups.size());
        for (String question : groups) {
            String plan = Algebra.optimize(Algebra.compile(QueryFactory.create(question))).toString();
            assertFalse(plan.contains("(leftjoin") || plan.contains("(join"), plan);
        }
    }

    @ParameterizedTest
    @EnumSource(Store.class)
    void namesInManyLanguagesDoNotCrowdOutInheritedDefinitions(Store store) throws Exception {
        List<String> languages = IntStream.range(0, 30).mapToObj(i -> "de-x-l" + i).toList();
        Function<String, String> named = name -> languages.stream()
                .map(language -> "\"" + name + " " + language + "\"@" + language).collect(Collectors.joining(" , ", "\"" + name + "\"@en , ", ""));
        StringBuilder more = new StringBuilder(":near a owl:ObjectProperty ; rdfs:label " + named.apply("near") + " .\n"
                + ":Spot a owl:Class ; rdfs:label " + named.apply("Spot") + " .\n");
        for (int i = 0; i < 12; i++) {
            more.append(":Above").append(i).append(" a owl:Class ; owl:equivalentClass [ a owl:Class ; owl:intersectionOf ( :Spot ")
                    .append("[ a owl:Restriction ; owl:onProperty :near ; owl:someValuesFrom :Spot ] ) ] .\n")
                    .append(":Below rdfs:subClassOf :Above").append(i).append(" .\n");
        }
        more.append(":Below a owl:Class .\n");
        List<String> inherited = texts(details(store, TTL + more, "Below"), "anonymousAncestorAxioms");
        assertEquals(12, inherited.size(), inherited.toString());
        assertEquals("Spot and near some Spot", inherited.getFirst());
    }

    @Test
    @Timeout(20)
    void openingAClassDoesNotReadEveryDefinitionInTheOntology() throws Exception {
        String others = IntStream.range(0, 1_500).mapToObj(i -> ":Defined" + i + " a owl:Class ; owl:equivalentClass "
                + "[ a owl:Class ; owl:intersectionOf ( :Pizza :Cheese ) ] .\n").collect(Collectors.joining());
        details(Store.RDF4J, TTL + others, "Pizza");
        assertTrue(Collections.max(answers) < 100, answers.toString());
    }

    @Test
    void anEntryThatTheLimitCutsInHalfIsLeftOut() {
        List<BindingSet> rows = new ArrayList<>();
        for (int i = 0; i < AncestorAxioms.MOST_ROWS - 1; i++) {
            rows.add(row(VALUES.createIRI("http://ex/Parent" + i % 10), null));
        }
        BNode cut = VALUES.createBNode("b0");
        rows.add(row(cut, VALUES.createIRI("http://ex/Pizza")));
        assertEquals(10, shown(rows).size());
        rows.removeFirst();
        assertEquals("Pizza", shown(rows).getLast().get("definition"));
    }

    private static List<Map<String, String>> shown(List<BindingSet> rows) {
        return AncestorAxioms.of(new SimpleTupleQueryResult(List.of(), rows), iri -> iri);
    }

    private static BindingSet row(Value target, Value member) {
        MapBindingSet row = new MapBindingSet();
        row.setBinding("ancestor", VALUES.createIRI("http://ex/Above"));
        row.setBinding("super", target);
        if (member != null) {
            row.setBinding("exprType", VALUES.createLiteral("intersection"));
            row.setBinding("member", member);
        }
        return row;
    }
}
