package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.function.Predicate;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class AnonymousAxiomDeleteTest {

    private static final String HEAD = """
            @prefix : <http://ex/> .
            @prefix owl: <http://www.w3.org/2002/07/owl#> .
            @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
            @prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
            :p a owl:ObjectProperty ; rdfs:label "p" .
            :q a owl:ObjectProperty ; rdfs:label "q" .
            :dp a owl:DatatypeProperty ; rdfs:label "dp" .
            :A a owl:Class ; rdfs:label "A" .
            :B a owl:Class ; rdfs:label "B" .
            :C a owl:Class ; rdfs:label "C" .
            :D a owl:Class ; rdfs:label "D" .
            :i1 a owl:NamedIndividual ; rdfs:label "i1" .
            :i2 a owl:NamedIndividual ; rdfs:label "i2" .
            """;
    private static final String A = "http://ex/A";

    private static Map<String, String> shown(RealStoreHarness store, String classIri, String key, Predicate<String> which) {
        List<Map<String, String>> axioms = store.classAxioms(classIri, key);
        return axioms.stream().filter(a -> which.test(a.get("definition"))).findFirst()
                .orElseThrow(() -> new AssertionError("not shown: " + axioms));
    }

    @Test
    void deletingAGeneralClassAxiomFromTheClassPageKeepsTheClassRestrictions() throws Exception {
        try (RealStoreHarness store = new RealStoreHarness(HEAD + """
                :D rdfs:subClassOf [ a owl:Restriction ; owl:onProperty :p ; owl:someValuesFrom :B ] ,
                                   [ a owl:Restriction ; owl:onProperty :q ; owl:allValuesFrom :C ] .
                [ a owl:Class ; owl:intersectionOf ( :B :C ) ] rdfs:subClassOf :D .
                """)) {
            Map<String, String> gca = shown(store, "http://ex/D", "generalClassAxioms", d -> true);
            store.apply(RealStoreHarness.withAncestor("deleteAxiom", gca.get("id"), gca.get("definition"), "http://ex/D"));
            assertTrue(store.ask(":D rdfs:subClassOf [ owl:onProperty :p ; owl:someValuesFrom :B ]"), "p some B was removed");
            assertTrue(store.ask(":D rdfs:subClassOf [ owl:onProperty :q ; owl:allValuesFrom :C ]"), "q only C was removed");
            assertFalse(store.ask("?g owl:intersectionOf ?l ; rdfs:subClassOf :D"), "the general class axiom is still there");
            assertFalse(store.ask("?n rdf:first :B"), "list cells were left behind");
        }
    }

    @Test
    void deletingOneIntersectionKeepsTheOther() throws Exception {
        try (RealStoreHarness store = new RealStoreHarness(HEAD + """
                :A rdfs:subClassOf [ a owl:Class ; owl:intersectionOf ( :B :C ) ] , [ a owl:Class ; owl:intersectionOf ( :C :D ) ] .
                """)) {
            Map<String, String> bc = shown(store, A, "subClassOfAxioms", d -> d.contains("B"));
            store.apply(RealStoreHarness.op("deleteSubClassOf", A, null, bc.get("definition"), bc.get("id")));
            assertFalse(store.ask(":A rdfs:subClassOf [ owl:intersectionOf ( :B :C ) ]"), "B and C is still there");
            assertTrue(store.ask(":A rdfs:subClassOf [ owl:intersectionOf ( :C :D ) ]"), "C and D was removed");
            assertEquals(1, store.classAxioms(A, "subClassOfAxioms").size());
        }
    }

    @Test
    void deletingANestedEquivalentExpressionRemovesTheWholeStructure() throws Exception {
        try (RealStoreHarness store = new RealStoreHarness(HEAD + """
                :A owl:equivalentClass [ a owl:Class ; owl:intersectionOf ( :B [ a owl:Restriction ; owl:onProperty :p ; owl:someValuesFrom :C ] ) ] .
                """)) {
            Map<String, String> eq = shown(store, A, "equivalentClassesAxioms", d -> true);
            store.apply(RealStoreHarness.op("deleteEquivalentClass", A, null, eq.get("definition"), eq.get("id")));
            assertFalse(store.ask(":A owl:equivalentClass ?x"), "the equivalent class is still there");
            assertFalse(store.ask("?r owl:onProperty :p"), "the nested restriction was left behind");
            assertFalse(store.ask("?n rdf:first :B"), "list cells were left behind");
        }
    }

    @Test
    void deletingRestrictionsWrittenByOtherToolsWorks() throws Exception {
        String[] fixtures = {
                ":A rdfs:subClassOf [ a owl:Restriction ; owl:onProperty :p ; owl:minQualifiedCardinality \"2\"^^xsd:integer ; owl:onClass :B ] .",
                ":A rdfs:subClassOf [ a owl:Restriction ; owl:onProperty :p ; owl:cardinality \"1\"^^xsd:nonNegativeInteger ] .",
                ":A rdfs:subClassOf [ a owl:Restriction ; owl:onProperty :p ; owl:hasSelf true ] .",
                ":A rdfs:subClassOf [ a owl:Restriction ; owl:onProperty :dp ; owl:hasValue 18 ] .",
                ":A rdfs:subClassOf [ a owl:Restriction ; owl:onProperty :p ; owl:someValuesFrom [ a owl:Class ; owl:intersectionOf ( :B :C ) ] ] .",
                ":A rdfs:subClassOf [ a owl:Restriction ; owl:onProperty :dp ; owl:someValuesFrom [ a rdfs:Datatype ; owl:onDatatype xsd:integer ; owl:withRestrictions ( [ xsd:minInclusive 18 ] ) ] ] .",
        };
        for (String fixture : fixtures) {
            try (RealStoreHarness store = new RealStoreHarness(HEAD + fixture)) {
                List<Map<String, String>> axioms = store.classAxioms(A, "subClassOfAxioms");
                assertEquals(1, axioms.size(), fixture + " shown as " + axioms);
                Map<String, String> axiom = axioms.get(0);
                String type = "http://ex/dp".equals(axiom.get("propertyIri")) ? "deleteDataRestriction" : "deleteObjectRestriction";
                store.apply(RealStoreHarness.restriction(type, A, axiom, "SubClassOf"));
                assertFalse(store.ask(":A rdfs:subClassOf ?x"), "still there: " + fixture);
                assertEquals(store.dump().size(), new RealStoreHarness(HEAD).dump().size(), "leftovers after " + fixture);
            }
        }
    }

    @Test
    void deletingAnAnnotatedRestrictionAlsoRemovesItsAnnotation() throws Exception {
        try (RealStoreHarness store = new RealStoreHarness(HEAD + """
                :A rdfs:subClassOf [ a owl:Restriction ; owl:onProperty :p ; owl:someValuesFrom :B ] .
                [ a owl:Axiom ; owl:annotatedSource :A ; owl:annotatedProperty rdfs:subClassOf ;
                  owl:annotatedTarget [ a owl:Restriction ; owl:onProperty :p ; owl:someValuesFrom :B ] ; rdfs:comment "why" ] .
                """)) {
            Map<String, String> axiom = shown(store, A, "subClassOfAxioms", d -> true);
            store.apply(RealStoreHarness.restriction("deleteObjectRestriction", A, axiom, "SubClassOf"));
            assertFalse(store.ask(":A rdfs:subClassOf ?x"), "the restriction is still there");
            assertFalse(store.ask("?ax owl:annotatedSource :A"), "the annotation of the deleted axiom is still there");
        }
    }

    @Test
    void identicalCopiesAreDeletedTogether() throws Exception {
        try (RealStoreHarness store = new RealStoreHarness(HEAD + """
                :A rdfs:subClassOf [ a owl:Restriction ; owl:onProperty :p ; owl:someValuesFrom :B ] ,
                                   [ a owl:Restriction ; owl:onProperty :p ; owl:someValuesFrom :B ] .
                """)) {
            Map<String, String> axiom = shown(store, A, "subClassOfAxioms", d -> true);
            store.apply(RealStoreHarness.restriction("deleteObjectRestriction", A, axiom, "SubClassOf"));
            assertFalse(store.ask(":A rdfs:subClassOf ?x"));
        }
    }

    @Test
    void anAxiomThatIsNoLongerThereIsReportedInsteadOfIgnored() throws Exception {
        try (RealStoreHarness store = new RealStoreHarness(HEAD + """
                :A rdfs:subClassOf [ a owl:Class ; owl:intersectionOf ( :B :C ) ] .
                """)) {
            assertThrows(AxiomNotFoundException.class,
                    () -> store.apply(RealStoreHarness.op("deleteSubClassOf", A, null, "C and D", "genid-x-intersection")));
            assertTrue(store.ask(":A rdfs:subClassOf [ owl:intersectionOf ( :B :C ) ]"));
        }
    }

    @Test
    void aNamedUrnParentCanBeDeleted() throws Exception {
        try (RealStoreHarness store = new RealStoreHarness(HEAD + """
                :A rdfs:subClassOf <urn:example:Parent> .
                <urn:example:Parent> a owl:Class ; rdfs:label "Parent" .
                """)) {
            store.apply(RealStoreHarness.op("deleteSubClassOf", A, null, "Parent", "urn:example:Parent"));
            assertFalse(store.ask(":A rdfs:subClassOf <urn:example:Parent>"));
        }
    }
}
