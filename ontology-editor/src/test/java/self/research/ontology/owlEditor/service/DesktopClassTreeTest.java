package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.io.StringDocumentSource;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLOntology;
import org.semanticweb.owlapi.model.parameters.Imports;
import self.research.ontology.owlEditor.dto.OntologyDto.TreeNode;
import self.research.ontology.owlEditor.hierarchy.HierarchySnapshotBuilder;
import self.research.ontology.owlEditor.service.infer.InferenceSource;
import self.research.ontology.owlEditor.service.owlapi.OwlApiOntologyContext;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class DesktopClassTreeTest {

    private static final String NS = "http://ex/";
    private static final String TEXT = """
            @prefix : <http://ex/> . @prefix owl: <http://www.w3.org/2002/07/owl#> . @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
            <http://ex/o> a owl:Ontology . :partOf a owl:ObjectProperty .
            :A a owl:Class ; rdfs:label "Animal"@en , "Tier"@de ; rdfs:comment "Alive" .
            :B a owl:Class ; rdfs:subClassOf :A , [ a owl:Restriction ; owl:onProperty :partOf ; owl:someValuesFrom :C ] .
            :C a owl:Class ; rdfs:subClassOf :A ; owl:deprecated true ; <http://www.geneontology.org/formats/oboInOwl#hasExactSynonym> "Beast" .
            :D a owl:Class ; rdfs:subClassOf :B , :C .
            """;

    private final HierarchySnapshotBuilder builder = new HierarchySnapshotBuilder();
    private OWLOntology ontology;
    private GraphTreeService graphs;

    @BeforeEach
    void open() throws Exception {
        ontology = OWLManager.createOWLOntologyManager().loadOntologyFromOntologyDocument(new StringDocumentSource(TEXT));
        OwlApiOntologyContext open = mock(OwlApiOntologyContext.class);
        when(open.ontology("p")).thenReturn(Optional.of(ontology));
        graphs = new GraphTreeService(mock(OntologyQueryService.class), mock(SparqlDatasetService.class), mock(InferenceSource.class),
                Optional.of(new DesktopClassTree(open, builder)));
    }

    private static Map<String, String> facts(List<TreeNode> nodes) {
        Map<String, String> facts = new TreeMap<>();
        nodes.forEach(node -> facts.put(node.getId(), node.getLabel() + node.getDescription() + node.getSubClassOf() + node.getRestrictions()));
        return facts;
    }

    @Test
    void theDesktopGraphHasTheSameFactsAsTheFullDesktopList() {
        GraphTreeService.Start start = graphs.start("p", true);

        assertEquals(4, start.total());
        assertEquals(facts(builder.buildAllClasses(ontology, 100, Imports.EXCLUDED).classes()), facts(start.classes()));
        TreeNode top = start.classes().get(0);
        assertEquals(NS + "A", top.getId());
        assertEquals(2, top.getChildCount());
        assertTrue(start.classes().stream().filter(node -> node.getId().equals(NS + "C")).findFirst().orElseThrow().getDeprecated());
    }

    @Test
    void theDesktopOutlineListsTheSameTreeAndFindsNamesInEveryLanguage() {
        ClassOutlinePages.Page outline = graphs.outline("p", true, null, "0-9", false);

        assertEquals(List.of("Thing", "Animal", "B", "D", "C", "D"), outline.rows().stream().map(ClassOutlinePages.Row::label).toList());
        assertEquals(1, graphs.outlineFind("p", true, null, "tier", 0).matches());
        assertEquals(1, graphs.outlineFind("p", true, null, "animal", 0).matches());
        assertEquals(List.of(NS + "C"), graphs.outlineFind("p", true, null, "beast", 1).ids());
    }

    @Test
    void anEditOnDesktopIsSeenOnTheNextClick() {
        assertEquals(2, graphs.branch("p", true, NS + "A", 0, 20).total());
        var factory = ontology.getOWLOntologyManager().getOWLDataFactory();
        ontology.getOWLOntologyManager().addAxiom(ontology, factory.getOWLSubClassOfAxiom(
                factory.getOWLClass(IRI.create(NS + "E")), factory.getOWLClass(IRI.create(NS + "A"))));

        assertEquals(3, graphs.branch("p", true, NS + "A", 0, 20).total());
    }
}
