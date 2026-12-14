package self.research.ontology.owlEditor.service;

import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import self.research.ontology.owlEditor.model.DraftCopyStatus;
import self.research.ontology.owlEditor.model.DraftSession;
import self.research.ontology.owlEditor.repository.DraftSessionRepository;

import java.time.LocalDateTime;
import java.util.concurrent.ConcurrentHashMap;

@Slf4j
@Service
public class DraftCopyService {

    private final SparqlDatasetService datasetService;
    private final DraftSessionRepository sessionRepository;
    private final MainGraphRevisionService revisionService;
    private final ImportQueueManager importQueueManager;
    private final DraftPublishMergeService publishMergeService;
    private final ConcurrentHashMap<String, Object> startLocks = new ConcurrentHashMap<>();

    public DraftCopyService(SparqlDatasetService datasetService,
                            DraftSessionRepository sessionRepository,
                            MainGraphRevisionService revisionService,
                            ImportQueueManager importQueueManager,
                            DraftPublishMergeService publishMergeService) {
        this.datasetService = datasetService;
        this.sessionRepository = sessionRepository;
        this.revisionService = revisionService;
        this.importQueueManager = importQueueManager;
        this.publishMergeService = publishMergeService;
    }

    public record InitiateResult(
            boolean accepted,
            String reason,
            long tripleCount,
            long mainRevisionAtCopy
    ) {}

    public InitiateResult initiateCopy(String projectId, String userId) {
        Object lock = startLocks.computeIfAbsent(projectId + '\u0000' + userId, key -> new Object());
        synchronized (lock) {
            return startCopy(projectId, userId);
        }
    }

    private InitiateResult startCopy(String projectId, String userId) {
        if (isReady(projectId, userId)) {
            long existingRevision = getMainRevisionAtCopy(projectId, userId);
            log.info("[DRAFT-COPY] Resuming existing ready draft session for project {} user {} (baseline revision {}) — not re-copying, would discard pending draft edits",
                    projectId, userId, existingRevision);
            return new InitiateResult(true, "Resumed existing draft session", -1, existingRevision);
        }

        if (getStatus(projectId, userId) == DraftCopyStatus.COPYING) {
            return alreadyStarting(projectId, userId);
        }

        var stats = importQueueManager.getQueueStats();
        if (stats.getActiveProjectIds() != null && stats.getActiveProjectIds().contains(projectId)) {
            return new InitiateResult(false,
                    "An import is in progress for this project. Please wait until it finishes before switching to draft mode.",
                    0, 0);
        }

        long tripleCount = datasetService.countMainGraphTriples(projectId);
        long revision = revisionService.getRevision(projectId);

        DraftSession session = sessionRepository.findByProjectIdAndUserId(projectId, userId)
                .orElseGet(() -> new DraftSession(projectId, userId, revision, tripleCount));
        session.setBaselineMainRevision(revision);
        session.setBaselineMainTripleCount(tripleCount);
        session.setBaselineAt(LocalDateTime.now());
        session.setCopyStatus(DraftCopyStatus.COPYING);
        try {

            session.setBaselineSnapshotPath(publishMergeService.captureBaselineSnapshot(projectId, userId));
        } catch (Exception e) {
            log.warn("[DRAFT-COPY] Could not capture baseline snapshot for project {} user {}: {}",
                    projectId, userId, e.getMessage());
        }
        try {
            sessionRepository.save(session);
        } catch (DuplicateKeyException e) {
            log.info("[DRAFT-COPY] Another request created the draft for project {} user {} first - joining it",
                    projectId, userId);
            return alreadyStarting(projectId, userId);
        }

 try {
            datasetService.clearDraftGraph(projectId, userId);
            if (tripleCount == 0) {
                updateStatus(projectId, userId, DraftCopyStatus.READY);
            } else {
                executeGraphCopyAsync(projectId, userId);
            }
        } catch (RuntimeException e) {
            log.error("[DRAFT-COPY] Failed to initiate copy for project {} user {} — marking session FAILED",
                    projectId, userId, e);
            updateStatus(projectId, userId, DraftCopyStatus.FAILED);
            throw e;
        }

        log.info("[DRAFT-COPY] Initiated copy for project {} user {} — {} triples, revision {}",
                projectId, userId, tripleCount, revision);
        return new InitiateResult(true, null, tripleCount, revision);
    }

    private InitiateResult alreadyStarting(String projectId, String userId) {
        DraftSession existing = sessionRepository.findByProjectIdAndUserId(projectId, userId).orElse(null);
        long triples = existing == null ? 0 : existing.getBaselineMainTripleCount();
        long revision = existing == null ? 0 : existing.getBaselineMainRevision();
        return new InitiateResult(true, "Draft copy already in progress", triples, revision);
    }

    @Async("draftCopyExecutor")
    void executeGraphCopyAsync(String projectId, String userId) {
        try {
            datasetService.copyMainGraphToDraft(projectId, userId);
            updateStatus(projectId, userId, DraftCopyStatus.READY);
            log.info("[DRAFT-COPY] Copy complete for project {} user {}", projectId, userId);
        } catch (Exception e) {
            log.error("[DRAFT-COPY] Copy failed for project {} user {}", projectId, userId, e);
            updateStatus(projectId, userId, DraftCopyStatus.FAILED);
        }
    }

    public DraftCopyStatus getStatus(String projectId, String userId) {
        return sessionRepository.findByProjectIdAndUserId(projectId, userId)
                .map(s -> s.getCopyStatus() != null ? s.getCopyStatus() : DraftCopyStatus.NOT_FOUND)
                .orElse(DraftCopyStatus.NOT_FOUND);
    }

    public boolean isReady(String projectId, String userId) {
        return sessionRepository.findByProjectIdAndUserId(projectId, userId)
                .map(s -> s.getCopyStatus() == DraftCopyStatus.READY)
                .orElse(false);
    }

    public long getMainRevisionAtCopy(String projectId, String userId) {
        return sessionRepository.findByProjectIdAndUserId(projectId, userId)
                .map(DraftSession::getBaselineMainRevision)
                .orElse(-1L);
    }

    private void updateStatus(String projectId, String userId, DraftCopyStatus status) {
        sessionRepository.findByProjectIdAndUserId(projectId, userId).ifPresent(s -> {
            s.setCopyStatus(status);
            sessionRepository.save(s);
        });

        datasetService.evictDraftReadyCache(projectId, userId);
    }
}
