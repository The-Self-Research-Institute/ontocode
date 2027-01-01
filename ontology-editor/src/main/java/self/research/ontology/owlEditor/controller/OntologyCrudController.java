package self.research.ontology.owlEditor.controller;

import org.springframework.beans.factory.annotation.Autowired;
import self.research.ontology.owlEditor.service.PublicEditGate;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import self.research.ontology.owlEditor.service.ChangeOrigin;
import self.research.ontology.owlEditor.service.DraftNotReadyException;
import self.research.ontology.owlEditor.service.DraftTrackingService;
import self.research.ontology.owlEditor.service.ExactChangeRecorder;
import self.research.ontology.owlEditor.service.OntologyMutationService;
import self.research.ontology.common.preview.PreviewStamp;
import self.research.ontology.owlEditor.service.LabelRenames;
import self.research.ontology.owlEditor.service.MutationPreconditionGuard;
import self.research.ontology.owlEditor.service.AxiomNotFoundException;
import self.research.ontology.owlEditor.service.StalePreviewException;
import self.research.ontology.owlEditor.service.ProjectWriteLockRegistry;
import self.research.ontology.owlEditor.service.RequestActor;
import self.research.ontology.owlEditor.service.ProjectMetadataService;
import self.research.ontology.owlEditor.service.collaboration.CollaborativeEditService;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@RestController
@RequestMapping("/api/ontology")
@CrossOrigin
public class OntologyCrudController {

    @Autowired(required = false)
    private PublicEditGate publicEditGate;

    private static final Logger log = LoggerFactory.getLogger(OntologyCrudController.class);

    // Dedicated pool for async history recording + collaboration broadcast.
    // Isolated from the ForkJoinPool.commonPool used by SPARQL query parallelism.
    // 4 threads: enough for burst concurrent mutations without unbounded growth.
    private static final ExecutorService historyExecutor = Executors.newFixedThreadPool(4);

    private final OntologyMutationService mutationService;
    private final DraftTrackingService draftTrackingService;
    private final CollaborativeEditService collaborativeEditService;
    private final ProjectMetadataService metadataService;
    private final ProjectWriteLockRegistry lockRegistry;
    private final ExactChangeRecorder exactRecorder;

    @Value("${ontocode.desktop.mode:false}")
    private boolean desktopMode;

    private static final String DESKTOP_USER_ID = "desktop-user-local";

    public OntologyCrudController(OntologyMutationService mutationService,
                                 DraftTrackingService draftTrackingService,
                                 CollaborativeEditService collaborativeEditService,
                                 ProjectMetadataService metadataService,
                                 ProjectWriteLockRegistry lockRegistry,
                                 ExactChangeRecorder exactRecorder) {
        this.mutationService = mutationService;
        this.draftTrackingService = draftTrackingService;
        this.collaborativeEditService = collaborativeEditService;
        this.metadataService = metadataService;
        this.lockRegistry = lockRegistry;
        this.exactRecorder = exactRecorder;
    }

