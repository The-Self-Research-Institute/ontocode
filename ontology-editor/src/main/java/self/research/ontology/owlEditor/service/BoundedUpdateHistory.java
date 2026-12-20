package self.research.ontology.owlEditor.service;

import lombok.extern.slf4j.Slf4j;
import org.eclipse.rdf4j.model.Model;
import org.eclipse.rdf4j.rio.RDFFormat;
import org.eclipse.rdf4j.rio.Rio;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Component;
import self.research.ontology.owlEditor.service.delta.DeltaCapture;

import java.io.IOException;
import java.io.StringReader;
import java.io.StringWriter;
import java.util.List;
import java.util.Optional;

@Slf4j
@Component
public class BoundedUpdateHistory {

    public record Plan(String intentId, String projectId, boolean draft, DeltaCapture capture) {}

    private final SparqlDatasetService datasetService;

    @Autowired(required = false) @Nullable
    private OntologyHistoryService historyService;

    @Autowired(required = false) @Lazy @Nullable
    private DraftTrackingService draftTrackingService;

    @Autowired(required = false) @Nullable
    private RawUpdateIntentStore intents;

    @Autowired(required = false) @Lazy @Nullable
    private HistorySyncService historySync;

    public BoundedUpdateHistory(SparqlDatasetService datasetService) {
        this.datasetService = datasetService;
    }

    public Optional<Plan> begin(String projectId, boolean draft, String userId, String username, String sparql) {
        Optional<List<String>> seeds = RawUpdateScope.boundedSubjects(sparql);
        if (seeds.isEmpty()) {
            return Optional.empty();
        }
        SparqlDatasetService.ProjectGraphTarget target = datasetService.graphTarget(projectId);
        String graph = draft ? datasetService.getDraftGraphUri(projectId, userId) : target.graphUri();
        refuseIfTooWide(target.repository(), sparql);
        Optional<DeltaCapture> capture = DeltaCapture.begin(target.repository(), graph, seeds.get());
        if (capture.isEmpty()) {
            return Optional.empty();
        }
        String intentId = intents == null ? null : intents.begin(projectId, userId, username, draft, graph, seeds.get(),
                write(capture.get().beforeModel()));
        return Optional.of(new Plan(intentId, projectId, draft, capture.get()));
    }

    private static void refuseIfTooWide(org.eclipse.rdf4j.repository.Repository repository, String sparql) {
        int budget = (int) Limit.MAX_DELTA_TRIPLES.value();
        long changes = RawUpdateScope.dataQuads(sparql);
        try (org.eclipse.rdf4j.repository.RepositoryConnection conn = repository.getConnection()) {
            for (RawUpdateScope.Probe probe : RawUpdateScope.matchProbes(sparql, budget)) {
                long rows = 0;
                try (org.eclipse.rdf4j.query.TupleQueryResult result = conn.prepareTupleQuery(probe.query()).evaluate()) {
                    while (result.hasNext() && rows <= budget) {
                        result.next();
                        rows++;
                    }
                }
                changes += rows * probe.templateTriples();
            }
        }
        if (changes > budget) {
            throw new SparqlUpdateTooLargeException("This update would change too many items to record for Undo on a project this large. Change fewer items at a time.");
        }
    }

    public void finish(Plan plan, String actor, String username, ChangeOrigin origin) {
        try {
            if (intents != null && plan.intentId() != null) {
                intents.graphApplied(plan.intentId());
            }
            if (settle(plan, actor, username, origin) && intents != null && plan.intentId() != null) {
                intents.resolve(plan.intentId());
            }
        } catch (RuntimeException e) {
            log.error("[UNDO] The edit to project {} was saved but its history is not written yet; it will be repaired: {}",
                    plan.projectId(), e.getMessage());
        }
    }

    public void repair(RawUpdateIntentStore.Intent intent) {
        SparqlDatasetService.ProjectGraphTarget target = datasetService.graphTarget(intent.projectId());
        Model before = read(intent.beforeNt());
        Optional<DeltaCapture> capture = DeltaCapture.resume(target.repository(), intent.graphUri(), intent.seeds(), before);
        if (capture.isEmpty()) {
            log.error("[UNDO] Gap: the history of an edit to project {} could not be rebuilt", intent.projectId());
            intents.resolve(intent.id());
            return;
        }
        Plan plan = new Plan(intent.id(), intent.projectId(), intent.draft(), capture.get());
        if (settle(plan, intent.actor(), intent.username(), null)) {
            intents.resolve(intent.id());
        }
    }

    private boolean settle(Plan plan, String actor, String username, ChangeOrigin origin) {
        Optional<Model> after = plan.capture().readAfter();
        if (after.isEmpty()) {
            log.error("[UNDO] Gap: the change to project {} is too large to record exactly", plan.projectId());
            return true;
        }
        Model before = plan.capture().beforeModel();
        if (historyService == null || ExactOrigins.isUnchanged(before, after.get())) {
            return true;
        }
        ChangeOrigin base = origin == null ? ChangeOrigin.manual() : origin;
        if (plan.intentId() != null) {
            String changeSetId = "raw-" + plan.intentId();
            if (historySync != null && !historySync.getChangeSet(plan.projectId(), changeSetId).isEmpty()) {
                return true;
            }
            base = base.withChangeSetId(changeSetId);
        }
        ChangeOrigin withExact = ExactOrigins.withDelta(base, before, after.get());
        boolean changed = new CodeViewHistoryRecorder(historyService,
                plan.draft() && !DraftRecordScope.active() ? draftTrackingService : null)
                .record(plan.projectId(), actor, username == null || username.isBlank() ? actor : username, before,
                        after.get(), plan.draft(), withExact, false);
        DraftRecordScope.observed(withExact.changeSetId(), changed);
        return true;
    }

    private static String write(Model model) {
        StringWriter out = new StringWriter();
        Rio.write(model, out, RDFFormat.NTRIPLES);
        return out.toString();
    }

    private static Model read(String ntriples) {
        try {
            return Rio.parse(new StringReader(ntriples), "", RDFFormat.NTRIPLES);
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }
}
