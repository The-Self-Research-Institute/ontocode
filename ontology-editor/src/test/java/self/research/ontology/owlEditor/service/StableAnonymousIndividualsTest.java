package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.semanticweb.owlapi.model.AxiomType;
import org.semanticweb.owlapi.model.OWLAxiom;
import org.semanticweb.owlapi.model.OWLOntology;

import java.util.Set;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class StableAnonymousIndividualsTest {

    private static final String NS = "http://ex.org/o#";

    private OntologyMergeService service;

    @BeforeEach
    void setUp() {
        service = new OntologyMergeService(Mockito.mock(SparqlDatasetService.class), Mockito.mock(ProjectImportService.class),
                Mockito.mock(StorageManager.class), Mockito.mock(ProjectMetadataService.class), Mockito.mock(OntologyHistoryService.class));
    }

    private static String rdf(String toppingClass, String calories) {
        return """
                <?xml version="1.0"?>
                <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:owl="http://www.w3.org/2002/07/owl#"
                  xmlns:o="http://ex.org/o#" xml:base="http://ex.org/o">
                  <owl:Ontology rdf:about="http://ex.org/o"/>
                  <owl:Class rdf:about="http://ex.org/o#Pizza"/>
                  <owl:Class rdf:about="http://ex.org/o#Mushroom"/>
                  <owl:Class rdf:about="http://ex.org/o#Tomato"/>
                  <owl:ObjectProperty rdf:about="http://ex.org/o#hasTopping"/>
                  <owl:DatatypeProperty rdf:about="http://ex.org/o#calories"/>
                  <owl:NamedIndividual rdf:about="http://ex.org/o#Blank1">
                    <rdf:type rdf:resource="http://ex.org/o#Pizza"/>
                    <o:hasTopping><rdf:Description><rdf:type rdf:resource="http://ex.org/o#%s"/><o:calories>%s</o:calories></rdf:Description></o:hasTopping>
                  </owl:NamedIndividual>
                  <owl:NamedIndividual rdf:about="http://ex.org/o#Other">
                    <rdf:type rdf:resource="http://ex.org/o#Pizza"/>
                  </owl:NamedIndividual>
                </rdf:RDF>
                """.formatted(toppingClass, calories);
    }

    private static String twinsRdf() {
        return """
                <?xml version="1.0"?>
                <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:owl="http://www.w3.org/2002/07/owl#"
                  xmlns:o="http://ex.org/o#" xml:base="http://ex.org/o">
                  <owl:Ontology rdf:about="http://ex.org/o"/>
                  <owl:Class rdf:about="http://ex.org/o#Mushroom"/>
                  <owl:ObjectProperty rdf:about="http://ex.org/o#hasTopping"/>
                  <owl:NamedIndividual rdf:about="http://ex.org/o#Twin">
                    <o:hasTopping><rdf:Description><rdf:type rdf:resource="http://ex.org/o#Mushroom"/></rdf:Description></o:hasTopping>
                    <o:hasTopping><rdf:Description><rdf:type rdf:resource="http://ex.org/o#Mushroom"/></rdf:Description></o:hasTopping>
                  </owl:NamedIndividual>
                </rdf:RDF>
                """;
    }

    private OWLOntology load(String text) throws Exception {
        return service.loadOntologyFromRdf(text);
    }

    private static Set<OWLAxiom> facts(OWLOntology ontology) {
        return ontology.axioms()
                .filter(a -> a.isOfType(AxiomType.OBJECT_PROPERTY_ASSERTION, AxiomType.CLASS_ASSERTION, AxiomType.DATA_PROPERTY_ASSERTION))
                .collect(Collectors.toSet());
    }

    @Test
    void theSameFileLoadedTwiceHasEqualPropertyAndClassAssertions() throws Exception {
        assertEquals(facts(load(rdf("Mushroom", "40"))), facts(load(rdf("Mushroom", "40"))));
    }

    @Test
    void identicalOntologiesLoadedSeparatelyTouchNothing() throws Exception {
        assertTrue(service.collectTouchedIris(load(rdf("Mushroom", "40")), load(rdf("Mushroom", "40"))).isEmpty());
    }

    @Test
    void aChangedClassOnTheUnnamedItemIsStillADifference() throws Exception {
        var touched = service.collectTouchedIris(load(rdf("Mushroom", "40")), load(rdf("Tomato", "40")));
        assertTrue(touched.contains(NS + "Blank1"), touched.toString());
        assertFalse(touched.contains(NS + "Other"), touched.toString());
    }

    @Test
    void aChangedValueOnTheUnnamedItemIsStillADifference() throws Exception {
        var touched = service.collectTouchedIris(load(rdf("Mushroom", "40")), load(rdf("Mushroom", "55")));
        assertTrue(touched.contains(NS + "Blank1"), touched.toString());
    }

    @Test
    void twoIdenticalUnnamedItemsUnderOneOwnerStayTwoItems() throws Exception {
        OWLOntology once = load(twinsRdf());
        assertEquals(2, once.getAxioms(AxiomType.OBJECT_PROPERTY_ASSERTION).size());
        assertEquals(2, once.getAxioms(AxiomType.CLASS_ASSERTION).size());
        assertEquals(facts(once), facts(load(twinsRdf())));
    }
}
