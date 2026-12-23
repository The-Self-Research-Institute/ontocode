package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.query.QueryResults;
import org.eclipse.rdf4j.query.TupleQueryResult;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.eclipse.rdf4j.repository.sail.SailRepository;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.sail.memory.MemoryStore;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import self.research.ontology.owlEditor.dto.OntologyDto.TreeNode;

import java.io.StringReader;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.function.Function;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

class AllClassesFactsTest {

    private static final String P = "p";
    private static final String NS = "http://ex/";
    private static final String TTL = """
            @prefix owl: <http://www.w3.org/2002/07/owl#> .
            @prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .
            @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
            @prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
            @prefix : <http://ex/> .
            :partOf a owl:ObjectProperty ; rdfs:label "part of" ; rdfs:domain :DomainOnly ; rdfs:range :RangeOnly .
            :age a owl:DatatypeProperty ; rdfs:range xsd:integer .
            :Agent a owl:Class ; rdfs:label "agent" ; rdfs:comment "Something that acts" ; rdfs:subClassOf owl:Thing .
            :Pathogen a owl:Class ; rdfs:label "Pathogen" ; rdfs:subClassOf :Agent .
            :Virus a owl:Class ; rdfs:label "virus"@en , "Zvirus"@fr ; rdfs:subClassOf :Agent , :Pathogen , :NeverDeclared .
            :NoLabel a owl:Class ; rdfs:subClassOf :NoLabel .
            :LoopA a owl:Class ; rdfs:subClassOf :LoopB .
            :LoopB a owl:Class ; rdfs:subClassOf :LoopA .
            :Old a owl:Class ; owl:deprecated true .
            :Defined a owl:Class ; owl:equivalentClass [ a owl:Class ; owl:intersectionOf ( :Virus [ a owl:Restriction ; owl:onProperty :partOf ; owl:someValuesFrom :InsideAnd ] ) ] .
            :HalfDefined a owl:Class ; rdfs:subClassOf [ a owl:Class ; owl:intersectionOf ( :Pathogen :Old ) ] .
            :Same a owl:Class ; owl:equivalentClass :Virus .
            :Apart a owl:Class ; owl:disjointWith :Virus .
            [] a owl:AllDisjointClasses ; owl:members ( :Agent :Old :NoLabel ) .
            :Union a owl:Class ; owl:equivalentClass [ a owl:Class ; owl:unionOf ( :Virus :Old ) ] .
            :MyType a rdfs:Datatype , owl:Class .
            :alice a owl:NamedIndividual , :Agent ; rdfs:label "Alice" .
            :R a owl:Class ;
              rdfs:subClassOf [ a owl:Restriction ; owl:onProperty :partOf ; owl:someValuesFrom :Virus ] ,
                [ a owl:Restriction ; owl:onProperty :partOf ; owl:allValuesFrom :OnlyFiller ] ,
                [ a owl:Restriction ; owl:onProperty :partOf ; owl:hasValue :alice ] ,
                [ a owl:Restriction ; owl:onProperty :age ; owl:hasValue 5 ] ,
                [ a owl:Restriction ; owl:onProperty :partOf ; owl:hasSelf true ] ,
                [ a owl:Restriction ; owl:onProperty :partOf ; owl:minQualifiedCardinality 2 ; owl:onClass :CountedFiller ] ,
                [ a owl:Restriction ; owl:onProperty :age ; owl:maxQualifiedCardinality 3 ; owl:onDataRange xsd:integer ] ,
                [ a owl:Restriction ; owl:onProperty :partOf ; owl:qualifiedCardinality 1 ; owl:onClass :Virus ] ,
                [ a owl:Restriction ; owl:onProperty :partOf ; owl:minCardinality 4 ] ,
                [ a owl:Restriction ; owl:onProperty :age ; owl:maxCardinality 6 ] ,
                [ a owl:Restriction ; owl:onProperty :partOf ; owl:cardinality 7 ] ;
              owl:equivalentClass [ a owl:Restriction ; owl:onProperty :undeclaredProp ; owl:someValuesFrom :Old ] .
            """;

    private final SailRepository repo = new SailRepository(new MemoryStore());
    private Map<String, TreeNode> byId;
    private List<TreeNode> listed;

    @BeforeEach
    void load() throws Exception {
        repo.init();
        try (RepositoryConnection c = repo.getConnection()) {
            c.add(new StringReader(TTL), "", RDFFormat.TURTLE);
        }
        listed = classes(1000);
        byId = listed.stream().collect(Collectors.toMap(TreeNode::getId, Function.identity()));
    }

    @AfterEach
    void close() {
        repo.shutDown();
    }

    private List<TreeNode> classes(int limit) {
        return service().allClasses(P, limit).classes();
    }

    private OntologyQueryService service() {
        SparqlDatasetService data = Mockito.mock(SparqlDatasetService.class);
        when(data.execSelect(Mockito.eq(P), anyString())).thenAnswer(inv -> select(inv.getArgument(1)));
        when(data.execSelectInProjectGraph(Mockito.eq(P), anyString())).thenAnswer(inv -> select(inv.getArgument(1)));
        return new OntologyQueryService(data, Mockito.mock(TopLevelClassCacheService.class));
    }

    private TupleQueryResult select(String query) {
        try (RepositoryConnection c = repo.getConnection(); TupleQueryResult rows = c.prepareTupleQuery(query).evaluate()) {
            return new SimpleTupleQueryResult(rows.getBindingNames(), QueryResults.asList(rows));
        }
    }

