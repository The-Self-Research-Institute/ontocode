package self.research.ontology.plugins.controller;

import org.semanticweb.owlapi.model.OWLOntology;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import self.research.ontology.common.profile.OwlLoadGaps;
import self.research.ontology.common.profile.OwlProfileChecker;
import self.research.ontology.common.profile.OwlProfileLimits;
import self.research.ontology.plugins.config.RequestUserIds;
import self.research.ontology.common.profile.TripleBudgetInputStream;
import self.research.ontology.plugins.service.EditorSizeProbe;
import self.research.ontology.plugins.service.LocalProfileLoader;
import self.research.ontology.plugins.service.ReasonerWorkerClient;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

@RestController
@RequestMapping("/api/reasoner")
public class OwlProfileController {

    private static final Logger log = LoggerFactory.getLogger(OwlProfileController.class);
    private static final int MAX_PROFILE_ENTRIES = 16;

    private final LocalProfileLoader loader;
    private final EditorSizeProbe sizeProbe;
    private final long maxTriples;
    private final ReasonerWorkerClient worker;
    private final boolean workerEnabled;
    private final OwlProfileLimits localLimits;
    private final Set<String> running = ConcurrentHashMap.newKeySet();

    public OwlProfileController(LocalProfileLoader loader,
                                ObjectProvider<ReasonerWorkerClient> worker,
                                @Value("${ontocode.reasoner-worker.enabled:false}") boolean workerEnabled,
                                @Value("${ontocode.profile.local-max-axioms:500000}") long localMaxAxioms,
                                @Value("${ontocode.profile.max-violations:200}") int maxViolations,
                                @Value("${ontocode.profile.min-free-heap-ratio:0.15}") double minFreeHeapRatio,
                                EditorSizeProbe sizeProbe,
                                @Value("${ontocode.profile.max-triples:5000000}") long maxTriples) {
        this.sizeProbe = sizeProbe;
        this.maxTriples = maxTriples;
        this.loader = loader;
        this.worker = worker.getIfAvailable();
        this.workerEnabled = workerEnabled;
        this.localLimits = new OwlProfileLimits(maxViolations, localMaxAxioms, minFreeHeapRatio);
    }

    @PostMapping("/{projectId}/owl-profile")
    public ResponseEntity<Map<String, Object>> check(@PathVariable String projectId,
                                                     @RequestBody(required = false) Map<String, Object> body) {
        List<String> profiles;
        try {
            profiles = requested(body);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "error", e.getMessage()));
        }
        String userId = RequestUserIds.resolve(body == null || body.get("userId") == null ? null : String.valueOf(body.get("userId")));
        if (userId != null && userId.isBlank()) {
            userId = null;
        }
        if (workerEnabled && worker != null) {
            return viaWorker(projectId, userId, profiles);
        }
        return locally(projectId, userId, profiles);
    }

    private static List<String> requested(Map<String, Object> body) {
        if (body == null || !body.containsKey("profiles") || body.get("profiles") == null) {
            return OwlProfileChecker.knownProfiles();
        }
        if (!(body.get("profiles") instanceof List<?> list) || list.isEmpty()) {
            throw new IllegalArgumentException("The profiles to check must be a non-empty list of DL, EL, QL or RL");
        }
        if (list.size() > MAX_PROFILE_ENTRIES) {
            throw new IllegalArgumentException("Too many profiles requested");
        }
        return OwlProfileChecker.normalise(list.stream().map(String::valueOf).toList());
    }

    private ResponseEntity<Map<String, Object>> viaWorker(String projectId, String userId, List<String> profiles) {
        Map<String, Object> submitted = worker.submitProfileCheck(projectId, userId, profiles);
        if (Boolean.FALSE.equals(submitted.get("success"))) {
            boolean busy = Boolean.TRUE.equals(submitted.get("rateLimited"));
            return ResponseEntity.status(busy ? HttpStatus.TOO_MANY_REQUESTS : HttpStatus.BAD_GATEWAY)
                    .body(Map.of("success", false, "error", String.valueOf(submitted.get("error"))));
        }
        String jobId = String.valueOf(submitted.get("jobId"));
        return ResponseEntity.accepted().body(Map.of(
                "async", true,
                "taskId", jobId,
                "jobId", jobId,
                "status", submitted.getOrDefault("status", "QUEUED"),
                "pollUrl", "/api/dl-query/jobs/" + jobId));
    }

    private static ResponseEntity<Map<String, Object>> refusedLocally(String projectId, String userId, List<String> profiles, String reason) {
        Map<String, Object> refused = new LinkedHashMap<>(OwlProfileChecker.refused(profiles, reason));
        refused.put("projectId", projectId);
        refused.put("scope", userId == null ? "saved" : "draft");
        return ResponseEntity.ok(Map.of("async", false, "success", true, "result", refused));
    }

    private ResponseEntity<Map<String, Object>> locally(String projectId, String userId, List<String> profiles) {
        String key = projectId + "|" + (userId == null ? "" : userId);
        if (!running.add(key)) {
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS).body(Map.of(
                    "success", false, "error", "A profile check for this project is already running. Please wait for it to finish."));
        }
        OWLOntology ontology = null;
        try {
            String shortfall = OwlProfileChecker.memoryShortfall(localLimits);
            if (shortfall == null && userId == null) {
                shortfall = OwlProfileChecker.sizeShortfall(sizeProbe.tripleCount(projectId), maxTriples);
            }
            if (shortfall != null) {
                return refusedLocally(projectId, userId, profiles, shortfall);
            }
            long started = System.currentTimeMillis();
            try {
                ontology = loader.load(projectId, userId);
            } catch (TripleBudgetInputStream.Exceeded e) {
                return refusedLocally(projectId, userId, profiles, OwlProfileChecker.sizeShortfall(e.limit() + 1, maxTriples));
            }
            long loadMs = System.currentTimeMillis() - started;
            Map<String, Object> report = new LinkedHashMap<>(OwlProfileChecker.check(
                    ontology, profiles, localLimits, OwlLoadGaps.of(ontology), () -> Thread.currentThread().isInterrupted()));
            report.put("projectId", projectId);
            report.put("scope", userId == null ? "saved" : "draft");
            report.put("loadMs", loadMs);
            return ResponseEntity.ok(Map.of("async", false, "success", true, "result", report));
        } catch (LocalProfileLoader.NotFound e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("success", false, "error", e.getMessage()));
        } catch (Exception e) {
            log.error("Profile check failed for project {}", projectId, e);
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Map.of(
                    "success", false, "error", "The profile check could not be completed."));
        } finally {
            loader.release(ontology);
            running.remove(key);
        }
    }
}
