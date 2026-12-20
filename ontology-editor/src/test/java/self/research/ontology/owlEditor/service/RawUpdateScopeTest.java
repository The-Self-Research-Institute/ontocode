package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class RawUpdateScopeTest {

    private static final String P = "PREFIX owl: <http://www.w3.org/2002/07/owl#>\nPREFIX ex: <http://ex/>\n"
            + "PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>\n";

    @Test
    void insertDataNamesItsSubjectsAfterPrefixesAreResolved() {
        Optional<List<String>> subjects = RawUpdateScope.boundedSubjects(P
                + "INSERT DATA { ex:o rdfs:comment \"x\" . ex:p a owl:Class }");
        assertEquals(List.of("http://ex/o", "http://ex/p"), subjects.orElseThrow());
    }

    @Test
    void deleteDataIsBounded() {
        assertEquals(List.of("http://ex/o"), RawUpdateScope.boundedSubjects(P
                + "DELETE DATA { ex:o rdfs:comment \"x\" }").orElseThrow());
    }

    @Test
    void deleteInsertWhereWithAFixedSubjectIsBounded() {
        assertEquals(List.of("http://ex/o"), RawUpdateScope.boundedSubjects(P
                + "DELETE { ex:o rdfs:label ?old } INSERT { ex:o rdfs:label \"n\" } WHERE { ex:o rdfs:label ?old }")
                .orElseThrow());
    }

    @Test
    void aVariableSubjectInTheTemplateIsNotBounded() {
        assertTrue(RawUpdateScope.boundedSubjects(P + "DELETE { ?s rdfs:label ?o } WHERE { ?s rdfs:label ?o }").isEmpty());
        assertTrue(RawUpdateScope.boundedSubjects(P + "INSERT { ?s a owl:Class } WHERE { ?s a owl:Thing }").isEmpty());
    }

    @Test
    void aBlankNodeSubjectIsNotBounded() {
        assertTrue(RawUpdateScope.boundedSubjects(P + "INSERT DATA { [] rdfs:label \"x\" }").isEmpty());
    }

    @Test
    void wholeGraphOperationsAndBrokenTextAreNotBounded() {
        assertTrue(RawUpdateScope.boundedSubjects("CLEAR ALL").isEmpty());
        assertTrue(RawUpdateScope.boundedSubjects("DELETE WHERE { ?s ?p ?o }").isEmpty());
        assertTrue(RawUpdateScope.boundedSubjects("INSERT DATA { not sparql").isEmpty());
        assertTrue(RawUpdateScope.boundedSubjects(" ").isEmpty());
        assertTrue(RawUpdateScope.boundedSubjects(null).isEmpty());
    }

    @Test
    void oneUnboundedOperationMakesTheWholeRequestUnbounded() {
        assertTrue(RawUpdateScope.boundedSubjects(P + "INSERT DATA { ex:o rdfs:label \"x\" } ;\n"
                + "DELETE WHERE { ?s ?p ?o }").isEmpty());
    }
}
