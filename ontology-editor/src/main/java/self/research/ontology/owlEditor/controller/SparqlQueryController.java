package self.research.ontology.owlEditor.controller;

import org.springframework.beans.factory.annotation.Autowired;
import self.research.ontology.owlEditor.service.PublicEditGate;
import org.springframework.http.ResponseEntity;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.web.bind.annotation.*;
import self.research.ontology.owlEditor.model.SparqlQueryEntity;
import self.research.ontology.owlEditor.repository.SparqlQueryRepository;
import org.eclipse.rdf4j.rio.RDFFormat;
import self.research.ontology.owlEditor.service.HeavyWorkAdmission;
import self.research.ontology.owlEditor.service.SparqlDatasetService;
import self.research.ontology.owlEditor.service.SparqlQueryBase;
import self.research.ontology.owlEditor.service.SparqlQueryContext;
import self.research.ontology.owlEditor.service.SparqlRunPager;
import self.research.ontology.owlEditor.service.SparqlRunStore;
import self.research.ontology.owlEditor.service.SparqlGraphSerializer;
import self.research.ontology.owlEditor.service.SparqlUserQueryResult;
import self.research.ontology.owlEditor.service.OntologyMutationService;
import self.research.ontology.owlEditor.util.TripleStoreErrors;

import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/sparql")
@CrossOrigin(exposedHeaders = SparqlQueryController.TRUNCATED_HEADER)
public class SparqlQueryController {

    @Autowired(required = false) private PublicEditGate publicEditGate;

    private final SparqlDatasetService datasetService;
    private final SimpMessagingTemplate messagingTemplate;
    private final SparqlQueryRepository queryRepository;
    private final OntologyMutationService mutationService;

    @Autowired(required = false) private InferredQueryHandler inferredQueryHandler;

    @Autowired(required = false) private SparqlRunStore runStore;

    @Autowired(required = false) private SparqlQueryBase queryBase;

    @org.springframework.beans.factory.annotation.Value("${ontocode.capacity.sparql-run-page-size:100}")
    private int runPageSize = 100;

    @org.springframework.beans.factory.annotation.Value("${ontocode.capacity.sparql-run-max-page-size:1000}")
    private int runMaxPageSize = 1000;

    @org.springframework.beans.factory.annotation.Value("${ontocode.capacity.sparql-run-max-page-bytes:8388608}")
    private long runMaxPageBytes = 8L * 1024 * 1024;

    @org.springframework.beans.factory.annotation.Value("${ontocode.capacity.sparql-run-export-rows:25000}")
    private int runExportRows = 25_000;

    @org.springframework.beans.factory.annotation.Value("${ontocode.capacity.sparql-run-export-bytes:16777216}")
    private long runExportBytes = 16L * 1024 * 1024;

    @org.springframework.beans.factory.annotation.Value("${ontocode.sparql.graph-result-cap:100000}")
    private int graphResultCap = 100000;

    @org.springframework.beans.factory.annotation.Value("${ontocode.desktop.owlapi-first:false}")
    private boolean desktopOwlApiFirst;

    private ResponseEntity<?> sparqlFailure(Exception e) {
        if (desktopOwlApiFirst && TripleStoreErrors.isConnectionRefused(e)) {
            return ResponseEntity.status(503).body(Map.of(
                    "error", TripleStoreErrors.STORE_STARTING_MESSAGE,
                    "retryable", true));
        }
        if (TripleStoreErrors.isQueryTimeout(e)) {
            return ResponseEntity.badRequest().body(Map.of("error", TripleStoreErrors.QUERY_TIMEOUT_MESSAGE));
        }
        String msg = e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName();
        return ResponseEntity.badRequest().body(Map.of("error", msg));
    }

    public SparqlQueryController(SparqlDatasetService datasetService,
                                SimpMessagingTemplate messagingTemplate,
                                SparqlQueryRepository queryRepository,
                                @org.springframework.context.annotation.Lazy OntologyMutationService mutationService) {
        this.datasetService = datasetService;
        this.messagingTemplate = messagingTemplate;
        this.queryRepository = queryRepository;
        this.mutationService = mutationService;
    }

    @GetMapping("/{projectId}/queries")
    public ResponseEntity<List<SparqlQueryEntity>> getSavedQueries(@PathVariable String projectId) {
        return ResponseEntity.ok(queryRepository.findByProjectId(projectId));
    }

