package self.research.ontology.owlEditor.service;

import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;

@Slf4j
@Component
public class RawUpdateReconciler {

    private final RawUpdateIntentStore intents;
    private final BoundedUpdateHistory history;
    private final ProjectWriteLockRegistry locks;

    public RawUpdateReconciler(RawUpdateIntentStore intents, BoundedUpdateHistory history, ProjectWriteLockRegistry locks) {
        this.intents = intents;
        this.history = history;
        this.locks = locks;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void reconcileOnStartup() {
        reconcile(Instant.now());
    }

    @Scheduled(fixedDelay = 300_000L, initialDelay = 300_000L)
    public void reconcileStale() {
        reconcile(Instant.now().minus(Duration.ofMinutes(Limit.INTENT_STALE_MINUTES.value())));
    }

    public int reconcile(Instant cutoff) {
        int repaired = 0;
        try {
            for (RawUpdateIntentStore.Intent intent : intents.pendingOlderThan(cutoff)) {
                try {
                    locks.runExclusive(intent.projectId(), () -> {
                        history.repair(intent);
                        return null;
                    });
                    repaired++;
                } catch (Exception e) {
                    log.error("[UNDO] Could not repair the history of an edit to project {}: {}", intent.projectId(),
                            e.getMessage(), e);
                }
            }
        } catch (RuntimeException e) {
            log.error("[UNDO] Could not look for edits waiting for their history: {}", e.getMessage(), e);
        }
        return repaired;
    }
}