    private TreeNode node(String name) {
        return byId.get(NS + name);
    }

    private static Set<String> iris(String... names) {
        return java.util.Arrays.stream(names).map(n -> NS + n).collect(Collectors.toCollection(TreeSet::new));
    }

    private Set<String> parents(String name) {
        List<String> found = node(name).getSubClassOf();
        return found == null ? Set.of() : new TreeSet<>(found);
    }

    @Test
    void listsDeclaredAndUndeclaredClassesButNoDatatypesOrBuiltIns() {
        assertEquals(iris("Agent", "Pathogen", "Virus", "NoLabel", "LoopA", "LoopB", "Old", "Defined", "HalfDefined", "Same",
                "Apart", "Union", "R", "NeverDeclared", "DomainOnly", "RangeOnly", "InsideAnd", "OnlyFiller", "CountedFiller"),
                new TreeSet<>(byId.keySet()));
        assertEquals(byId.size(), listed.size());
    }

    @Test
    void usesTheFirstLabelInOrderOrTheShortName() {
        assertEquals("virus", node("Virus").getLabel());
        assertEquals("NoLabel", node("NoLabel").getLabel());
        assertEquals("NeverDeclared", node("NeverDeclared").getLabel());
        assertEquals("Something that acts", node("Agent").getDescription());
        assertEquals("", node("Virus").getDescription());
        assertTrue(listed.stream().allMatch(TreeNode::getHasChildren));
    }

    @Test
    void sortsByLabelAndUsesTheAddressWhenThereIsNone() {
        List<String> labelled = listed.stream().map(TreeNode::getId)
                .filter(iris("Agent", "Pathogen", "NoLabel", "Old")::contains).toList();
        assertEquals(List.of(NS + "Agent", NS + "NoLabel", NS + "Old", NS + "Pathogen"), labelled);
    }

    @Test
    void keepsEveryNamedParentIncludingLoopsAndDefinitions() {
        assertEquals(iris("Agent", "Pathogen", "NeverDeclared"), parents("Virus"));
        assertEquals(iris("LoopB"), parents("LoopA"));
        assertEquals(iris("LoopA"), parents("LoopB"));
        assertEquals(iris("Virus"), parents("Defined"));
        assertEquals(iris("Pathogen", "Old"), parents("HalfDefined"));
        assertEquals(Set.of("http://www.w3.org/2002/07/owl#Thing"), parents("Agent"));
        assertNull(node("NoLabel").getSubClassOf());
        assertNull(node("NoLabel").getParent());
        assertTrue(parents("Virus").contains(node("Virus").getParent()));
    }

    @Test
    void keepsEquivalentsAndDisjoints() {
        assertEquals(List.of(Map.of("iri", NS + "Same", "label", "defined expression")), node("Virus").getEquivalentClasses());
        assertEquals(iris("Virus"), others(node("Same").getEquivalentClasses()));
        assertEquals("defined union", node("Union").getEquivalentClasses().get(0).get("label"));
        assertEquals(iris("Apart"), others(node("Virus").getDisjointWith()));
        assertEquals(iris("Virus"), others(node("Apart").getDisjointWith()));
        assertEquals(iris("Old", "NoLabel"), others(node("Agent").getDisjointWith()));
        assertNull(node("LoopA").getDisjointWith());
    }

    private static Set<String> others(List<Map<String, String>> entries) {
        return entries.stream().map(e -> e.get("iri")).collect(Collectors.toCollection(TreeSet::new));
    }

    @Test
    void keepsSetExpressions() {
        assertEquals("union", node("Union").getClassExpressions().get(0).getExpressionType());
        assertEquals(2, node("Union").getClassExpressions().get(0).getOperands().size());
        assertEquals("intersection", node("HalfDefined").getClassExpressions().get(0).getExpressionType());
    }

    @Test
    void keepsEveryKindOfRestriction() {
        Set<String> shown = node("R").getRestrictions().stream()
                .map(r -> String.join("|", r.get("propertyIri").replace(NS, ""), r.get("propertyLabel"), r.get("restrictionType"),
                        r.get("fillerIri").replace(NS, ""), r.get("fillerLabel"), String.valueOf(r.get("cardinality")), r.get("axiomType")))
                .collect(Collectors.toCollection(TreeSet::new));
        String thing = "http://www.w3.org/2002/07/owl#Thing|Thing";
        assertEquals(new TreeSet<>(Set.of(
                "partOf|part of|some|Virus|virus|null|subClassOf",
                "partOf|part of|only|OnlyFiller|OnlyFiller|null|subClassOf",
                "partOf|part of|value|alice|Alice|null|subClassOf",
                "age|age|value|5|5|null|subClassOf",
                "partOf|part of|some|Self|Self|null|subClassOf",
                "partOf|part of|min|CountedFiller|CountedFiller|2|subClassOf",
                "age|age|max|http://www.w3.org/2001/XMLSchema#integer|integer|3|subClassOf",
                "partOf|part of|exactly|Virus|virus|1|subClassOf",
                "partOf|part of|min|" + thing + "|4|subClassOf",
                "age|age|max|http://www.w3.org/2000/01/rdf-schema#Literal|Literal|6|subClassOf",
                "partOf|part of|exactly|" + thing + "|7|subClassOf",
                "undeclaredProp|undeclaredProp|some|Old|Old|null|equivalentClass")), shown);
    }
}
