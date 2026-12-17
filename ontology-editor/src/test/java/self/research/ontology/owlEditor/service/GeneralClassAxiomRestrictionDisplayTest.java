package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

class GeneralClassAxiomRestrictionDisplayTest {

    private static final String TTL = """
            @prefix : <http://ex/> .
            @prefix owl: <http://www.w3.org/2002/07/owl#> .
            @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
            :hasTopping a owl:ObjectProperty ; rdfs:label "hasTopping" .
            :hasBase a owl:ObjectProperty ; rdfs:label "hasBase" .
            :Topping a owl:Class ; rdfs:label "Topping" .
            :CheeseTopping a owl:Class ; rdfs:label "CheeseTopping" .
            :MeatTopping a owl:Class ; rdfs:label "MeatTopping" .
            :ThinBase a owl:Class ; rdfs:label "ThinBase" .
            [ a owl:Restriction ; owl:onProperty :hasTopping ; owl:someValuesFrom :CheeseTopping ] rdfs:subClassOf :Topping .
            [ a owl:Restriction ; owl:onProperty :hasTopping ; owl:someValuesFrom :MeatTopping ] rdfs:subClassOf :Topping .
            [ a owl:Restriction ; owl:onProperty :hasBase ; owl:allValuesFrom :ThinBase ] rdfs:subClassOf :Topping .
            """;

    private static List<String> definitions(RealStoreHarness store) {
        return store.classAxioms("http://ex/Topping", "generalClassAxioms").stream()
                .map(a -> a.get("definition")).sorted().toList();
    }

    @Test
    void aSingleRestrictionOnTheLeftIsShownInFullAndNothingIsHidden() throws Exception {
        try (RealStoreHarness store = new RealStoreHarness(TTL)) {
            assertEquals(List.of(
                    "(hasBase only ThinBase) SubClassOf Topping",
                    "(hasTopping some CheeseTopping) SubClassOf Topping",
                    "(hasTopping some MeatTopping) SubClassOf Topping"), definitions(store));
        }
    }

    @Test
    void noGeneralClassAxiomIsEverShownAsTheBareGcaPlaceholder() throws Exception {
        try (RealStoreHarness store = new RealStoreHarness(TTL)) {
            List<Map<String, String>> shown = store.classAxioms("http://ex/Topping", "generalClassAxioms");
            assertEquals(3, shown.size());
            assertFalse(shown.stream().anyMatch(a -> a.get("definition").startsWith("GCA ")), shown.toString());
        }
    }
}
