package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class DataRestrictionTrackerBugsTest {

    private static final String HEAD = """
            @prefix : <http://ex/> .
            @prefix owl: <http://www.w3.org/2002/07/owl#> .
            @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
            @prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
            :ageInYears a owl:DatatypeProperty ; rdfs:label "ageInYears" .
            :hasAge a owl:DatatypeProperty ; rdfs:label "hasAge" .
            :hasName a owl:DatatypeProperty ; rdfs:label "hasName" .
            :hasPet a owl:ObjectProperty ; rdfs:label "hasPet" .
            :Person a owl:Class ; rdfs:label "Person" .
            :Adult a owl:Class ; rdfs:label "Adult" .
            :Dog a owl:Class ; rdfs:label "Dog" .
            """;
    private static final String PERSON = "http://ex/Person";
    private static final String ADULT = "http://ex/Adult";

    private static String definitions(RealStoreHarness store, String classIri, String key) {
        return store.classAxioms(classIri, key).stream().map(a -> a.get("definition")).sorted().toList().toString();
    }

    private static Map<String, String> shown(RealStoreHarness store, String classIri, String key, String startsWith) {
        List<Map<String, String>> axioms = store.classAxioms(classIri, key);
        return axioms.stream().filter(a -> a.get("definition").startsWith(startsWith)).findFirst()
                .orElseThrow(() -> new AssertionError("not shown: " + axioms));
    }

    private static final String UNQUALIFIED_AGE = HEAD + """
            :Person rdfs:subClassOf [ a owl:Restriction ; owl:onProperty :ageInYears ; owl:cardinality "1"^^xsd:nonNegativeInteger ] ,
                                    [ a owl:Restriction ; owl:onProperty :hasName ; owl:someValuesFrom xsd:string ] .
            """;

    @Test
    void unqualifiedDataCardinalityIsShownWithADatatypeFiller() throws Exception {
        try (RealStoreHarness store = new RealStoreHarness(UNQUALIFIED_AGE)) {
            Map<String, String> age = shown(store, PERSON, "subClassOfAxioms", "ageInYears");
            assertEquals("ageInYears exactly 1", age.get("definition"));
            assertEquals("http://www.w3.org/2000/01/rdf-schema#Literal", age.get("fillerIri"));
        }
    }

    @Test
    void editingUnqualifiedDataCardinalityReplacesItAndKeepsTheNeighbour() throws Exception {
        try (RealStoreHarness store = new RealStoreHarness(UNQUALIFIED_AGE)) {
            Map<String, String> age = shown(store, PERSON, "subClassOfAxioms", "ageInYears");
            store.apply(RealStoreHarness.restriction("deleteDataRestriction", PERSON, age, "SubClassOf"),
                    new OntologyMutationService.MutationOp("addDataRestriction", PERSON, null, null, "http://ex/ageInYears", null,
                            "http://www.w3.org/2001/XMLSchema#integer", null, "exactly", 1, "SubClassOf", null, null, null, null));
            assertEquals("[ageInYears exactly 1 xsd:integer, hasName some xsd:string]", definitions(store, PERSON, "subClassOfAxioms"));
            assertFalse(store.ask("?r owl:cardinality ?n"), "the old unqualified restriction was left behind");
        }
    }

    @Test
    void savingADataCardinalityWithTheThingFillerWritesALiteralRange() throws Exception {
        try (RealStoreHarness store = new RealStoreHarness(HEAD)) {
            store.apply(new OntologyMutationService.MutationOp("addDataRestriction", PERSON, null, null, "http://ex/ageInYears", null,
                    "http://www.w3.org/2002/07/owl#Thing", null, "exactly", 1, "SubClassOf", null, null, null, null));
            assertFalse(store.ask("?r owl:onDataRange owl:Thing"), "owl:Thing written as a datatype");
            assertEquals("[ageInYears exactly 1 rdfs:Literal]", definitions(store, PERSON, "subClassOfAxioms"));
        }
    }

    @Test
    void deletingUnqualifiedDataCardinalityKeepsTheNeighbour() throws Exception {
        try (RealStoreHarness store = new RealStoreHarness(UNQUALIFIED_AGE)) {
            Map<String, String> age = shown(store, PERSON, "subClassOfAxioms", "ageInYears");
            store.apply(RealStoreHarness.restriction("deleteDataRestriction", PERSON, age, "SubClassOf"));
            assertEquals("[hasName some xsd:string]", definitions(store, PERSON, "subClassOfAxioms"));
            assertFalse(store.ask("?r owl:onProperty :ageInYears"), "restriction node left behind");
        }
    }

    @Test
    void deletingTheClassRemovesItsRestrictionsAndKeepsOtherClasses() throws Exception {
        try (RealStoreHarness store = new RealStoreHarness(UNQUALIFIED_AGE + """
                :Adult rdfs:subClassOf [ a owl:Restriction ; owl:onProperty :ageInYears ; owl:cardinality "1"^^xsd:nonNegativeInteger ] .
                """)) {
            store.apply(RealStoreHarness.op("deleteClass", PERSON, null, null, null));
            assertFalse(store.ask(":Person ?p ?o"), "Person triples left behind");
            assertFalse(store.ask("?r owl:onProperty :hasName"), "Person restriction node left behind");
            assertEquals("[ageInYears exactly 1]", definitions(store, ADULT, "subClassOfAxioms"));
        }
    }

    private static final String FACET_IN_EQUIVALENT = HEAD + """
            :Adult owl:equivalentClass [ a owl:Class ; owl:intersectionOf ( :Person
                [ a owl:Restriction ; owl:onProperty :hasAge ; owl:someValuesFrom
                    [ a rdfs:Datatype ; owl:onDatatype xsd:integer ; owl:withRestrictions ( [ xsd:minInclusive 18 ] ) ] ] ) ] ,
                [ a owl:Restriction ; owl:onProperty :hasPet ; owl:someValuesFrom :Dog ] .
            """;

    @Test
    void datatypeExpressionInsideEquivalentIntersectionIsShown() throws Exception {
        try (RealStoreHarness store = new RealStoreHarness(FACET_IN_EQUIVALENT)) {
            assertEquals("[Person and hasAge some xsd:integer[>= 18], hasPet some Dog]",
                    definitions(store, ADULT, "equivalentClassesAxioms"));
        }
    }

    @Test
    void deletingTheDatatypeExpressionKeepsTheOtherEquivalent() throws Exception {
        try (RealStoreHarness store = new RealStoreHarness(FACET_IN_EQUIVALENT)) {
            Map<String, String> adult = shown(store, ADULT, "equivalentClassesAxioms", "Person");
            store.apply(RealStoreHarness.op("deleteEquivalentClass", ADULT, null, adult.get("definition"), adult.get("id")));
            assertEquals("[hasPet some Dog]", definitions(store, ADULT, "equivalentClassesAxioms"));
            assertFalse(store.ask("?d owl:onDatatype xsd:integer"), "datatype expression left behind");
            assertFalse(store.ask("?l rdf:first :Person"), "list cells left behind");
        }
    }

    private static final String SCREENSHOT_PIZZA = HEAD + """
            :hasDiscount a owl:DatatypeProperty ; rdfs:label "hasDiscount" .
            :hasIngredient a owl:ObjectProperty ; rdfs:label "hasIngredient" .
            :hasTopping a owl:ObjectProperty ; rdfs:label "hasTopping" .
            :Pizza a owl:Class ; rdfs:label "Pizza" ;
                owl:equivalentClass [ a owl:Class ; owl:intersectionOf ( :Pizza
                    [ a owl:Restriction ; owl:onProperty :hasDiscount ; owl:someValuesFrom
                        [ a rdfs:Datatype ; owl:onDatatype xsd:decimal ; owl:withRestrictions ( [ xsd:minExclusive 0.0 ] ) ] ] ) ] ;
                rdfs:subClassOf [ a owl:Restriction ; owl:onProperty :hasIngredient ; owl:cardinality "1"^^xsd:nonNegativeInteger ] .
            :MeatTopping a owl:Class ; rdfs:label "MeatTopping" .
            :FishTopping a owl:Class ; rdfs:label "FishTopping" .
            :NonVegetarianPizza a owl:Class ; rdfs:label "NonVegetarianPizza" .
            [ a owl:Class ; owl:intersectionOf ( :Pizza [ a owl:Restriction ; owl:onProperty :hasTopping ;
                owl:someValuesFrom [ a owl:Class ; owl:unionOf ( :MeatTopping :FishTopping ) ] ] ) ]
                rdfs:subClassOf :NonVegetarianPizza .
            """;
    private static final String PIZZA = "http://ex/Pizza";

    @Test
    void screenshotPizzaShowsEveryExpressionInFull() throws Exception {
        try (RealStoreHarness store = new RealStoreHarness(SCREENSHOT_PIZZA)) {
            assertEquals("[Pizza and hasDiscount some xsd:decimal[> 0.0]]", definitions(store, PIZZA, "equivalentClassesAxioms"));
            assertEquals("[hasIngredient exactly 1]", definitions(store, PIZZA, "subClassOfAxioms"));
            assertEquals("http://www.w3.org/2002/07/owl#Thing", shown(store, PIZZA, "subClassOfAxioms", "hasIngredient").get("fillerIri"));
            assertEquals("[(Pizza and hasTopping some (MeatTopping or FishTopping)) SubClassOf NonVegetarianPizza]",
                    definitions(store, PIZZA, "generalClassAxioms"));
        }
    }

    @Test
    void screenshotPizzaExpressionsCanEachBeDeleted() throws Exception {
        try (RealStoreHarness store = new RealStoreHarness(SCREENSHOT_PIZZA)) {
            Map<String, String> discount = shown(store, PIZZA, "equivalentClassesAxioms", "Pizza and");
            store.apply(RealStoreHarness.op("deleteEquivalentClass", PIZZA, null, discount.get("definition"), discount.get("id")));
            assertEquals("[]", definitions(store, PIZZA, "equivalentClassesAxioms"));
            assertEquals("[hasIngredient exactly 1]", definitions(store, PIZZA, "subClassOfAxioms"));
            Map<String, String> ingredient = shown(store, PIZZA, "subClassOfAxioms", "hasIngredient");
            store.apply(RealStoreHarness.restriction("deleteObjectRestriction", PIZZA, ingredient, "SubClassOf"));
            assertEquals("[]", definitions(store, PIZZA, "subClassOfAxioms"));
            Map<String, String> gca = shown(store, PIZZA, "generalClassAxioms", "(Pizza");
            store.apply(new OntologyMutationService.MutationOp("deleteAxiom", gca.get("id"), null, null, null, gca.get("definition"),
                    null, null, null, null, "GeneralClassAxiom", null, null, null, PIZZA));
            assertEquals("[]", definitions(store, PIZZA, "generalClassAxioms"));
            assertFalse(store.ask("?x owl:unionOf ?l"), "union left behind");
            assertTrue(store.ask(":Pizza a owl:Class"), "the class was removed");
        }
    }

    @Test
    void screenshotPizzaClassCanBeDeletedWithoutLeftovers() throws Exception {
        try (RealStoreHarness store = new RealStoreHarness(SCREENSHOT_PIZZA)) {
            store.apply(RealStoreHarness.op("deleteClass", PIZZA, null, null, null));
            assertFalse(store.ask(":Pizza ?p ?o"), "Pizza triples left behind");
            assertFalse(store.ask("?s ?p :Pizza"), "references to Pizza left behind");
            assertFalse(store.ask("?r owl:onProperty :hasDiscount"), "discount restriction left behind");
            assertFalse(store.ask("?r owl:onProperty :hasIngredient"), "ingredient restriction left behind");
            assertTrue(store.ask(":NonVegetarianPizza a owl:Class"), "an unrelated class was removed");
        }
    }

    @Test
    void topLevelDatatypeExpressionsAreShownAndDeletable() throws Exception {
        try (RealStoreHarness store = new RealStoreHarness(HEAD + """
                :Adult owl:equivalentClass
                    [ a owl:Restriction ; owl:onProperty :hasAge ; owl:someValuesFrom
                        [ a rdfs:Datatype ; owl:onDatatype xsd:integer ; owl:withRestrictions ( [ xsd:minInclusive 18 ] [ xsd:maxExclusive 65 ] ) ] ] ,
                    [ a owl:Restriction ; owl:onProperty :hasName ; owl:someValuesFrom [ a rdfs:Datatype ; owl:unionOf ( xsd:string xsd:token ) ] ] ,
                    [ a owl:Restriction ; owl:onProperty :hasPet ; owl:someValuesFrom :Dog ] .
                """)) {
            assertEquals("[hasAge some xsd:integer[< 65, >= 18], hasName some (xsd:string or xsd:token), hasPet some Dog]",
                    definitions(store, ADULT, "equivalentClassesAxioms"));
            Map<String, String> name = shown(store, ADULT, "equivalentClassesAxioms", "hasName");
            store.apply(RealStoreHarness.restriction("deleteDataRestriction", ADULT, name, "EquivalentTo"));
            assertEquals("[hasAge some xsd:integer[< 65, >= 18], hasPet some Dog]", definitions(store, ADULT, "equivalentClassesAxioms"));
            assertTrue(store.ask("?d owl:onDatatype xsd:integer"), "the facet restriction was removed");
        }
    }
}
