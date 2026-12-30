package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

class OntologyComparisonTest {

    private static final String HEAD = """
            @prefix : <http://example.org/s#> .
            @prefix owl: <http://www.w3.org/2002/07/owl#> .
            @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
            <http://example.org/s> a owl:Ontology .
            :Customer a owl:Class ; rdfs:label "Customer"@en .
            :Business a owl:Class ; rdfs:label "Business customer"@en ; rdfs:subClassOf :Customer .
            :Partner a owl:Class ; rdfs:label "Partner"@en .
            :placedBy a owl:ObjectProperty ; rdfs:label "placed by"@en .
            """;

    @TempDir
    Path folder;

    @Test
    void listsWhatOnlyTheOtherFileSays() throws IOException {
        var report = compare(HEAD + """
                :Private a owl:Class ; rdfs:label "Private customer"@en , "Privatkunde"@de ; rdfs:subClassOf :Customer ; owl:disjointWith :Business .
                :Reseller a owl:Class ; rdfs:label "Reseller"@en ; rdfs:subClassOf :Business , :Partner , :Customer .
                :Order a owl:Class ; rdfs:label "Order"@en ;
                    rdfs:subClassOf [ a owl:Restriction ; owl:onProperty :placedBy ; owl:someValuesFrom :Customer ] .
                :Old a owl:Class ; rdfs:label "Old thing"@en ; rdfs:subClassOf :Customer .
                """, HEAD + """
                :Reseller a owl:Class ; rdfs:label "Reseller"@en ; rdfs:subClassOf :Business .
                :Order a owl:Class ; rdfs:label "Order"@en .
                :Private a owl:Class ; rdfs:label "Private customer"@en ; rdfs:subClassOf :Customer .
                :Extra a owl:Class ; rdfs:label "Extra"@en .
                """);

        assertEquals(List.of("Old thing"), texts(report, "onlyThere", "entities"));
        assertEquals(List.of("Business customer and Private customer cannot overlap", "Reseller is a kind of Partner",
                "every Order must have: placed by some Customer"), texts(report, "onlyThere", "statements"));
        assertEquals(List.of("Privatkunde"), texts(report, "onlyThere", "names"));
        assertEquals(List.of("Extra"), texts(report, "onlyHere", "entities"));
        assertEquals(List.of(), texts(report, "onlyHere", "statements"));
    }

    @Test
    void matchesNamesWhoseWebAddressChanged() throws IOException {
        String there = HEAD + ":Reseller a owl:Class ; rdfs:label \"Reseller\"@en ; rdfs:subClassOf :Business , :Partner .\n";
        String here = HEAD.replace("http://example.org/s#", "https://company.example/42/") + ":R7 a owl:Class ; rdfs:label \"Reseller\"@en ; rdfs:subClassOf :Business .\n";
        var report = compare(there, here);

        assertEquals(List.of("Reseller is a kind of Partner"), texts(report, "onlyThere", "statements"));
        assertEquals(List.of(), texts(report, "onlyThere", "entities"));
        assertEquals(List.of(), texts(report, "onlyHere", "entities"));
        assertEquals(5, ((Map<?, ?>) report.get("moved")).get("amount"));
    }

    @Test
    void aNameThatOnlyLostItsLanguageIsNotLost() throws IOException {
        var report = compare(HEAD, HEAD.replace("\"Partner\"@en", "\"Partner\""));

        assertEquals(List.of(), texts(report, "onlyThere", "names"));
        assertEquals(1L, ((Map<?, ?>) report.get("onlyThere")).get("otherLanguage"));
    }

    @Test
    void anotherOrderOfLinesIsNoDifference() throws IOException {
        var report = compare(HEAD, HEAD.replace(":Partner a owl:Class ; rdfs:label \"Partner\"@en .\n", "")
                + ":Partner rdfs:label \"Partner\"@en ; a owl:Class .\n");

        for (String side : List.of("onlyThere", "onlyHere")) {
            for (String kind : List.of("entities", "statements", "names")) assertEquals(List.of(), texts(report, side, kind));
        }
    }

    @Test
    void saysWhenAFileCannotBeRead() throws IOException {
        assertNotNull(compare(HEAD, HEAD + ":Broken a").get("error"));
    }

    private Map<String, Object> compare(String there, String here) throws IOException {
        Path other = Files.writeString(folder.resolve("there.ttl"), there);
        Path file = Files.writeString(folder.resolve("here.ttl"), here);
        return OntologyComparison.between(other, file, file);
    }

    @SuppressWarnings("unchecked")
    private static List<Object> texts(Map<String, Object> report, String side, String kind) {
        var items = (List<Map<String, Object>>) ((Map<String, Object>) report.get(side)).get(kind);
        return items.stream().map(item -> item.get("text")).toList();
    }
}
