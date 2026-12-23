package self.research.ontology.common;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public final class ReasoningProgress {

    private static final Logger log = LoggerFactory.getLogger(ReasoningProgress.class);

    public enum Phase {
        QUEUED, LOADING, PREPARING_RULES, CLASS_HIERARCHY, CONSISTENCY,
        PROPERTY_HIERARCHY, INDIVIDUALS, PROPERTY_FACTS, SAVING
    }

    public static final ReasoningProgress NONE = new ReasoningProgress("", false);

    private final String label;
    private final boolean active;
    private final long startedAt = System.currentTimeMillis();
    private final List<Map<String, Object>> completed = new ArrayList<>();
    private Phase phase;
    private long phaseStartedAt;

    public ReasoningProgress(String label) {
        this(label, true);
    }

    private ReasoningProgress(String label, boolean active) {
        this.label = label;
        this.active = active;
    }

    public synchronized void enter(Phase next) {
        if (!active || next == phase || isCompleted(next)) {
            return;
        }
        long now = System.currentTimeMillis();
        finishCurrent(now);
        phase = next;
        phaseStartedAt = now;
    }

    private boolean isCompleted(Phase candidate) {
        for (Map<String, Object> done : completed) {
            if (candidate.name().equals(done.get("phase"))) {
                return true;
            }
        }
        return false;
    }

    public synchronized void finish() {
        if (!active) {
            return;
        }
        finishCurrent(System.currentTimeMillis());
        phase = null;
        log.info("[Reasoning] {} finished in {} ms", label, System.currentTimeMillis() - startedAt);
    }

    public synchronized Map<String, Object> toMap() {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("phase", phase != null ? phase.name() : null);
        map.put("phaseStartedAt", phase != null ? phaseStartedAt : null);
        map.put("startedAt", startedAt);
        map.put("completedPhases", new ArrayList<>(completed));
        return map;
    }

    private void finishCurrent(long now) {
        if (phase == null) {
            return;
        }
        long ms = now - phaseStartedAt;
        Map<String, Object> done = new LinkedHashMap<>();
        done.put("phase", phase.name());
        done.put("ms", ms);
        completed.add(done);
        log.info("[Reasoning] {} {} took {} ms", label, phase.name(), ms);
    }
}
