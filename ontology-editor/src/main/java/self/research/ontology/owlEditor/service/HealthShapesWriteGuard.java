package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.query.TupleQueryResult;
import org.semanticweb.owlapi.model.OWLLiteral;
import org.semanticweb.owlapi.model.OWLOntology;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Component;
import self.research.ontology.owlEditor.cache.ProjectOntologyCache;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Supplier;

@Component
public class HealthShapesWriteGuard {

    static final String PROPERTY = HealthShaclTrial.SHAPES_PROPERTY;
    private static final String QUERY = "SELECT ?shape WHERE { ?ontology a <http://www.w3.org/2002/07/owl#Ontology> ; <"
            + PROPERTY + "> ?shape }";

    private final ProjectWriteLockRegistry locks;
    private final SparqlDatasetService datasetService;

    @Autowired(required = false)
    private org.springframework.beans.factory.ObjectProvider<DesktopOwlApiMutationService> desktopProvider;

    private DesktopOwlApiMutationService desktopService() {
        return desktopProvider == null ? null : desktopProvider.getIfAvailable();
    }

    @Autowired(required = false)
    @Nullable
    private ProjectOntologyCache ontologyCache;

    public HealthShapesWriteGuard(ProjectWriteLockRegistry locks, @Lazy SparqlDatasetService datasetService) {
        this.locks = locks;
        this.datasetService = datasetService;
    }

    public static <T> T guard(@Nullable HealthShapesWriteGuard guard, Write write, Supplier<T> work) {
        if (guard == null || !write.touchesShapes()) {
            return work.get();
        }
        return guard.locks.exclusive(write.projectId(), () -> {
            if (!write.allows(guard.current(write))) {
                throw new ShapesChanged();
            }
            return work.get();
        });
    }

    List<String> current(Write write) {
        DesktopOwlApiMutationService desktopOwlApi = desktopService();
        if (!write.draft() && desktopOwlApi != null && desktopOwlApi.isAuthoritative(write.projectId())) {
            OWLOntology ontology = ontologyCache == null ? null
                    : ontologyCache.get(write.projectId()).map(ProjectOntologyCache.CachedOntology::ontology).orElse(null);
            if (ontology == null) {
                throw new ShapesChanged();
            }
            return ontology.annotations()
                    .filter(a -> PROPERTY.equals(a.getProperty().getIRI().toString()))
                    .map(a -> a.getValue().asLiteral().map(OWLLiteral::getLiteral).orElse(a.getValue().toString()))
                    .toList();
        }
        String previousUser = SparqlQueryContext.getUserId();
        boolean previousDraft = SparqlQueryContext.wantsDraft();
        SparqlQueryContext.setUserId(write.draft() ? write.userId() : previousUser);
        SparqlQueryContext.setWantsDraft(write.draft());
        try (TupleQueryResult rows = datasetService.execSelect(write.projectId(), QUERY)) {
            List<String> values = new ArrayList<>();
            while (rows.hasNext()) {
                values.add(rows.next().getValue("shape").stringValue());
            }
            return values;
        } finally {
            SparqlQueryContext.setUserId(previousUser);
            SparqlQueryContext.setWantsDraft(previousDraft);
        }
    }

    public record Write(String projectId, boolean draft, String userId, String property, String replacedProperty,
                        String oldValue, boolean replace) {

        public static Write add(String projectId, boolean draft, String userId, String property, String text) {
            rejectInvalid(property, text);
            return new Write(projectId, draft, userId, property, null, null, false);
        }

        public static Write replace(String projectId, boolean draft, String userId, String property,
                                    String originalProperty, String oldValue, String newText) {
            rejectInvalid(property, newText);
            String replaced = originalProperty == null || originalProperty.isBlank() ? property : originalProperty;
            return new Write(projectId, draft, userId, property, replaced, oldValue, true);
        }

        private static void rejectInvalid(String property, String text) {
            if (!PROPERTY.equals(property)) {
                return;
            }
            HealthShapeSaveCheck.Problem problem = HealthShapeSaveCheck.inspect(text);
            if (problem != null) {
                throw new ShapesInvalid(problem.reason(), problem.message());
            }
        }

        boolean touchesShapes() {
            return PROPERTY.equals(property) || PROPERTY.equals(replacedProperty);
        }

        boolean allows(List<String> current) {
            if (replace && PROPERTY.equals(replacedProperty)) {
                return current.size() == 1 && current.get(0).equals(oldValue);
            }
            return current.isEmpty();
        }
    }

    public abstract static class ShapesRejected extends RuntimeException {

        ShapesRejected(String message) {
            super(message);
        }

        public abstract ResponseEntity<Map<String, Object>> response();
    }

    public static final class ShapesInvalid extends ShapesRejected {

        private final String reason;
        private final String detail;

        ShapesInvalid(String reason, String detail) {
            super("SHAPES_INVALID");
            this.reason = reason;
            this.detail = detail;
        }

        @Override
        public ResponseEntity<Map<String, Object>> response() {
            return ResponseEntity.status(HttpStatus.UNPROCESSABLE_ENTITY).body(Map.of("success", false,
                    "error", "SHAPES_INVALID", "reason", reason, "message", detail));
        }
    }

    public static final class ShapesChanged extends ShapesRejected {

        public ShapesChanged() {
            super("SHAPES_CHANGED");
        }

        @Override
        public ResponseEntity<Map<String, Object>> response() {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("success", false, "error", "SHAPES_CHANGED",
                    "message", "The shape rules changed since you opened them. Reload them and try again."));
        }
    }
}
