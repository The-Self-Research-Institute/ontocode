package self.research.ontology.owlEditor.controller;

import org.junit.jupiter.api.Test;
import org.semanticweb.owlapi.formats.NTriplesDocumentFormat;
import org.semanticweb.owlapi.io.StreamDocumentSource;
import org.semanticweb.owlapi.model.IRI;
import org.semanticweb.owlapi.model.OWLOntology;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;
import self.research.ontology.common.owl.OntologyImports;
import self.research.ontology.owlEditor.service.ImportQueueManager;
import self.research.ontology.owlEditor.service.MainGraphRevisionService;
import self.research.ontology.owlEditor.service.ProjectAccessService;
import self.research.ontology.owlEditor.service.ProjectImportService;
import self.research.ontology.owlEditor.service.SparqlDatasetService;
import self.research.ontology.owlEditor.service.owlapi.OwlApiOntologyContext;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class InternalReasoningExportFailureTest {

    private static final String SELF_EQUIVALENT = "_:n <http://www.w3.org/2002/07/owl#equivalentClass> _:n .\n"
            + "_:n <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <http://www.w3.org/2002/07/owl#Restriction> .\n"
            + "_:n <http://www.w3.org/2002/07/owl#onProperty> <http://ex/p> .\n"
            + "_:n <http://www.w3.org/2002/07/owl#minCardinality> \"1\"^^<http://www.w3.org/2001/XMLSchema#nonNegativeInteger> .\n"
            + "<http://ex/p> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <http://www.w3.org/2002/07/owl#ObjectProperty> .\n";

    @Test
    void aFailedInMemoryExportAnswersAnErrorAndNeverFallsBackToTheTripleStore() throws Exception {
        OWLOntology ontology = OntologyImports.manager().loadOntologyFromOntologyDocument(new StreamDocumentSource(
                new ByteArrayInputStream(SELF_EQUIVALENT.getBytes(StandardCharsets.UTF_8)), IRI.create("urn:t:export"),
                new NTriplesDocumentFormat(), "application/n-triples"));
        SparqlDatasetService datasets = mock(SparqlDatasetService.class);
        ProjectImportService importService = mock(ProjectImportService.class);
        InternalReasoningSupportController controller = new InternalReasoningSupportController(datasets,
                mock(ImportQueueManager.class), mock(MainGraphRevisionService.class), importService,
                mock(ProjectAccessService.class));
        OwlApiOntologyContext context = mock(OwlApiOntologyContext.class);
        when(context.hasOntology("p1")).thenReturn(true);
        when(context.ontology("p1")).thenReturn(Optional.of(ontology));
        ReflectionTestUtils.setField(controller, "owlApiContext", context);

        assertEquals(500, controller.exportNTriples("p1", null, new MockHttpServletRequest()).getStatusCode().value());
        assertEquals(500, controller.exportTurtle("p1", null, false, new MockHttpServletRequest()).getStatusCode().value());
        verifyNoInteractions(importService);
    }
}