    @PostMapping("/{projectId}/queries")
    public ResponseEntity<SparqlQueryEntity> createQuery(
            @PathVariable String projectId,
            @RequestBody SavedQueryRequest request) {
        SparqlQueryEntity entity = new SparqlQueryEntity();
        entity.setProjectId(projectId);
        entity.setName(request.name());
        entity.setQueryText(request.queryText());
        entity.setCreatedAt(new Date());
        entity.setUpdatedAt(new Date());

        return ResponseEntity.ok(queryRepository.save(entity));
    }

    @PutMapping("/{projectId}/queries/{queryId}")
    public ResponseEntity<SparqlQueryEntity> updateQuery(
            @PathVariable String projectId,
            @PathVariable String queryId,
            @RequestBody SavedQueryRequest request) {
        return queryRepository.findById(queryId)
                .filter(entity -> projectId.equals(entity.getProjectId()))
                .map(entity -> {
                    entity.setName(request.name());
                    entity.setQueryText(request.queryText());
                    entity.setUpdatedAt(new Date());
                    return ResponseEntity.ok(queryRepository.save(entity));
                })
                .orElse(ResponseEntity.notFound().build());
    }

    @DeleteMapping("/{projectId}/queries/{queryId}")
    public ResponseEntity<?> deleteQuery(
            @PathVariable String projectId,
            @PathVariable String queryId) {
        if (queryRepository.findById(queryId).filter(entity -> projectId.equals(entity.getProjectId())).isPresent()) {
            queryRepository.deleteById(queryId);
            return ResponseEntity.ok(Map.of("success", true));
        }
        return ResponseEntity.notFound().build();
    }

    static final String EXPIRED_RUN = "This result has expired. Run the query again.";

    public static final String TRUNCATED_HEADER = "X-Ontocode-Truncated";

    @PostMapping("/query/{projectId}")
    public ResponseEntity<?> query(@PathVariable String projectId,
                                   @RequestBody SparqlRequest request,
                                   @org.springframework.web.bind.annotation.RequestHeader(value = "Accept", required = false) String accept) {
        if (request.query() == null || request.query().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Query must not be empty"));
        }
        String query = queryBase == null ? request.query() : queryBase.query(projectId, request.query());
        if (Boolean.TRUE.equals(request.includeInferred()) && inferredQueryHandler != null) {
            return inferredQueryHandler.handle(projectId, query, request.format(),
                    Boolean.TRUE.equals(request.refresh()), accept);
        }
        long startTime = System.currentTimeMillis();
        try {
            RDFFormat format = request.format() != null && !request.format().isBlank()
                    ? SparqlGraphSerializer.formatByName(request.format())
                    : SparqlGraphSerializer.formatByAccept(accept);
            boolean paged = request.pageSize() != null && runStore != null;
            SparqlUserQueryResult result = paged ? datasetService.execUserQuery(projectId, query, graphResultCap, runStore.retention())
                    : datasetService.execUserQuery(projectId, query, graphResultCap);
            if (result instanceof SparqlUserQueryResult.Ask ask) {
                return ResponseEntity.ok(new SparqlResponses.SparqlBooleanResponse("boolean", ask.value(),
                        System.currentTimeMillis() - startTime));
            }
            if (result instanceof SparqlUserQueryResult.Graph graph) {
                return SparqlResponses.graph(graph, format, startTime);
            }
            SparqlUserQueryResult.Select select = (SparqlUserQueryResult.Select) result;
            if (paged) {
                long executionMs = System.currentTimeMillis() - startTime;
                SparqlRunStore.Entry entry = runStore.put(projectId, runOwner(), select.vars(), select.rows(),
                        select.totalRows(), select.truncated(), executionMs);
                int size = clampPageSize(request.pageSize());
                SparqlRunPager.Page page = SparqlRunPager.page(entry, null, null, false, 0, size, runMaxPageBytes);
                return SparqlResponses.page(entry, page, size, executionMs);
            }
            return SparqlResponses.select(select, System.currentTimeMillis() - startTime);
        } catch (self.research.ontology.owlEditor.service.BusyException busy) {
            throw busy;
        } catch (Exception e) {
            return sparqlFailure(e);
        }
    }

    private String runOwner() {
        return HeavyWorkAdmission.ownerKey(SparqlQueryContext.getUserId());
    }

