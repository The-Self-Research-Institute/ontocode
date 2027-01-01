package self.research.ontology.owlEditor.service;

import lombok.extern.slf4j.Slf4j;
import org.eclipse.rdf4j.model.Model;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Service;
import self.research.ontology.owlEditor.cache.ProjectOntologyCache;
import self.research.ontology.owlEditor.model.HistoryChange;
import self.research.ontology.owlEditor.repository.HistoryChangeRepository;
import self.research.ontology.owlEditor.service.OntologyMutationService.MutationOp;
import self.research.ontology.owlEditor.service.delta.DeletionCapture;
import self.research.ontology.owlEditor.service.delta.DeltaCapture;
import self.research.ontology.owlEditor.service.delta.ExactDelta;
import self.research.ontology.owlEditor.service.delta.ExactSeeds;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.function.Supplier;

@Slf4j
@Service
public class ExactChangeRecorder {

    private final SparqlDatasetService datasetService;
    private final HistoryChangeRepository history;
    private final OntologyHistoryService historyService;

    @Autowired(required = false) @Nullable
    private DesktopOwlApiMutationService desktopOwlApi;

    @Autowired(required = false) @Nullable
    private ProjectOntologyCache ontologyCache;

    public ExactChangeRecorder(SparqlDatasetService datasetService, HistoryChangeRepository history,
                               OntologyHistoryService historyService) {
        this.datasetService = datasetService;
        this.history = history;
        this.historyService = historyService;
    }

    public String recordGrouped(String projectId, boolean draft, String userId, String username, List<MutationOp> ops,
                                Runnable apply) {
        return recordAround(projectId, draft, userId, ops, apply, () -> {
            try {
                return historyService.recordGroupedMutations(projectId, userId, username, ops, draft);
            } catch (RuntimeException e) {
                log.warn("[MUTATION] Failed to record mutation history for project {}: {}", projectId, e.getMessage());
                return null;
            }
        });
    }

    public String recordGrouped(String projectId, boolean draft, String userId, String username, List<MutationOp> ops,
                                Runnable apply, ChangeOrigin origin) {
        return recordAround(projectId, draft, userId, ops, apply, () -> {
            try {
                return historyService.recordGroupedMutations(projectId, userId, username, ops, draft, origin);
            } catch (RuntimeException e) {
                log.warn("[MUTATION] Failed to record mutation history for project {}: {}", projectId, e.getMessage());
                return null;
            }
        });
    }

    private static final ThreadLocal<Boolean> NOTHING_CHANGED = ThreadLocal.withInitial(() -> false);

    private static final ThreadLocal<String> EXECUTED = new ThreadLocal<>();

    public static void noteExecuted(String update) {
        EXECUTED.set(update);
    }

    public static void noteNothingChanged() {
        NOTHING_CHANGED.set(true);
    }

    public static boolean consumeNothingChanged() {
        boolean nothingChanged = NOTHING_CHANGED.get();
        NOTHING_CHANGED.remove();
        return nothingChanged;
    }

    public static java.util.Map<String, Object> appliedBody(boolean draft, String message, String changeSetId) {
        return appliedBody(draft, message, changeSetId, true);
    }

    public static java.util.Map<String, Object> appliedBody(boolean draft, String message, String changeSetId,
                                                            boolean changed) {
        java.util.Map<String, Object> body = new java.util.LinkedHashMap<>();
        body.put("success", true);
        body.put("draft", draft);
        body.put("message", changed ? message : "Nothing was changed");
        body.put("changed", changed);
        body.put("undoable", changeSetId != null);
        if (changeSetId != null) {
            body.put("changeSetId", changeSetId);
        }
        return body;
    }

    public String recordAround(String projectId, boolean draft, String userId, List<MutationOp> ops, Runnable apply,
                               Supplier<String> record) {
        NOTHING_CHANGED.remove();
        EXECUTED.remove();
        List<MutationOp> eligible = ExactSeeds.eligible(ops);
        boolean inMemory = !draft && !eligible.isEmpty() && inMemoryIsAuthoritative(projectId);
        if (inMemory && EnactedChanges.tooLargeToCompare(ontologyCache, projectId)) {
            return recordWithoutCopies(projectId, apply, record);
        }
        Optional<Model> memoryBefore = inMemory ? OwlApiModelSnapshot.of(ontologyCache, projectId) : Optional.empty();
        Optional<Function<String, DeltaCapture.Finish>> capture =
                inMemory ? Optional.empty() : begin(projectId, draft, userId, eligible);
        apply.run();
        String executed = EXECUTED.get();
        EXECUTED.remove();
        DeltaCapture.Finish finished = inMemory ? memoryFinish(projectId, memoryBefore)
                : capture.map(after -> finish(after, executed)).orElse(new DeltaCapture.Finish(Optional.empty(), false));
        Optional<ExactDelta> delta = finished.delta();
        if (finished.unchanged()) {
            noteNothingChanged();
            return null;
        }
        String changeSetId = record.get();
        if (changeSetId != null && delta.isPresent()) {
            attach(projectId, changeSetId, ExactSeeds.groupIris(eligible), delta.get());
        }
        return changeSetId;
    }

