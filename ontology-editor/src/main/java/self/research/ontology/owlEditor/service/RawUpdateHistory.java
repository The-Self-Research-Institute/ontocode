package self.research.ontology.owlEditor.service;

import lombok.extern.slf4j.Slf4j;
import org.eclipse.rdf4j.model.Model;
import org.eclipse.rdf4j.query.QueryResults;
import org.eclipse.rdf4j.repository.RepositoryConnection;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Component;
import self.research.ontology.owlEditor.cache.ProjectOntologyCache;
import self.research.ontology.owlEditor.service.delta.CanonicalGraph;

@Slf4j
@Component
public class RawUpdateHistory {

    private final SparqlDatasetService datasetService;

    @Autowired(required = false) @Nullable
    private OntologyHistoryService historyService;

    @Autowired(required = false) @Lazy @Nullable
    private DraftTrackingService draftTrackingService;

    @Autowired(required = false) @Nullable
    private DesktopOwlApiMutationService desktopOwlApi;

    @Autowired(required = false) @Nullable
    private ProjectOntologyCache ontologyCache;

    @Autowired(required = false) @Nullable
    private BoundedUpdateHistory bounded;

    public RawUpdateHistory(SparqlDatasetService datasetService) {
        this.datasetService = datasetService;
    }

    public record Ticket(Model whole, BoundedUpdateHistory.Plan plan) {}

    public Ticket begin(String projectId, String sparql, boolean draft, String userId, String username, ChangeOrigin origin) {
        if (historyService == null || draft && (userId == null || userId.isBlank())) {
            return null;
        }
        boolean rule = origin != null && origin.ruleNote() != null;
        if (rule || !draft && desktopOwlApi != null && desktopOwlApi.isAuthoritative(projectId)) {
            Model whole = snapshot(projectId, draft, userId, rule);
            return whole == null ? null : new Ticket(whole, null);
        }
        Model whole = cappedSnapshot(projectId, draft, userId);
        if (whole == null) {
            return null;
        }
        if (whole.size() <= Limit.WHOLE_GRAPH_MAX_TRIPLES.value()) {
            return new Ticket(whole, null);
        }
        String actor = RequestActor.recordedId(null, userId, draft);
        return bounded == null ? refuse() : bounded.begin(projectId, draft, actor, username, sparql)
                .map(plan -> new Ticket(null, plan)).orElseGet(RawUpdateHistory::refuse);
    }

    public void finish(Ticket ticket, String projectId, boolean draft, String userId, String username, ChangeOrigin base) {
        if (ticket.plan() != null) {
            bounded.finish(ticket.plan(), userId, username, base);
        } else {
            record(projectId, draft, userId, username, ticket.whole(), base);
        }
    }

    private static Ticket refuse() {
        throw new SparqlUpdateTooLargeException("This project is too large to record an update that matches patterns "
                + "for Undo. Change named items instead, for example with INSERT DATA or DELETE DATA on one item.");
    }

    private Model cappedSnapshot(String projectId, boolean draft, String userId) {
        try {
            return draft ? readDraft(projectId, userId, false) : readPublicCapped(projectId);
        } catch (RuntimeException e) {
            log.warn("[UNDO] Could not read the graph before the raw update for project {}: {}", projectId, e.getMessage());
            return null;
        }
    }

    private Model readPublicCapped(String projectId) {
        Model model = new org.eclipse.rdf4j.model.impl.LinkedHashModel();
        int cap = Limit.WHOLE_GRAPH_MAX_TRIPLES.value();
        try (var result = datasetService.execConstructAll(projectId)) {
            while (result.hasNext() && model.size() <= cap) {
                model.add(result.next());
            }
        }
        return model;
    }

    public boolean enabled() {
        return historyService != null;
    }

    public Model snapshot(String projectId, boolean draft, String userId) {
        return snapshot(projectId, draft, userId, false);
    }

    public Model snapshot(String projectId, boolean draft, String userId, boolean unbounded) {
        if (historyService == null || draft && (userId == null || userId.isBlank())) {
            return null;
        }
        try {
            if (!draft && desktopOwlApi != null && desktopOwlApi.isAuthoritative(projectId)) {
                return OwlApiModelSnapshot.of(ontologyCache, projectId).orElse(null);
            }
            return draft ? readDraft(projectId, userId, unbounded) : readPublic(projectId);
        } catch (RuntimeException e) {
            log.warn("[UNDO] Could not read the graph before the raw update for project {}: {}", projectId, e.getMessage());
            return null;
        }
    }

    public void record(String projectId, boolean draft, String userId, String username, Model before) {
        record(projectId, draft, userId, username, before, null);
    }

    public void record(String projectId, boolean draft, String userId, String username, Model before,
                       ChangeOrigin base) {
        if (before == null || historyService == null) {
            return;
        }
        boolean rule = base != null && base.ruleNote() != null;
        Model after = snapshot(projectId, draft, userId, rule);
        if (after == null) {
            return;
        }
        if (rule) {
            Model[] scoped = RuleGraphScope.pair(before, after);
            recordRule(projectId, draft, userId, username, scoped[0], scoped[1], base);
            return;
        }
        boolean stable = before.size() <= Limit.WHOLE_GRAPH_MAX_TRIPLES.value() && after.size() <= Limit.WHOLE_GRAPH_MAX_TRIPLES.value();
        Model oldSide = stable ? CanonicalGraph.canonicalise(before) : before;
        Model newSide = stable ? CanonicalGraph.canonicalise(after) : after;
        ChangeOrigin origin = ExactOrigins.withDelta(base == null ? ChangeOrigin.manual() : base, before, after);
        boolean changed = new CodeViewHistoryRecorder(historyService, draft && !DraftRecordScope.active() ? draftTrackingService : null)
                .record(projectId, userId, username, oldSide, newSide, draft, origin, false);
        DraftRecordScope.observed(origin.changeSetId(), changed || !stable);
    }

    private void recordRule(String projectId, boolean draft, String userId, String username, Model before, Model after,
                            ChangeOrigin base) {
        ChangeOrigin origin = ExactOrigins.withRuleDelta(base, before, after);
        boolean changed = new CodeViewHistoryRecorder(historyService, draft && !DraftRecordScope.active() ? draftTrackingService : null)
                .record(projectId, userId, username, CanonicalGraph.canonicalise(before), CanonicalGraph.canonicalise(after),
                        draft, origin, false);
        DraftRecordScope.observed(origin.changeSetId(), changed);
    }

    private Model readPublic(String projectId) {
        try (var result = datasetService.execConstructAll(projectId)) {
            return QueryResults.asModel(result);
        }
    }

    private Model readDraft(String projectId, String userId, boolean unbounded) {
        SparqlDatasetService.ProjectGraphTarget target = datasetService.graphTarget(projectId);
        String graph = datasetService.getDraftGraphUri(projectId, userId);
        String query = "CONSTRUCT { ?s ?p ?o } FROM <" + graph + "> WHERE { ?s ?p ?o }"
                + (unbounded ? "" : " LIMIT " + (Limit.WHOLE_GRAPH_MAX_TRIPLES.value() + 1));
        try (RepositoryConnection connection = TolerantRdfParsing.apply(target.repository().getConnection())) {
            return QueryResults.asModel(connection.prepareGraphQuery(query).evaluate());
        }
    }
}
