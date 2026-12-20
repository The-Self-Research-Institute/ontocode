package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.model.impl.SimpleValueFactory;
import org.eclipse.rdf4j.rio.helpers.NTriplesUtil;
import org.semanticweb.owlapi.model.IRI;
import org.springframework.stereotype.Service;
import self.research.ontology.owlEditor.cache.ProjectOntologyCache;

@Service
public class HealthLabelGuard {

    public static final String LABEL = "http://www.w3.org/2000/01/rdf-schema#label";
    private static final String PREFERRED_LABEL = "http://www.w3.org/2004/02/skos/core#prefLabel";

    private final SparqlDatasetService graph;
    private final java.util.Optional<ProjectOntologyCache> desktopCache;
    private final java.util.Optional<DesktopOntologyLoader> desktopLoader;

    public HealthLabelGuard(SparqlDatasetService graph, java.util.Optional<ProjectOntologyCache> desktopCache,
                            java.util.Optional<DesktopOntologyLoader> desktopLoader) {
        this.graph = graph;
        this.desktopCache = desktopCache;
        this.desktopLoader = desktopLoader;
    }

    public boolean canAdd(String projectId, String entityIri, boolean desktop, String draftUser) {
        if (desktop) {
            var iri = IRI.create(entityIri);
            var model = desktopCache.flatMap(cache -> cache.get(projectId)).orElseThrow(HealthLabelGuard::desktopNotReady);
            return model.ontology().containsEntityInSignature(iri) && !hasLabel(model, iri);
        }
        var value = SimpleValueFactory.getInstance().createIRI(entityIri);
        String query = """
                PREFIX owl: <http://www.w3.org/2002/07/owl#>
                SELECT ?entity WHERE {
                    VALUES ?entity { %s }
                    VALUES ?type { owl:Class owl:ObjectProperty owl:DatatypeProperty owl:NamedIndividual }
                    ?entity a ?type .
                    FILTER NOT EXISTS {
                        ?entity (<%s>|<%s>) ?label .
                        FILTER(isLiteral(?label))
                    }
                } LIMIT 1
                """.formatted(NTriplesUtil.toNTriplesString(value), LABEL, PREFERRED_LABEL);
        try {
            var scope = HealthReportGraphs.scope(graph, projectId, draftUser);
            return !scope.select(query, 3, 1, 16_384).rows().isEmpty();
        } catch (HealthReportGraphs.ScopeUnavailable e) {
            throw new HealthReportService.ReportError(409, "SAVED_GRAPH_NOT_READY", "NOT_READY",
                    "The saved graph scope could not be verified. Check the ontology again.", null);
        }
    }

    public void prepareDesktop(String projectId) {
        if (!desktopCache.map(cache -> cache.has(projectId)).orElse(false)) {
            desktopLoader.ifPresent(loader -> loader.warmProject(projectId, 3_000));
        }
        if (!desktopCache.map(cache -> cache.has(projectId)).orElse(false)) throw desktopNotReady();
    }

    public HealthReportService.Page suppressUnsavedFixes(String projectId, HealthReportService.Page page) {
        var model = desktopCache.flatMap(cache -> cache.get(projectId));
        if (!"SAVED".equals(page.scope()) || model.isEmpty() || page.issues().isEmpty()) return page;
        var issues = page.issues().stream().map(issue -> {
            if (!issue.fixAvailable() || !hasLabel(model.get(), IRI.create(issue.navigationTarget().entityIri()))) {
                return issue;
            }
            return new HealthReportService.Issue(issue.id(), issue.code(), issue.severity(), issue.message(),
                    issue.navigationTarget(), issue.propertyIri(), false, issue.shacl(), "LABEL_IN_UNSAVED_COPY", issue.occurrences());
        }).toList();
        return new HealthReportService.Page(page.reportId(), page.scope(), page.revision(), page.status(), issues,
                page.nextCursor(), page.totalIssues(), page.totalsBySeverity(), page.checks(), page.checkedAt(),
                page.incompleteReasons(), page.retryAfterSeconds(), page.comparisonBaselineReportId(), page.groups());
    }

    private static boolean hasLabel(ProjectOntologyCache.CachedOntology model, IRI iri) {
        return model.ontology().annotationAssertionAxioms(iri).anyMatch(axiom ->
                labelProperty(axiom.getProperty().getIRI().toString()) && axiom.getValue().asLiteral().isPresent());
    }

    private static HealthReportService.ReportError desktopNotReady() {
        return new HealthReportService.ReportError(409, "SAVED_GRAPH_NOT_READY", "NOT_READY",
                "The working ontology is still opening. Try again when it is ready.", null);
    }

    private static boolean labelProperty(String property) {
        return LABEL.equals(property) || PREFERRED_LABEL.equals(property);
    }
}
