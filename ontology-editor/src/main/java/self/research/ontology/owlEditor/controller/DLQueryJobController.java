package self.research.ontology.owlEditor.controller;

import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import self.research.ontology.owlEditor.model.DLQueryJob;
import self.research.ontology.owlEditor.model.collaboration.DLQueryJobMessage;
import self.research.ontology.owlEditor.service.DLQueryQueueManager;
import self.research.ontology.owlEditor.service.JobAccess;
import self.research.ontology.owlEditor.service.PrivateJobOwner;
import self.research.ontology.owlEditor.service.ProfileFreshness;
import self.research.ontology.owlEditor.service.ReasonerWorkerClient;
import self.research.ontology.owlEditor.service.ReasoningJobRelayService;

import java.util.HashMap;
import java.util.Map;
import java.util.Optional;

@Slf4j
@RestController
@RequestMapping("/api/dl-query")
@CrossOrigin(originPatterns = "*")
@RequiredArgsConstructor
public class DLQueryJobController {

    static final String WORKER_LOST_JOB_MESSAGE =
            "Reasoning worker no longer has this job (it may have restarted). Please run it again.";

    public static final String STOPPED_MESSAGE = "Stopped. This reasoning run was cancelled.";

    private final DLQueryQueueManager queueManager;

    @Autowired
    private JobAccess jobAccess;

    @Autowired(required = false)
    private ReasonerWorkerClient reasonerWorkerClient;

    @Autowired(required = false)
    private ProfileFreshness profileFreshness;

    @Autowired(required = false)
    private ReasoningJobRelayService reasoningJobRelayService;

    @Value("${ontocode.reasoner-worker.enabled:false}")
    private boolean reasonerWorkerEnabled;

    @GetMapping("/jobs/{jobId}")
    public ResponseEntity<Map<String, Object>> getJob(@PathVariable String jobId, HttpServletRequest request) {
        Optional<JobAccess.Caller> caller = jobAccess.caller(request);
        if (caller.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "error", "Authentication required"));
        }
        if (jobAccess.isRegistered(jobId) && !jobAccess.check(caller.get(), null, jobId, null).allowed()) {
            return ResponseEntity.notFound().build();
        }
        ResponseEntity<Map<String, Object>> loaded = loadJob(jobId);
        if (loaded.getStatusCode().is2xxSuccessful()) {
            Object project = loaded.getBody() != null ? loaded.getBody().get("projectId") : null;
            if (project == null && reasoningJobRelayService != null) {
                DLQueryJob relayed = reasoningJobRelayService.getJob(jobId);
                project = relayed != null ? relayed.getProjectId() : null;
            }
            if (!jobAccess.check(caller.get(), null, jobId, project != null ? project.toString() : null).allowed()) {
                return ResponseEntity.notFound().build();
            }
            if (!PrivateJobOwner.mayRead(caller.get(), loaded.getBody())) {
                return ResponseEntity.notFound().build();
            }
            return ResponseEntity.ok(PrivateJobOwner.withoutOwner(
                    profileFreshness == null ? loaded.getBody() : profileFreshness.refresh(loaded.getBody())));
        }
        return loaded;
    }

    private ResponseEntity<Map<String, Object>> loadJob(String jobId) {
        if (reasonerWorkerEnabled && reasoningJobRelayService != null) {
            DLQueryJob relayed = reasoningJobRelayService.getJob(jobId);
            boolean relayedIsTerminal = relayed != null
                    && (relayed.getStatus() == DLQueryJob.Status.COMPLETED || relayed.getStatus() == DLQueryJob.Status.FAILED);
            if (relayedIsTerminal) {
                return ResponseEntity.ok(toResponse(relayed));
            }
            if (reasonerWorkerClient != null) {
                Map<String, Object> remote = reasonerWorkerClient.getJob(jobId);
                if (remote != null && remote.get("jobId") != null) {
                    return ResponseEntity.ok(remote);
                }
                if (relayed != null && workerSaysNotFound(remote)) {
                    DLQueryJob lost = reasoningJobRelayService.markLost(jobId, WORKER_LOST_JOB_MESSAGE);
                    return ResponseEntity.ok(toResponse(lost != null ? lost : relayed));
                }
            }
            if (relayed != null) {
                return ResponseEntity.ok(toResponse(relayed));
            }
            return ResponseEntity.notFound().build();
        }

        DLQueryJob job = queueManager.getJob(jobId);
        if (job == null) {
            return ResponseEntity.notFound().build();
        }
        return ResponseEntity.ok(toResponse(job));
    }

    @DeleteMapping("/jobs/{jobId}")
    public ResponseEntity<Map<String, Object>> cancelJob(@PathVariable String jobId, HttpServletRequest request) {
        Optional<JobAccess.Caller> caller = jobAccess.caller(request);
        if (caller.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("success", false, "error", "Authentication required"));
        }
        if (!reasonerWorkerEnabled || reasonerWorkerClient == null) {
            return ResponseEntity.ok(Map.of("success", true, "cancelled", false));
        }
        DLQueryJob known = reasoningJobRelayService != null ? reasoningJobRelayService.getJob(jobId) : null;
        Map<String, Object> remote = reasonerWorkerClient.getJob(jobId);
        Object remoteProject = remote != null ? remote.get("projectId") : null;
        String recordProject = known != null ? known.getProjectId() : remoteProject != null ? remoteProject.toString() : null;
        boolean workerKnowsJob = remote != null && remote.get("jobId") != null;
        if (!workerKnowsJob && !caller.get().localDesktop()) {
            return ResponseEntity.notFound().build();
        }
        if (!jobAccess.check(caller.get(), null, jobId, recordProject).allowed()
                || (workerKnowsJob && !PrivateJobOwner.mayCancel(caller.get(), remote))) {
            return ResponseEntity.notFound().build();
        }
        Map<String, Object> result = new java.util.HashMap<>(reasonerWorkerClient.cancelJob(jobId));
        boolean cancelled = Boolean.TRUE.equals(result.get("cancelled"));
        if (cancelled && reasoningJobRelayService != null) {
            reasoningJobRelayService.markStopped(jobId, STOPPED_MESSAGE);
        }
        if (workerKnowsJob && PrivateJobOwner.isProfileJob(remote)) {
            result.put("success", cancelled);
        }
        return ResponseEntity.ok(result);
    }

    private static boolean workerSaysNotFound(Map<String, Object> remote) {
        if (remote == null || !Boolean.FALSE.equals(remote.get("success"))) {
            return false;
        }
        Object error = remote.get("error");
        return error != null && error.toString().contains("404");
    }

    @GetMapping("/stats")
    public ResponseEntity<DLQueryJobMessage.DLQueryQueueStats> getStats() {
        return ResponseEntity.ok(queueManager.getQueueStats());
    }

    private Map<String, Object> toResponse(DLQueryJob job) {
        Map<String, Object> response = new HashMap<>();
        response.put("async", true);
        response.put("jobId", job.getJobId());
        response.put("projectId", job.getProjectId());
        response.put("status", job.getStatus().name());
        response.put("queuePosition", job.getQueuePosition());
        response.put("estimatedWaitTimeMs",
                reasonerWorkerEnabled ? job.getEstimatedWaitTimeMs() : queueManager.getEstimatedWaitTimeMs(job.getJobId()));
        response.put("executionTimeMs", job.getExecutionTimeMs());
        if (job.getResult() != null) {
            response.putAll(job.getResult());
        }
        if (job.getError() != null) {
            response.put("success", false);
            response.put("error", DLQueryQueueManager.userFriendlyError(job.getError()));
        }
        return response;
    }
}
