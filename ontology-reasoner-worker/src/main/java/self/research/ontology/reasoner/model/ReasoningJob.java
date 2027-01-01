package self.research.ontology.reasoner.model;

import lombok.Builder;
import lombok.Data;
import self.research.ontology.common.ReasoningProgress;

import java.time.Instant;
import java.util.List;
import java.util.Map;

@Data
@Builder
public class ReasoningJob {

    public enum JobType {
        DL_QUERY,
        REASONER_CONSISTENCY,
        REASONER_CLASSIFY,
        REASONER_REALIZE,
        REASONER_RUN,
        REASONER_INFERRED_AXIOMS,
        REASONER_HIERARCHY,
        REASONER_OBJ_PROP_HIERARCHY,
        REASONER_DATA_PROP_HIERARCHY,
        REASONER_EXPLAIN_INCONSISTENCY,
        REASONER_EXPLAIN_ENTAILMENT,
        REASONER_SNAPSHOT,
        EXPLAIN_INFERENCE,
        PROFILE_CHECK
    }

    public enum Status {
        QUEUED, PROCESSING, COMPLETED, FAILED
    }

    private String jobId;
    private JobType jobType;
    private String projectId;
    private String expression;
    private List<String> queryTypes;
    private String reasonerType;
    private Integer maxJustifications;
    private String explanationMode;
    private String entailmentType;
    private String subjectIri;
    private String targetIri;
    private String propertyIri;
    private String literalValue;
    private Map<String, Object> params;
    private Status status;
    private int queuePosition;
    private long estimatedWaitTimeMs;
    private Instant queuedAt;
    private Instant startedAt;
    private Instant completedAt;
    private long executionTimeMs;
    private Map<String, Object> result;
    private String error;
    private String ownerEmail;
    private long tripleCount;
    private int slotWeight;
    @Builder.Default
    private int requesterCount = 1;
    private volatile ReasoningProgress progress;

    public long getWaitTimeMs() {
        if (queuedAt == null) {
            return 0;
        }
        Instant end = startedAt != null ? startedAt : Instant.now();
        return Math.max(0, end.toEpochMilli() - queuedAt.toEpochMilli());
    }
}
