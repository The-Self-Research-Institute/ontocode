package self.research.ontology.common.profile;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.formats.FunctionalSyntaxDocumentFormat;
import org.semanticweb.owlapi.io.StringDocumentSource;
import org.semanticweb.owlapi.model.OWLOntology;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class OwlProfileW3cRulesTest {

    private static final String FUNCTIONAL = "Prefix(:=<urn:x#>) Prefix(owl:=<http://www.w3.org/2002/07/owl#>) "
            + "Prefix(rdfs:=<http://www.w3.org/2000/01/rdf-schema#>) Prefix(xsd:=<http://www.w3.org/2001/XMLSchema#>) "
            + "Ontology(<urn:x> Declaration(Class(:A)) Declaration(ObjectProperty(:p)) Declaration(DataProperty(:d)) "
            + "Declaration(NamedIndividual(:i)) %s)";
    private static final String TURTLE = "@prefix : <urn:x#> . @prefix owl: <http://www.w3.org/2002/07/owl#> . "
            + "@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> . <urn:x> a owl:Ontology . "
            + ":A a owl:Class . :B a owl:Class . :p a owl:ObjectProperty . %s";

    private static OWLOntology load(String document) throws Exception {
        return OWLManager.createOWLOntologyManager().loadOntologyFromOntologyDocument(new StringDocumentSource(document));
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> result(OWLOntology ontology, String profile) {
        Map<String, Object> report = OwlProfileChecker.check(ontology, List.of(profile),
                new OwlProfileLimits(0, 50, 0), OwlLoadGaps.of(ontology), () -> false);
        return ((List<Map<String, Object>>) report.get("profiles")).get(0);
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "SubObjectPropertyOf(:p owl:topObjectProperty)",
            "ObjectPropertyAssertion(owl:bottomObjectProperty :i :i)",
            "DataPropertyAssertion(owl:topDataProperty :i \"x\")",
            "SubDataPropertyOf(:d owl:bottomDataProperty)"})
    void rlDoesNotSupportTheBuiltInTopAndBottomProperties(String axiom) throws Exception {
        OWLOntology ontology = load(FUNCTIONAL.formatted(axiom));

        Map<String, Object> rl = result(ontology, "RL");

        assertEquals(OwlProfileChecker.VIOLATES, rl.get("state"));
        assertEquals(1, rl.get("violationCount"));
        Map<?, ?> violation = (Map<?, ?>) ((List<?>) rl.get("violations")).get(0);
        assertEquals("Use of a built-in property that OWL 2 RL does not support", violation.get("message"));
        assertEquals(OwlProfileChecker.CONFORMS, result(ontology, "DL").get("state"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"xsd:unsignedShort", "xsd:unsignedInt", "xsd:unsignedByte"})
    void rlAllowsTheUnsignedNumberTypes(String datatype) throws Exception {
        OWLOntology ontology = load(FUNCTIONAL.formatted("DataPropertyRange(:d " + datatype + ")"));

        assertEquals(OwlProfileChecker.CONFORMS, result(ontology, "RL").get("state"));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            ":A owl:equivalentClass [ a owl:Class ; owl:unionOf ( :B ) ] .",
            ":A owl:equivalentClass [ a owl:Class ; owl:intersectionOf ( :B ) ] .",
            ":A owl:equivalentClass [ a owl:Class ; owl:intersectionOf ( [ a owl:Restriction ; owl:onProperty :p ; owl:someValuesFrom :B ] ) ] ."})
    void dlAcceptsAOneItemUnionOrIntersectionReadFromRdf(String body) throws Exception {
        assertEquals(OwlProfileChecker.CONFORMS, result(load(TURTLE.formatted(body)), "DL").get("state"));
    }

    @Test
    void dlRejectsAOneItemUnionThatDidNotComeFromRdf() throws Exception {
        OWLOntology ontology = load(TURTLE.formatted(":A owl:equivalentClass [ a owl:Class ; owl:unionOf ( :B ) ] ."));
        ontology.getOWLOntologyManager().setOntologyFormat(ontology, new FunctionalSyntaxDocumentFormat());

        assertEquals(OwlProfileChecker.VIOLATES, result(ontology, "DL").get("state"));
    }

    @Test
    void aNoteOnANoteThatWasReadIsNotAGap() throws Exception {
        String notes = "<urn:x> rdfs:label \"L\" . :C a owl:Class ; rdfs:label \"M\" . "
                + "[] a owl:Annotation ; owl:annotatedSource <urn:x> ; owl:annotatedProperty rdfs:label ; "
                + "owl:annotatedTarget \"L\" ; rdfs:comment \"why\" . "
                + "_:m a owl:Axiom ; owl:annotatedSource :C ; owl:annotatedProperty rdfs:label ; "
                + "owl:annotatedTarget \"M\" ; rdfs:comment \"first\" . "
                + "[] a owl:Annotation ; owl:annotatedSource _:m ; owl:annotatedProperty rdfs:comment ; "
                + "owl:annotatedTarget \"first\" ; rdfs:seeAlso \"second\" .";
        OWLOntology ontology = load(TURTLE.formatted(notes));

        assertEquals(List.of(), OwlLoadGaps.of(ontology));
        assertTrue(ontology.annotations().anyMatch(a -> a.toString().contains("why")));
        assertTrue(ontology.axioms().anyMatch(a -> a.toString().contains("second")));
    }

    @Test
    void aNoteOnALabelThatDoesNotExistIsStillAGapInTheMainOntology() throws Exception {
        OWLOntology ontology = load(TURTLE.formatted("[] a owl:Annotation ; owl:annotatedSource <urn:x> ; "
                + "owl:annotatedProperty rdfs:label ; owl:annotatedTarget \"missing\" ; rdfs:comment \"why\" ."));

        List<String> gaps = OwlLoadGaps.of(ontology);

        assertEquals(1, gaps.size(), gaps.toString());
        assertTrue(gaps.get(0).endsWith("triples could not be read as axioms and were left out"), gaps.get(0));
    }

    @Test
    void aNoteOnANoteWithALanguageOrALinkIsReadToo() throws Exception {
        OWLOntology ontology = load(TURTLE.formatted("<urn:x> rdfs:label \"L\"@en ; rdfs:seeAlso <urn:more> . "
                + "[] a owl:Annotation ; owl:annotatedSource <urn:x> ; owl:annotatedProperty rdfs:label ; "
                + "owl:annotatedTarget \"L\"@en ; rdfs:comment \"why\" . "
                + "[] a owl:Annotation ; owl:annotatedSource <urn:x> ; owl:annotatedProperty rdfs:seeAlso ; "
                + "owl:annotatedTarget <urn:more> ; rdfs:comment \"where\" ."));

        assertEquals(List.of(), OwlLoadGaps.of(ontology));
    }

    @Test
    void aNoteAboutAnotherOntologyIsStillAGap() throws Exception {
        OWLOntology ontology = load(TURTLE.formatted("<urn:x> rdfs:label \"L\" . "
                + "[] a owl:Annotation ; owl:annotatedSource <urn:elsewhere> ; owl:annotatedProperty rdfs:label ; "
                + "owl:annotatedTarget \"L\" ; rdfs:comment \"why\" ."));

        assertEquals(1, OwlLoadGaps.of(ontology).size());
    }
}
