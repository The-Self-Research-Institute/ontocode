package self.research.ontology.owlEditor.hierarchy;

import org.junit.jupiter.api.Test;
import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLClass;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.parameters.Imports;
import self.research.ontology.owlEditor.dto.ClassListPage;
import self.research.ontology.owlEditor.dto.OntologyDto.TreeNode;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class DesktopClassListTest {

    private static OWLOntology ontology(String... labels) throws Exception {
        var manager = OWLManager.createOWLOntologyManager();
        var factory = manager.getOWLDataFactory();
        OWLOntology ontology = manager.createOntology(IRI.create("http://ex/o"));
        int i = 0;
        for (String label : labels) {
            OWLClass cls = factory.getOWLClass(IRI.create("http://ex/c" + i++));
            manager.addAxiom(ontology, factory.getOWLDeclarationAxiom(cls));
            manager.addAxiom(ontology, factory.getOWLAnnotationAssertionAxiom(factory.getRDFSLabel(), cls.getIRI(),
                    factory.getOWLLiteral(label)));
        }
        return ontology;
    }

    @Test
    void aShortListKeepsTheFirstByLabelAndTheTrueTotal() throws Exception {
        ClassListPage page = new HierarchySnapshotBuilder().buildAllClasses(ontology("delta", "Alpha", "charlie", "Bravo"), 2, Imports.EXCLUDED);

        assertEquals(List.of("Alpha", "Bravo"), page.classes().stream().map(TreeNode::getLabel).toList());
        assertEquals(4, page.total());
        assertTrue(page.truncated());
    }

    @Test
    void aFullListIsNotMarkedAsShort() throws Exception {
        ClassListPage page = new HierarchySnapshotBuilder().buildAllClasses(ontology("b", "a"), 100, Imports.EXCLUDED);

        assertEquals(2, page.total());
        assertFalse(page.truncated());
    }
}
