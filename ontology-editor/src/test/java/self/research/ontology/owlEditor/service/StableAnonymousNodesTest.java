package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.semanticweb.owlapi.model.AxiomType;
import org.semanticweb.owlapi.model.OWLAnnotationAssertionAxiom;
import org.semanticweb.owlapi.model.OWLAnonymousIndividual;
import org.semanticweb.owlapi.model.OWLOntology;

import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class StableAnonymousNodesTest {

    private static final String SHAPE_1 = "http://ex.org/o#Shape1";
    private static final String SHAPE_2 = "http://ex.org/o#Shape2";

    private OntologyMergeService service;

    @BeforeEach
    void setUp() {
        service = new OntologyMergeService(Mockito.mock(SparqlDatasetService.class), Mockito.mock(ProjectImportService.class),
                Mockito.mock(StorageManager.class), Mockito.mock(ProjectMetadataService.class), Mockito.mock(OntologyHistoryService.class));
    }

    private static String rdf(String shape1Min, String shape2Min) {
        return """
                <?xml version="1.0"?>
                <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:owl="http://www.w3.org/2002/07/owl#"
                  xmlns:sh="http://www.w3.org/ns/shacl#" xml:base="http://ex.org/o">
                  <owl:Ontology rdf:about="http://ex.org/o"/>
                  <owl:AnnotationProperty rdf:about="http://www.w3.org/ns/shacl#property"/>
                  <owl:AnnotationProperty rdf:about="http://www.w3.org/ns/shacl#path"/>
                  <owl:AnnotationProperty rdf:about="http://www.w3.org/ns/shacl#minCount"/>
                  <owl:Class rdf:about="http://ex.org/o#Shape1">
                    <sh:property><rdf:Description><sh:path rdf:resource="http://ex.org/o#p"/><sh:minCount>%s</sh:minCount></rdf:Description></sh:property>
                  </owl:Class>
                  <owl:Class rdf:about="http://ex.org/o#Shape2">
                    <sh:property><rdf:Description><sh:path rdf:resource="http://ex.org/o#p"/><sh:minCount>%s</sh:minCount></rdf:Description></sh:property>
                  </owl:Class>
                </rdf:RDF>
                """.formatted(shape1Min, shape2Min);
    }

    private OWLOntology load(String text) throws Exception {
        return service.loadOntologyFromRdf(text);
    }

    private static Set<OWLAnnotationAssertionAxiom> assertions(OWLOntology ontology) {
        return ontology.getAxioms(AxiomType.ANNOTATION_ASSERTION);
    }

    @Test
    void theSameFileLoadedTwiceHasEqualAnnotationAssertions() throws Exception {
        assertEquals(assertions(load(rdf("1", "1"))), assertions(load(rdf("1", "1"))));
    }

    @Test
    void identicalOntologiesLoadedSeparatelyTouchNothing() throws Exception {
        assertTrue(service.collectTouchedIris(load(rdf("1", "1")), load(rdf("1", "1"))).isEmpty());
    }

    @Test
    void aChangeInsideOneNestedRuleTouchesOnlyThatShape() throws Exception {
        var touched = service.collectTouchedIris(load(rdf("1", "1")), load(rdf("2", "1")));
        assertTrue(touched.contains(SHAPE_1));
        assertTrue(!touched.contains(SHAPE_2));
    }

    @Test
    void aDraftOnlyChangeIsNotAConflictWhenPublicIsUntouched() throws Exception {
        var baseline = load(rdf("1", "1"));
        var draftTouched = service.collectTouchedIris(baseline, load(rdf("2", "1")));
        var publicTouched = service.collectTouchedIris(baseline, load(rdf("1", "1")));
        assertTrue(draftTouched.contains(SHAPE_1));
        assertTrue(publicTouched.isEmpty());
    }

    @Test
    void changesOnBothSidesToTheSameShapeStillConflict() throws Exception {
        var baseline = load(rdf("1", "1"));
        var draftTouched = service.collectTouchedIris(baseline, load(rdf("2", "1")));
        var publicTouched = service.collectTouchedIris(baseline, load(rdf("3", "1")));
        draftTouched.retainAll(publicTouched);
        assertTrue(draftTouched.contains(SHAPE_1));
    }

    @Test
    void twoShapesWithTheSameRuleKeepTheirOwnNestedNode() throws Exception {
        var ontology = load(rdf("1", "1"));
        Map<String, String> nodeOf = assertions(ontology).stream()
                .filter(a -> a.getValue() instanceof OWLAnonymousIndividual)
                .collect(Collectors.toMap(a -> a.getSubject().asIRI().get().toString(), a -> a.getValue().toString()));
        assertEquals(2, nodeOf.size());
        assertNotEquals(nodeOf.get(SHAPE_1), nodeOf.get(SHAPE_2));
    }

    @Test
    void nestedNodeCountIsUnchangedByNaming() throws Exception {
        var ontology = load(rdf("1", "2"));
        long nodes = assertions(ontology).stream().filter(a -> a.getValue() instanceof OWLAnonymousIndividual).count();
        long details = assertions(ontology).stream().filter(a -> a.getSubject() instanceof OWLAnonymousIndividual).count();
        assertEquals(2, nodes);
        assertEquals(4, details);
    }
}