    private String recordWithoutCopies(String projectId, Runnable apply, Supplier<String> record) {
        Optional<EnactedChanges> watched = EnactedChanges.watch(ontologyCache, projectId);
        try {
            apply.run();
        } finally {
            watched.ifPresent(EnactedChanges::close);
        }
        if (watched.map(EnactedChanges::nothingChanged).orElse(false)) {
            noteNothingChanged();
            return null;
        }
        return record.get();
    }

    private boolean inMemoryIsAuthoritative(String projectId) {
        return desktopOwlApi != null && ontologyCache != null && desktopOwlApi.isAuthoritative(projectId);
    }

    private DeltaCapture.Finish memoryFinish(String projectId, Optional<Model> before) {
        DeltaCapture.Finish unknown = new DeltaCapture.Finish(Optional.empty(), false);
        if (before.isEmpty() || !inMemoryIsAuthoritative(projectId)) {
            return unknown;
        }
        try {
            Optional<Model> after = OwlApiModelSnapshot.of(ontologyCache, projectId);
            if (after.isEmpty()) {
                return unknown;
            }
            if (ExactOrigins.isUnchanged(before.get(), after.get())) {
                return new DeltaCapture.Finish(Optional.empty(), true);
            }
            return new DeltaCapture.Finish(ExactOrigins.deltaBetween(before.get(), after.get()), false);
        } catch (RuntimeException e) {
            log.warn("[UNDO] Could not work out the exact change of the in-memory ontology: {}", e.getMessage());
            return unknown;
        }
    }

    private Optional<Function<String, DeltaCapture.Finish>> begin(String projectId, boolean draft, String userId,
                                                          List<MutationOp> eligible) {
        if (eligible.isEmpty()) {
            return Optional.empty();
        }
        try {
            SparqlDatasetService.ProjectGraphTarget target = datasetService.graphTarget(projectId);
            String graph = draft ? datasetService.getDraftGraphUri(projectId, userId) : target.graphUri();
            if (!ExactSeeds.needsWholeGraph(eligible)) {
                return DeltaCapture.begin(target.repository(), graph, ExactSeeds.seeds(eligible),
                        ExactSeeds.incomingSeeds(eligible)).map(ExactChangeRecorder::compare);
            }
            Optional<DeltaCapture> whole = DeltaCapture.beginWholeGraph(target.repository(), graph);
            if (whole.isPresent() || !eligible.stream().allMatch(op -> "deleteClass".equals(op.type()))) {
                return whole.map(ExactChangeRecorder::compare);
            }
            return DeletionCapture.begin(target.repository(), graph, ExactSeeds.groupIris(eligible))
                    .map(around -> around::finish);
        } catch (RuntimeException e) {
            log.warn("[UNDO] Could not read the graph before the change for project {}: {}", projectId, e.getMessage());
            return Optional.empty();
        }
    }

    private static Function<String, DeltaCapture.Finish> compare(DeltaCapture capture) {
        return executed -> capture.finishDetailed();
    }

    private DeltaCapture.Finish finish(Function<String, DeltaCapture.Finish> after, String executed) {
        try {
            return after.apply(executed);
        } catch (RuntimeException e) {
            log.warn("[UNDO] Could not read the graph after the change: {}", e.getMessage());
            return new DeltaCapture.Finish(Optional.empty(), false);
        }
    }

    private void attach(String projectId, String changeSetId, Set<String> groupIris, ExactDelta delta) {
        try {
            List<HistoryChange> entries = new ArrayList<>();
            for (HistoryChange entry : history.findByProjectIdAndChangeSetIdOrderByTimestampDesc(projectId, changeSetId)) {
                if (entry.getEntityIRI() != null && groupIris.contains(entry.getEntityIRI())) {
                    entries.add(entry);
                }
            }
            if (entries.isEmpty()) {
                return;
            }
            HistoryChange carrier = entries.get(entries.size() - 1);
            carrier.setExactDeleted(delta.deleted().isEmpty() ? null : ExactDelta.write(delta.deleted()));
            carrier.setExactInserted(delta.inserted().isEmpty() ? null : ExactDelta.write(delta.inserted()));
            carrier.setExactCovers(entries.size() - 1);
            for (HistoryChange entry : entries) {
                if (entry != carrier) {
                    entry.setCoveredBy(carrier.getId());
                }
            }
            history.saveAll(entries);
        } catch (RuntimeException e) {
            log.warn("[UNDO] Could not store the exact change data for {}: {}", changeSetId, e.getMessage());
        }
    }
}