    private int clampPageSize(Integer requested) {
        int max = Math.max(1, runMaxPageSize);
        int size = requested != null && requested > 0 ? requested : runPageSize;
        return Math.min(Math.max(1, size), max);
    }

    @GetMapping("/{projectId}/runs/{runId}/rows")
    public ResponseEntity<?> runRows(@PathVariable String projectId,
                                     @PathVariable String runId,
                                     @RequestParam(defaultValue = "0") int offset,
                                     @RequestParam(required = false) Integer limit,
                                     @RequestParam(required = false) String filter,
                                     @RequestParam(required = false) String sort,
                                     @RequestParam(defaultValue = "asc") String dir,
                                     @RequestParam(defaultValue = "false") boolean export) {
        java.util.Optional<SparqlRunStore.Entry> found = runStore == null
                ? java.util.Optional.empty() : runStore.find(runId, projectId, runOwner());
        if (found.isEmpty()) {
            Map<String, Object> gone = new LinkedHashMap<>();
            gone.put("expired", true);
            gone.put("message", EXPIRED_RUN);
            return ResponseEntity.status(410).body(gone);
        }
        SparqlRunStore.Entry entry = found.get();
        int size = export ? Math.max(1, Math.min(runExportRows, entry.rows().length)) : clampPageSize(limit);
        long bytes = export ? runExportBytes : runMaxPageBytes;
        SparqlRunPager.Page page = SparqlRunPager.page(entry, filter, sort, "desc".equalsIgnoreCase(dir), offset,
                size, bytes);
        return SparqlResponses.page(entry, page, size, null);
    }

    @PostMapping("/update/{projectId}")
    public ResponseEntity<?> update(@PathVariable String projectId,
                                    @RequestBody SparqlRequest request,
                                    @RequestParam(required = false, defaultValue = "anonymous") String userId,
                                    @RequestParam(required = false, defaultValue = "Anonymous") String username,
                                    @RequestParam(required = false, defaultValue = "false") boolean draft,
                                    jakarta.servlet.http.HttpServletRequest httpRequest) {
        ResponseEntity<Map<String, Object>> publicEditOff = PublicEditGate.refuse(publicEditGate, projectId, draft);
        if (publicEditOff != null) {
            return publicEditOff;
        }
        if (request.query() == null || request.query().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Query must not be empty"));
        }
        final String actorId = self.research.ontology.owlEditor.service.RequestActor.forScope(httpRequest, userId, draft);
        final String update = queryBase == null ? request.query() : queryBase.update(projectId, request.query(), draft, actorId);
        var updateVerdict = self.research.ontology.owlEditor.service.UserSparqlUpdateGuard.check(update);
        if (!updateVerdict.allowed()) {
            return ResponseEntity.badRequest().body(Map.of("error", updateVerdict.message()));
        }
        try {
        final String actorName = "Anonymous".equals(username) ? actorId : username;

        mutationService.applyRawUpdateWithHistory(projectId, update, draft, actorId, actorName);

        if (draft) {
            return ResponseEntity.ok(Map.of("success", true, "draft", true));
        }

        Map<String, Object> sparqlUpdateNotification = Map.of(
            "type", "SPARQL_UPDATE",
            "projectId", projectId,
            "userId", actorId,
            "username", actorName,
            "timestamp", System.currentTimeMillis(),
            "message", "SPARQL update executed - please refresh"
        );
        messagingTemplate.convertAndSend("/topic/ontology/" + projectId, (Object) sparqlUpdateNotification);
        return ResponseEntity.ok(Map.of("success", true));
        } catch (self.research.ontology.owlEditor.service.BusyException busy) {
            throw busy;
        } catch (self.research.ontology.owlEditor.service.SparqlUpdateTooLargeException large) {
            return ResponseEntity.status(413).body(Map.of("error", large.getMessage()));
        } catch (Exception e) {
            return sparqlFailure(e);
        }
    }

    public record SparqlRequest(String query, String format, Boolean includeInferred, Boolean refresh,
                                Integer pageSize) {
        @com.fasterxml.jackson.annotation.JsonCreator
        public SparqlRequest {
        }

        public SparqlRequest(String query, String format, Boolean includeInferred, Boolean refresh) {
            this(query, format, includeInferred, refresh, null);
        }

        public SparqlRequest(String query, String format) {
            this(query, format, null, null);
        }

        public SparqlRequest(String query) {
            this(query, null);
        }
    }

    public record SavedQueryRequest(String name, String queryText) {}
}
