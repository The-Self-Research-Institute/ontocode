package self.research.ontology.common.profile;

import org.junit.jupiter.api.Test;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLOntology;
import self.research.ontology.common.owl.OntologyImports;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class OwlProfileOntologyLevelViolationTest {

    @Test
    void aViolationThatBelongsToTheOntologyAndNotToAnAxiomIsReportedWithoutFailing() throws Exception {
        OWLOntology ontology = OntologyImports.manager()
                .createOntology(IRI.create("http://www.w3.org/2002/07/owl#Thing"));

        Map<String, Object> report = OwlProfileChecker.check(ontology, null, new OwlProfileLimits(20, 0, 0),
                OwlLoadGaps.of(ontology), () -> false);

        List<?> profiles = (List<?>) report.get("profiles");
        assertEquals(4, profiles.size());
        Map<?, ?> dl = (Map<?, ?>) profiles.get(0);
        assertEquals("violates", dl.get("state"));
        List<?> violations = (List<?>) dl.get("violations");
        assertTrue(!violations.isEmpty());
        assertNull(((Map<?, ?>) violations.get(0)).get("axiom"));
    }

    @Test
    void anAnnotationOntoCodeKeepsOnTheOntologyForItsOwnHealthChecksIsNotReportedAsAProblem() throws Exception {
        org.semanticweb.owlapi.model.OWLOntologyManager manager = OntologyImports.manager();
        OWLOntology ontology = manager.createOntology(IRI.create("http://example.org/own"));
        org.semanticweb.owlapi.model.OWLDataFactory factory = manager.getOWLDataFactory();
        manager.applyChange(new org.semanticweb.owlapi.model.AddOntologyAnnotation(ontology, factory.getOWLAnnotation(
                factory.getOWLAnnotationProperty(IRI.create("urn:ontocode:health:shacl-shapes")),
                factory.getOWLLiteral("@prefix sh: <http://www.w3.org/ns/shacl#> ."))));

        Map<String, Object> report = OwlProfileChecker.check(ontology, null, new OwlProfileLimits(20, 0, 0),
                OwlLoadGaps.of(ontology), () -> false);

        Map<?, ?> dl = (Map<?, ?>) ((List<?>) report.get("profiles")).get(0);
        assertEquals("conforms", dl.get("state"));
    }
}