    @PostMapping("/mutations/{projectId}")
    public ResponseEntity<?> mutate(@PathVariable String projectId,
                                    @RequestBody MutationRequest request,
                                    @RequestParam(required = false, defaultValue = "true") boolean draft,
                                    jakarta.servlet.http.HttpServletRequest httpRequest) {

        java.util.Optional<String> badIri = self.research.ontology.owlEditor.service.MutationIriGuard.firstProblem(request.ops());
        if (badIri.isPresent()) {
            return ResponseEntity.badRequest().body(Map.of(
                "success", false,
                "draft", draft,
                "error", "Bad Request",
                "message", badIri.get()
            ));
        }

        if (!draft && !desktopMode) {
            String userId = RequestActor.of(httpRequest, request.userId(), request.username()).userId();
            if (self.research.ontology.owlEditor.service.PublicEditGuard.blocks(metadataService, projectId, userId)) {
                log.info("[MUTATION] public editing is off — rejecting public mutation from user {} on project {}",
                        userId, projectId);
                return self.research.ontology.owlEditor.service.PublicEditGuard.rejection();
            }
        }

        if (draft) {
            log.info("[MUTATION] Applying {} operations to draft graph for project {}",
                request.ops().size(), projectId);

            String userId = RequestActor.forScope(httpRequest, request.userId(), true);
            if (userId == null) {
                userId = "anonymous";
            }
            if (desktopMode) {
                userId = DESKTOP_USER_ID;
            }
            String username = RequestActor.displayName(httpRequest, request.username());
            String sessionId = request.sessionId() != null ? request.sessionId() :
                UUID.randomUUID().toString();

            String draftChangeSetId;
            try {
                final String draftUserId = userId;
                final String draftUsername = username;
                final String draftSessionId = sessionId;
                draftChangeSetId = lockRegistry.runExclusive(projectId, () -> {
                    checkPrecondition(projectId, true, draftUserId, request.precondition());
                    List<OntologyMutationService.MutationOp> ops = withExactRenames(projectId, true, draftUserId, request.ops());
                    Runnable draftApply = () -> {
                        mutationService.applyDraft(projectId, draftUserId, ops);
                        draftTrackingService.recordDrafts(projectId, draftUserId, draftUsername, ops, draftSessionId);
                    };
                    return recordMutation(projectId, true, draftUserId, draftUsername, request, ops, draftApply);
                });
            } catch (StalePreviewException e) {
                return stalePreview(true, e);
            } catch (IllegalArgumentException | DraftNotReadyException e) {
                return ResponseEntity.status(409).body(Map.of(
                    "success", false,
                    "draft", true,
                    "error", e.getMessage(),
                    "draftCopyNotReady", true
                ));
            } catch (Exception e) {
                if (e instanceof AxiomNotFoundException missing) return axiomNotFound(true, missing);
                log.error("[MUTATION] Failed to apply draft mutations for project {}: {}", projectId, e.getMessage(), e);
                return ResponseEntity.status(500).body(Map.of(
                    "success", false,
                    "draft", true,
                    "error", "Internal Server Error",
                    "message", "Failed to apply mutations"
                ));
            }

            return ResponseEntity.ok(ExactChangeRecorder.appliedBody(true, "Changes saved to your private draft", draftChangeSetId, !ExactChangeRecorder.consumeNothingChanged()));
        } else {
            try {
                // Apply directly to GraphDB and record to history
                log.info("[MUTATION] Applying {} operations directly to GraphDB for project {}",
                    request.ops().size(), projectId);

                RequestActor actor = RequestActor.of(httpRequest, request.userId(), request.username());
                String userId = actor.userId();
                if (desktopMode) {
                    userId = DESKTOP_USER_ID;
                }
                String username = request.username() != null ? request.username() : actor.username();

                final String finalUserId = userId;
                final String finalUsername = username;
                String changeSetId = lockRegistry.runExclusive(projectId, () -> {
                    checkPrecondition(projectId, false, finalUserId, request.precondition());
                    List<OntologyMutationService.MutationOp> ops = withExactRenames(projectId, false, finalUserId, request.ops());
                    return recordMutation(projectId, false, finalUserId, finalUsername, request, ops,
                        () -> mutationService.apply(projectId, ops));
                });

                CompletableFuture.runAsync(() -> {
                    for (OntologyMutationService.MutationOp op : request.ops()) {
                        try {
                            collaborativeEditService.broadcastMutation(projectId, op, finalUserId, finalUsername);
                        } catch (Exception e) {
                            log.warn("[MUTATION] Async broadcast failed for op {}: {}", op.type(), e.getMessage());
                        }
                    }
                }, historyExecutor);

                return ResponseEntity.ok(ExactChangeRecorder.appliedBody(false, "Changes applied directly", changeSetId, !ExactChangeRecorder.consumeNothingChanged()));
            } catch (StalePreviewException e) {
                return stalePreview(false, e);
            } catch (IllegalArgumentException e) {
                log.warn("[MUTATION] Rejected mutation request for project {}: {}", projectId, e.getMessage());
                return ResponseEntity.badRequest().body(Map.of(
                    "success", false,
                    "draft", false,
                    "error", "Bad Request",
                    "message", e.getMessage()
                ));
            } catch (Exception e) {
                if (e instanceof AxiomNotFoundException missing) return axiomNotFound(false, missing);
                log.error("[MUTATION] Failed to apply mutations for project {}: {}", projectId, e.getMessage(), e);
                return ResponseEntity.status(500).body(Map.of(
                    "success", false,
                    "draft", false,
                    "error", "Internal Server Error",
                    "message", "Failed to apply mutations"
                ));
            }
        }
    }
    
    private static List<OntologyMutationService.MutationOp> pairwiseDisjointOps(List<String> classIds) {
        List<OntologyMutationService.MutationOp> ops = new java.util.ArrayList<>();
        for (int i = 0; classIds != null && i < classIds.size(); i++) {
            for (int j = i + 1; j < classIds.size(); j++) {
                ops.add(new OntologyMutationService.MutationOp("addDisjointWith", classIds.get(i), null, null, null, null,
                        classIds.get(j), null, null, null, null, null, null, null, null));
            }
        }
        return ops;
    }

