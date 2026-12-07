package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import org.semanticweb.owlapi.apibinding.OWLManager;
import org.semanticweb.owlapi.model.IRI;
import self.research.ontology.owlEditor.cache.ProjectOntologyCache;
import self.research.ontology.owlEditor.service.HealthReportService.*;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class HealthLabelGuardTest {
    private final ProjectOntologyCache cache = mock(ProjectOntologyCache.class);
    private final DesktopOntologyLoader loader = mock(DesktopOntologyLoader.class);
    private final HealthLabelGuard guard =
            new HealthLabelGuard(mock(SparqlDatasetService.class), Optional.of(cache), Optional.of(loader));

    @Test
    void explicitFixCanWarmEvictedModelAndDistinguishesUnavailableFromStale() {
        when(cache.has("project")).thenReturn(false, true);
        guard.prepareDesktop("project");
        verify(loader).warmProject("project", 3_000);

        var error = assertThrows(HealthReportService.ReportError.class,
                () -> guard.canAdd("project", "urn:entity:Bird", true, null));
        assertEquals("SAVED_GRAPH_NOT_READY", error.code());
    }

    @Test
    void savedPageRetainsFindingAndSuppressesFixForWorkingCopyLabel() throws Exception {
        var manager = OWLManager.createConcurrentOWLOntologyManager();
        var ontology = manager.createOntology();
        var factory = manager.getOWLDataFactory();
        var bird = IRI.create("urn:entity:Bird");
        manager.addAxiom(ontology, factory.getOWLAnnotationAssertionAxiom(factory.getRDFSLabel(), bird,
                factory.getOWLLiteral("Bird")));
        when(cache.get("project")).thenReturn(Optional.of(new ProjectOntologyCache.CachedOntology(
                ontology, null, manager, true)));
        var issue = new Issue("label", "MISSING_LABEL", Severity.WARNING, "Missing label",
                new Target("ENTITY", bird.toString(), "CLASS", null, null), HealthLabelGuard.LABEL, true);
        var page = new Page("report", "SAVED", "revision", Status.COMPLETE, List.of(issue), null, 1,
                Map.of(Severity.WARNING, new Total(1, true)), List.of(), null, List.of(), null);
        var decorated = guard.suppressUnsavedFixes("project", page);

        assertEquals(1, decorated.totalIssues());
        assertFalse(decorated.issues().getFirst().fixAvailable());
        assertEquals("LABEL_IN_UNSAVED_COPY", decorated.issues().getFirst().fixUnavailableReason());
        verifyNoInteractions(loader);
    }
}
