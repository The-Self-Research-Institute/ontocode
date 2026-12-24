package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLClass;
import org.semanticweb.owlapi.model.OWLDataFactory;
import org.semanticweb.owlapi.model.OWLNamedIndividual;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.OWLOntologyManager;
import org.semanticweb.owlapi.model.parameters.Imports;
import org.semanticweb.owlapi.reasoner.OWLReasoner;
import org.semanticweb.owlapi.reasoner.structural.StructuralReasonerFactory;
import self.research.ontology.owlEditor.dto.OntologyDto;
import self.research.ontology.owlEditor.hierarchy.HierarchySnapshotBuilder;
import self.research.ontology.owlEditor.hierarchy.OntologyMetricsComputer;
import self.research.ontology.owlEditor.service.search.EntitySearch.EntityType;
import self.research.ontology.owlEditor.service.search.EntitySearch.SearchRequest;
import self.research.ontology.owlEditor.service.search.EntitySearchOwlApi;
import self.research.ontology.owlEditor.service.search.SearchMatcher;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class CitationHiddenOnScreenTest {

    private static final String NS = "http://ex.org/t#";

    private final HierarchySnapshotBuilder builder = new HierarchySnapshotBuilder();
    private final OWLOntologyManager manager = OWLManager.createOWLOntologyManager();
    private final OWLDataFactory df = manager.getOWLDataFactory();
    private OWLOntology ontology;

    private OWLClass cls(String iri) {
        return df.getOWLClass(IRI.create(iri));
    }

    private OWLNamedIndividual individual(String iri) {
        return df.getOWLNamedIndividual(IRI.create(iri));
    }

    private void label(OWLClass c, String text) {
        manager.addAxiom(ontology, df.getOWLAnnotationAssertionAxiom(df.getRDFSLabel(), c.getIRI(), df.getOWLLiteral(text)));
    }

    @BeforeEach
    void projectWithOneRealClassOneRealIndividualAndOneCitation() throws Exception {
        ontology = manager.createOntology(IRI.create("http://ex.org/t"));
        OWLClass real = cls(NS + "Real");
        OWLClass document = cls(CitationVisibility.BIBO_DOCUMENT);
        manager.addAxiom(ontology, df.getOWLDeclarationAxiom(real));
        label(real, "Real");
        manager.addAxiom(ontology, df.getOWLDeclarationAxiom(document));
        manager.addAxiom(ontology, df.getOWLClassAssertionAxiom(real, individual(NS + "pizza1")));
        manager.addAxiom(ontology, df.getOWLClassAssertionAxiom(document, individual("urn:citation:AB12")));
    }

    private List<String> ids(List<OntologyDto.TreeNode> nodes) {
        return nodes.stream().map(OntologyDto.TreeNode::getId).toList();
    }

    private OWLReasoner reasoner() {
        return new StructuralReasonerFactory().createNonBufferingReasoner(ontology);
    }

    @Test
    void theClassTreeRootsAndTheReadyCountLeaveOutTheCitationClass() {
        assertEquals(List.of(NS + "Real"), ids(builder.buildTopLevel(ontology, reasoner(), 100, 0, Imports.EXCLUDED)));
        assertEquals(1, builder.countTopLevelCandidates(ontology, reasoner(), Imports.EXCLUDED));
        assertEquals(List.of(NS + "Real"), builder.assertedTopLevelCandidates(ontology, Imports.EXCLUDED).stream()
                .map(c -> c.getIRI().toString()).toList());
    }

    @Test
    void aProjectWithOnlyCitationsHasAnEmptyTree() throws Exception {
        manager.removeAxioms(ontology, ontology.getAxioms(Imports.EXCLUDED));
        manager.addAxiom(ontology, df.getOWLDeclarationAxiom(cls(CitationVisibility.BIBO_DOCUMENT)));
        manager.addAxiom(ontology, df.getOWLClassAssertionAxiom(cls(CitationVisibility.BIBO_DOCUMENT), individual("urn:citation:AB12")));

        assertEquals(0, builder.countTopLevelCandidates(ontology, reasoner(), Imports.EXCLUDED));
        assertTrue(builder.buildTopLevel(ontology, reasoner(), 100, 0, Imports.EXCLUDED).isEmpty());
        assertEquals(0, ModelMetrics.counts(ontology).get("classCount"));
        assertEquals(0, ModelMetrics.counts(ontology).get("individualCount"));
    }

    @Test
    void theAllClassesListLeavesOutTheCitationClass() {
        assertEquals(List.of(NS + "Real"), ids(builder.buildAllClasses(ontology, 100, Imports.EXCLUDED).classes()));
    }

    @Test
    void aLabelledCitationClassStaysInTheTreeAndTheList() {
        label(cls(CitationVisibility.BIBO_DOCUMENT), "Document");

        List<String> expected = List.of(NS + "Real", CitationVisibility.BIBO_DOCUMENT);
        assertEquals(expected, ids(builder.buildTopLevel(ontology, reasoner(), 100, 0, Imports.EXCLUDED)).stream().sorted().toList());
        assertEquals(expected, ids(builder.buildAllClasses(ontology, 100, Imports.EXCLUDED).classes()).stream().sorted().toList());
    }

    @Test
    void theCountsLeaveOutTheCitationRecordAndItsClass() {
        Map<String, Object> model = ModelMetrics.counts(ontology);
        Map<String, Object> computed = new OntologyMetricsComputer().computeAsserted(ontology);

        assertEquals(1, model.get("classCount"));
        assertEquals(1, model.get("individualCount"));
        assertEquals(1L, computed.get("classCount"));
        assertEquals(1L, computed.get("individualCount"));
    }

    @Test
    void searchDoesNotFindTheCitationRecordOrItsClass() {
        SearchRequest request = new SearchRequest(SearchMatcher.of("a", false, false, false, false),
                EntityType.parse(null), false, true, false, 5000, true);

        Map<String, Object> response = new EntitySearchOwlApi(builder).search(ontology, request, Imports.EXCLUDED);

        List<String> found = new ArrayList<>();
        ((Map<?, ?>) response.get("groups")).values().forEach(group -> ((List<?>) group)
                .forEach(hit -> found.add(String.valueOf(((Map<?, ?>) hit).get("id")))));
        assertTrue(found.stream().noneMatch(id -> id.startsWith("urn:citation:") || id.equals(CitationVisibility.BIBO_DOCUMENT)), found.toString());
        assertTrue(found.contains(NS + "pizza1") || found.contains(NS + "Real"), found.toString());
    }
}