    @PostMapping("/make-siblings-disjoint/{projectId}")
    public ResponseEntity<?> makeSiblingsDisjoint(@PathVariable String projectId,
                                                  @RequestBody MakeSiblingsDisjointRequest request,
                                                  @RequestParam(required = false, defaultValue = "anonymous") String userId,
                                                  @RequestParam(required = false, defaultValue = "Anonymous") String username,
                                                  @RequestParam(required = false, defaultValue = "false") boolean draft,
                                                  jakarta.servlet.http.HttpServletRequest httpRequest) {
        ResponseEntity<Map<String, Object>> publicEditOff = PublicEditGate.refuse(publicEditGate, projectId, draft);
        if (publicEditOff != null) {
            return publicEditOff;
        }
        try {
            final String actorId = RequestActor.forScope(httpRequest, userId, draft);
            final String actorName = "Anonymous".equals(username) ? actorId : username;
            lockRegistry.runExclusive(projectId, () -> exactRecorder.recordGrouped(projectId, draft, actorId, actorName,
                    pairwiseDisjointOps(request.classIds()),
                    () -> mutationService.makeSiblingsDisjoint(projectId, request.classIds(), draft, actorId)));
        } catch (Exception e) {
            log.error("[MUTATION] Failed to make siblings disjoint for project {}: {}", projectId, e.getMessage(), e);
            return ResponseEntity.status(500).body(Map.of("success", false, "message", "Failed to make siblings disjoint"));
        }

        // Draft edits are private — never broadcast them to other collaborators.
        if (draft) {
            return ResponseEntity.ok(Map.of("success", true, "draft", true));
        }

        // Broadcast disjoint axiom changes to collaborators
        for (int i = 0; i < request.classIds().size(); i++) {
            for (int j = i + 1; j < request.classIds().size(); j++) {
                OntologyMutationService.MutationOp disjointOp = new OntologyMutationService.MutationOp(
                    "addDisjointWith",
                    request.classIds().get(i),
                    null,
                    null,
                    null,
                    null,
                    request.classIds().get(j),
                    null,
                    null, // restrictionType
                    null, // cardinality
                    null, // axiomType
                    null, // oldValue
                    null, // language
                    null, // datatype
                    null  // ancestorIri
                );
                String broadcastId = RequestActor.forScope(httpRequest, userId, draft);
                collaborativeEditService.broadcastMutation(projectId, disjointOp, broadcastId, "Anonymous".equals(username) ? broadcastId : username);
            }
        }
        
        return ResponseEntity.ok(Map.of("success", true));
    }

    public record MutationRequest(
        List<OntologyMutationService.MutationOp> ops,
        String userId,
        String username,
        String sessionId,
        PreviewStamp precondition,
        MutationOrigin origin
    ) {
        public MutationRequest(List<OntologyMutationService.MutationOp> ops, String userId, String username, String sessionId) {
            this(ops, userId, username, sessionId, null, null);
        }

        public MutationRequest(List<OntologyMutationService.MutationOp> ops, String userId, String username, String sessionId,
                               PreviewStamp precondition) {
            this(ops, userId, username, sessionId, precondition, null);
        }
    }

    public record MutationOrigin(String source, String label) {
    }

    private String recordMutation(String projectId, boolean draft, String userId, String username,
                                  MutationRequest request, List<OntologyMutationService.MutationOp> ops, Runnable apply) {
        if (request.origin() == null) {
            return exactRecorder.recordGrouped(projectId, draft, userId, username, ops, apply);
        }
        ChangeOrigin origin = ChangeOrigin.fromTool(request.origin().source(), request.origin().label());
        return exactRecorder.recordGrouped(projectId, draft, userId, username, ops, apply, origin);
    }

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private MutationPreconditionGuard preconditionGuard;

    @org.springframework.beans.factory.annotation.Autowired
    private LabelRenames labelRenames;

    private List<OntologyMutationService.MutationOp> withExactRenames(String projectId, boolean draft, String userId, List<OntologyMutationService.MutationOp> ops) {
        return labelRenames == null ? ops : labelRenames.resolve(projectId, draft, userId, ops);
    }

    private void checkPrecondition(String projectId, boolean draft, String userId,
                                   PreviewStamp precondition) {
        if (preconditionGuard != null) {
            preconditionGuard.check(projectId, draft, userId, precondition);
        }
    }

    private static ResponseEntity<?> axiomNotFound(boolean draft, AxiomNotFoundException e) {
        return ResponseEntity.status(409).body(Map.of("success", false, "draft", draft, "error", e.getMessage(), "message", e.getMessage()));
    }

    private static ResponseEntity<?> stalePreview(boolean draft, StalePreviewException e) {
        return ResponseEntity.status(409).body(Map.of(
            "success", false,
            "draft", draft,
            "stale", true,
            "error", e.getMessage(),
            "reasons", e.reasons()
        ));
    }
    
    public record MakeSiblingsDisjointRequest(List<String> classIds) {}
}
