package self.research.ontology.owlEditor.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.Optional;

@Component
public class GraphMemoryRoute {

    public enum Route { DATABASE, MEMORY, WARMING }

    private final boolean memoryFirst;
    private final SparqlDatasetService datasets;
    private final DesktopHierarchyService desktop;
    private final DesktopOntologyLoader loader;

    public GraphMemoryRoute(@Value("${ontocode.desktop.owlapi-first:false}") boolean memoryFirst, SparqlDatasetService datasets,
                            Optional<DesktopHierarchyService> desktop, Optional<DesktopOntologyLoader> loader) {
        this.memoryFirst = memoryFirst;
        this.datasets = datasets;
        this.desktop = desktop.orElse(null);
        this.loader = loader.orElse(null);
    }

    public Route route(String projectId) {
        if (!memoryFirst || desktop == null) {
            return Route.DATABASE;
        }
        String userId = SparqlQueryContext.getUserId();
        if (userId != null && !userId.isBlank() && datasets.hasActiveDraftOverlay(projectId, userId)) {
            return Route.DATABASE;
        }
        if (desktop.hasOntology(projectId)) {
            return Route.MEMORY;
        }
        if (loader != null) {
            loader.triggerLazyLoadIfNeeded(projectId);
        }
        return Route.WARMING;
    }
}
