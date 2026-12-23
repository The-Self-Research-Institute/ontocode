package self.research.ontology.reasoner.service;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;
import org.semanticweb.HermiT.ReasonerFactory;
import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLDataFactory;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.OWLOntologyManager;
import org.semanticweb.owlapi.reasoner.OWLReasoner;
import org.semanticweb.owlapi.vocab.OWL2Datatype;

class HermitXmlValueTest {

    @Test
    void theSameXmlWrittenDifferentlyIsOneValue() throws Exception {
        assertTrue(oneValueAllowed("<a x='1' y='2'/>", "<a y=\"2\" x=\"1\"></a>"));
    }

    @Test
    void differentXmlIsTwoValues() throws Exception {
        assertFalse(oneValueAllowed("<a x='1'/>", "<a x='2'/>"));
    }

    private static boolean oneValueAllowed(String first, String second) throws Exception {
        OWLOntologyManager manager = OWLManager.createOWLOntologyManager();
        OWLDataFactory factory = manager.getOWLDataFactory();
        OWLOntology ontology = manager.createOntology(IRI.create("http://example.org/xml"));
        var note = factory.getOWLDataProperty(IRI.create("http://example.org/xml#note"));
        var item = factory.getOWLNamedIndividual(IRI.create("http://example.org/xml#item"));
        var xml = factory.getOWLDatatype(OWL2Datatype.RDF_XML_LITERAL.getIRI());
        manager.addAxiom(ontology, factory.getOWLFunctionalDataPropertyAxiom(note));
        manager.addAxiom(ontology, factory.getOWLDataPropertyAssertionAxiom(note, item, factory.getOWLLiteral(first, xml)));
        manager.addAxiom(ontology, factory.getOWLDataPropertyAssertionAxiom(note, item, factory.getOWLLiteral(second, xml)));
        OWLReasoner reasoner = new ReasonerFactory().createReasoner(ontology);
        try {
            return reasoner.isConsistent();
        } finally {
            reasoner.dispose();
        }
    }
}
