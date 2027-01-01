package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.assertEquals;

class ClassDetailsOfCommonClassesTest {

    private static final String COMMON = "http://ex/heart%20muscle";
    private static final String TTL = """
            @prefix : <http://ex/> .
            @prefix owl: <http://www.w3.org/2002/07/owl#> .
            @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
            :partOf a owl:ObjectProperty ; rdfs:label "part of" .
            <http://ex/heart%20muscle> a owl:Class ; rdfs:label "heart muscle" ; rdfs:subClassOf :Tissue .
            :Tissue a owl:Class ; rdfs:label "Gewebe"@de , "tissue"@en , "tissu"@fr .
            :Cell a owl:Class ; rdfs:label "cell" .
            :Pump a owl:Class ; rdfs:label "pump" .
            [ a owl:Class ; owl:intersectionOf ( :Cell [ a owl:Restriction ; owl:onProperty :partOf ; owl:someValuesFrom <http://ex/heart%20muscle> ] ) ]
              rdfs:subClassOf :Pump .
            [ a owl:Restriction ; owl:onProperty :partOf ; owl:someValuesFrom :Pump ] rdfs:subClassOf <http://ex/heart%20muscle> .
            [ a owl:Restriction ; owl:onProperty :partOf ; owl:someValuesFrom :Cell ] rdfs:subClassOf :Tissue .
            """;

    private static String usedBy(int classes) {
        return IntStream.range(0, classes).mapToObj(i -> ":Part" + i + " a owl:Class ; rdfs:subClassOf [ a owl:Restriction ; "
                + "owl:onProperty :partOf ; owl:someValuesFrom <" + COMMON + "> ] .\n").collect(Collectors.joining());
    }

    @ParameterizedTest
    @ValueSource(ints = {0, GciQuery.MANY_USES - 2, GciQuery.MANY_USES - 1, 3 * GciQuery.MANY_USES})
    void theRulesOfAClassAreFoundHoweverOftenTheClassIsUsed(int classes) throws Exception {
        try (RealStoreHarness store = new RealStoreHarness(TTL + usedBy(classes))) {
            assertEquals(List.of("('part of' some 'heart muscle' and cell) SubClassOf pump", "('part of' some pump) SubClassOf heart muscle"),
                    store.classAxioms(COMMON, "generalClassAxioms").stream().map(rule -> rule.get("definition")).sorted().toList());
        }
    }

    @Test
    void aParentWithNamesInSeveralLanguagesIsListedOnce() throws Exception {
        try (RealStoreHarness store = new RealStoreHarness(TTL)) {
            assertEquals(List.of("tissue"), store.classAxioms(COMMON, "subClassOfAxioms").stream().map(parent -> parent.get("definition")).toList());
        }
    }
}
