package self.research.ontology.owlEditor.controller;

import self.research.ontology.owlEditor.service.Limit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.lang.Nullable;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import self.research.ontology.owlEditor.service.DesktopHierarchyService;
import self.research.ontology.owlEditor.service.owlapi.OwlApiAnnotationPropertyQueryService;
import self.research.ontology.owlEditor.service.owlapi.OwlApiDatatypeQueryService;
import self.research.ontology.owlEditor.service.owlapi.OwlApiIndividualQueryService;
import self.research.ontology.owlEditor.service.owlapi.OwlApiOntologyContext;
import self.research.ontology.owlEditor.service.owlapi.OwlApiPropertyQueryService;
import self.research.ontology.owlEditor.service.ClassDetailCacheService;
import self.research.ontology.owlEditor.service.EntityUsageIndexService;
import self.research.ontology.owlEditor.service.HierarchyIndexService;
import self.research.ontology.owlEditor.service.OntologyMetadataService;
import self.research.ontology.owlEditor.service.OntologyQueryService;
import self.research.ontology.owlEditor.service.ProjectMetadataService;
import self.research.ontology.owlEditor.service.SparqlQueryContext;
import self.research.ontology.owlEditor.service.search.EntitySearch.EntityType;
import self.research.ontology.owlEditor.service.search.SearchMatcher;
import self.research.ontology.owlEditor.service.search.EntitySearch.SearchRequest;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Supplier;

@RestController
@RequestMapping("/api/ontology")
@CrossOrigin
public class OntologyQueryController {

    private static final Logger log = LoggerFactory.getLogger(OntologyQueryController.class);

    private final OntologyQueryService queryService;
    private final ProjectMetadataService projectMetadataService;
    private final OntologyMetadataService ontologyMetadataService;
    private final HierarchyIndexService hierarchyIndexService;

    // Desktop-only — null in cloud. Injected when ontocode.desktop.mode=true.
    @Autowired(required = false) @Nullable
    private DesktopHierarchyService desktopHierarchyService;

    @Autowired(required = false) @Nullable
    private OwlApiOntologyContext owlApiContext;

    @Autowired(required = false) @Nullable
    private OwlApiPropertyQueryService owlApiPropertyQueryService;

    @Autowired(required = false) @Nullable
    private OwlApiIndividualQueryService owlApiIndividualQueryService;

    @Autowired(required = false) @Nullable
    private OwlApiAnnotationPropertyQueryService owlApiAnnotationPropertyQueryService;

    @Autowired(required = false) @Nullable
    private OwlApiDatatypeQueryService owlApiDatatypeQueryService;

    @Autowired(required = false) @Nullable
    private self.research.ontology.owlEditor.service.owlapi.OwlApiOntologyMetadataQueryService owlApiMetadataQueryService;

    @Autowired(required = false) @Nullable
    private EntityUsageIndexService entityUsageIndexService;

    @Autowired(required = false) @Nullable
    private ClassDetailCacheService classDetailCacheService;

    @Autowired(required = false) @Nullable
    private self.research.ontology.owlEditor.service.DesktopOntologyLoader desktopOntologyLoader;

    @Autowired(required = false) @Nullable
    private self.research.ontology.owlEditor.service.SparqlDatasetService datasetService;

    @Autowired(required = false) @Nullable
    private self.research.ontology.owlEditor.service.search.EntitySearchSparql entitySearchSparql;

    @Autowired(required = false) @Nullable
    private self.research.ontology.owlEditor.service.ProjectImportService projectImportService;

    @Autowired(required = false) @Nullable
    private self.research.ontology.owlEditor.service.ReasonerClassInstanceMerger reasonerClassInstanceMerger;

    @Autowired(required = false) @Nullable
    private self.research.ontology.owlEditor.service.ReasonerIndividualAssertionMerger reasonerIndividualAssertionMerger;

    @Autowired(required = false) @Nullable
    private self.research.ontology.owlEditor.service.FuzzyMembershipQueryService fuzzyMembershipQueryService;

    @Autowired(required = false) @Nullable
    private self.research.ontology.owlEditor.service.ImportedAxiomMarker importedAxiomMarker;

    /** Desktop: OWLAPI is authoritative; Fuseki may not be synced yet. */
    @Value("${ontocode.desktop.owlapi-first:false}")
    private boolean owlApiFirst;

    @Value("${ontocode.desktop.mode:false}")
    private boolean desktopMode;

    public OntologyQueryController(OntologyQueryService queryService,
                                   ProjectMetadataService projectMetadataService,
                                   OntologyMetadataService ontologyMetadataService,
                                   HierarchyIndexService hierarchyIndexService) {
        this.queryService = queryService;
        this.projectMetadataService = projectMetadataService;
        this.ontologyMetadataService = ontologyMetadataService;
        this.hierarchyIndexService = hierarchyIndexService;
    }

    private boolean owlApiReady(String projectId) {
        return owlApiContext != null && owlApiContext.hasOntology(projectId);
    }

    /**
     * Desktop owlapi-first: use in-memory OWLAPI when there is no active per-user draft overlay.
     * On desktop, Fuseki is deferred — always prefer OWLAPI over SPARQL (draft overlay would 503).
     */
    private boolean preferOwlApiPath(String projectId) {
        if (!owlApiFirst) {
            return false;
        }
        String userId = SparqlQueryContext.getUserId();
        boolean hasDraft = userId != null && !userId.isBlank() && datasetService != null
                && datasetService.hasActiveDraftOverlay(projectId, userId);
        if (hasDraft) {
            return false;
        }
        if (desktopMode) {
            // Desktop: OWLAPI is authoritative; Fuseki may not be started yet.
            return owlApiContext != null || desktopOntologyLoader != null;
        }
        return desktopOntologyLoader != null;
    }

    /** Desktop owlapi-first: SPARQL failures become warming/202 instead of 503. */
    private ResponseEntity<?> sparqlListFallback(String projectId, Exception e) {
        if (desktopMode && owlApiFirst) {
            ensureOwlApiWarming(projectId);
            // Fuseki is lazy on desktop — never 503 when OWLAPI-first is active; ask client to retry.
            return owlApiWarmingListResponse();
        }
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                .body(Map.of("success", false, "error", "Query timed out or failed: " + e.getMessage()));
    }

    private void ensureOwlApiWarming(String projectId) {
        if (desktopOntologyLoader != null) {
            desktopOntologyLoader.triggerLazyLoadIfNeeded(projectId);
        }
    }

    private ResponseEntity<?> owlApiWarmingListResponse() {
        Map<String, Object> body = new java.util.LinkedHashMap<>();
        body.put("success", true);
        body.put("warming", true);
        body.put("owlapiReady", false);
        body.put("data", List.of());
        body.put("total", 0);
        body.put("message", "OWLAPI model is loading — retry shortly");
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(body);
    }

    /**
     * Desktop owlapi-first: serve from OWLAPI or return a warming response.
     * Never fall through to Fuseki (deferred on desktop → 503).
     *
     * @return response when owlapi-first applies; empty when caller should use SPARQL
     */
    private Optional<ResponseEntity<?>> owlApiOnlyOrWarming(String projectId, Supplier<ResponseEntity<?>> whenReady) {
        if (!preferOwlApiPath(projectId)) {
            return Optional.empty();
        }
        ensureOwlApiWarming(projectId);
        if (!owlApiReady(projectId)) {
            return Optional.of(owlApiWarmingListResponse());
        }
        try {
            return Optional.of(whenReady.get());
        } catch (Exception e) {
            if (e instanceof IllegalStateException
                    && e.getMessage() != null
                    && e.getMessage().contains("service unavailable")) {
                ensureOwlApiWarming(projectId);
                return Optional.of(owlApiWarmingListResponse());
            }
            if (desktopOntologyLoader != null && desktopOntologyLoader.isLoading(projectId)) {
                return Optional.of(owlApiWarmingListResponse());
            }
            if (!owlApiReady(projectId)) {
                return Optional.of(owlApiWarmingListResponse());
            }
            return Optional.of(ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("success", false, "error", "OWLAPI query failed: " + e.getMessage())));
        }
    }

    /** Desktop: tells the frontend whether the OWLAPI in-memory model is ready. */
    @GetMapping("/cache-status/{projectId:.+}")
    public ResponseEntity<?> cacheStatus(@PathVariable String projectId) {
        Map<String, Object> body = new java.util.LinkedHashMap<>(hierarchyIndexService.statusPayload(projectId));
        boolean owlapiReady = desktopHierarchyService != null && desktopHierarchyService.hasOntology(projectId);
        body.put("owlapiReady", owlapiReady);
        body.put("fastOpenAvailable", desktopOntologyLoader != null);
        if (desktopOntologyLoader != null) {
            body.put("fastOpenAutoWarm", desktopOntologyLoader.isAutoWarmEnabled());
        }
        body.put("projectId", projectId);
        if (owlapiReady && desktopHierarchyService != null) {
            body.putAll(desktopHierarchyService.declarationCounts(projectId));
            body.put("hierarchyEngine", "owlapi");
            int topLevelTotal = desktopHierarchyService.topLevelClassTotal(projectId);
            body.put("topLevelClasses", topLevelTotal);
            body.put("hierarchyReady", topLevelTotal > 0);
        } else if (hierarchyIndexService.isReady(projectId)) {
            body.put("hierarchyEngine", "snapshot");
            body.put("hierarchyReady", true);
        } else {
            int topLevel = 0;
            try {
                topLevel = queryService.topLevelClassCount(projectId);
            } catch (Exception ignored) {
                /* SPARQL may be warming */
            }
            boolean hierarchyReady = topLevel > 0;
            body.put("topLevelClasses", topLevel);
            body.put("hierarchyReady", hierarchyReady);
            body.put("sparqlFallback", true);
            if (hierarchyReady) {
                body.put("hierarchyEngine", "sparql");
            } else if (graphHasTriples(projectId)) {
                body.put("hierarchyEngine", "sparql");
                body.put("hierarchyWarming", true);
            }
        }
        return ResponseEntity.ok(body);
    }

    private boolean graphHasTriples(String projectId) {
        if (datasetService == null) {
            return false;
        }
        try {
            return datasetService.getGraphTripleCount(projectId) > 0;
        } catch (Exception ignored) {
            return false;
        }
    }

    /**
     * Desktop: load the ontology into OWLAPI memory before the UI
     * runs heavy Fuseki SPARQL. Blocks up to timeoutMs (default 5 min).
     */
    @org.springframework.web.bind.annotation.PostMapping("/warm/{projectId:.+}")
    public ResponseEntity<?> warmOntology(
            @PathVariable String projectId,
            @RequestParam(defaultValue = "300000") long timeoutMs) {
        if (desktopOntologyLoader == null) {
            return ResponseEntity.ok(Map.of(
                    "ready", false, "sparqlFallback", true,
                    "message", "Fast-open disabled (set ontocode.fastopen.enabled=true)"));
        }
        Map<String, Object> result = new HashMap<>(desktopOntologyLoader.warmProject(projectId, timeoutMs));
        result.put("success", true);
        result.put("projectId", projectId);
        return ResponseEntity.ok(result);
    }

    @GetMapping("/classes/top-level/{projectId:.+}")
    public ResponseEntity<?> topLevel(@PathVariable String projectId,
                                      @RequestParam(defaultValue = "5000") int limit,
                                      @RequestParam(defaultValue = "0") int offset,
                                      @RequestParam(defaultValue = "active") String scope) {
        org.semanticweb.owlapi.model.parameters.Imports importsScope =
                "closure".equalsIgnoreCase(scope)
                        ? org.semanticweb.owlapi.model.parameters.Imports.INCLUDED
                        : org.semanticweb.owlapi.model.parameters.Imports.EXCLUDED;
        // The database hierarchy snapshot only ever reflects the main graph — skip it for a
        // drafter or they'd see the public hierarchy instead of their own uncommitted edits.
        // Same pattern as classDetails() below.
        String ctxUserId = SparqlQueryContext.getUserId();
        boolean hasDraft = ctxUserId != null && datasetService != null
                && datasetService.hasActiveDraftOverlay(projectId, ctxUserId);
        try {
            // Desktop fast path: OWLAPI in-memory — skip when user has active draft overlay
            if (preferOwlApiPath(projectId)
                    && desktopHierarchyService != null && desktopHierarchyService.hasOntology(projectId)) {
                var classes = desktopHierarchyService.topLevelClasses(projectId, limit, offset, importsScope);
                int topLevelTotal = desktopHierarchyService.topLevelClassTotal(projectId, importsScope);
                boolean truncated = (offset + classes.size()) < topLevelTotal;
                if (offset == 0 && truncated) {
                    org.slf4j.LoggerFactory.getLogger(getClass()).warn(
                        "[Desktop] Top-level truncated for {}: total={} limit={}", projectId, topLevelTotal, limit);
                } else if (offset == 0) {
                    org.slf4j.LoggerFactory.getLogger(getClass()).info(
                        "[Desktop] Top-level for {}: total={} (no truncation)", projectId, topLevelTotal);
                }
                Map<String, Object> body = new java.util.LinkedHashMap<>();
                body.put("success", true);
                body.put("classes", classes);
                body.put("topLevelReturned", classes.size());
                body.put("topLevelTotal", topLevelTotal);
                body.put("topLevelOffset", offset);
                body.put("topLevelLimit", limit);
                body.put("truncated", truncated);
                body.put("hierarchyEngine", "owlapi");
                body.put("topLevelClasses", topLevelTotal);
                // OWLAPI is authoritative: 0 classes means the ontology is genuinely empty,
                // not still loading. Always return 200 so the frontend doesn't spin.
                body.put("hierarchyReady", true);
                if (offset == 0) body.putAll(desktopHierarchyService.declarationCounts(projectId));
                return ResponseEntity.ok(body);
            }
            // Trigger lazy OWLAPI load (non-blocking — the frontend's POST /warm is the
            // authoritative wait mechanism; we just ensure load is queued).
            if (desktopOntologyLoader != null) {
                desktopOntologyLoader.triggerLazyLoadIfNeeded(projectId);
            }
            // Cloud: precomputed OWLAPI snapshot () — main-graph-only, so a
            // drafter falls through to the live SPARQL path below instead (draft-scope-aware).
            if (!hasDraft) {
                Optional<Map<String, Object>> snapshot = hierarchyIndexService.topLevelResponse(projectId, limit);
                if (snapshot.isPresent()) {
                    return ResponseEntity.ok(snapshot.get());
                }
                if (hierarchyIndexService.isEnabled() && !hierarchyIndexService.allowsLegacySparqlFallback()) {
                    Map<String, Object> pending = new java.util.LinkedHashMap<>();
                    pending.put("success", false);
                    pending.put("hierarchyReady", false);
                    pending.putAll(hierarchyIndexService.statusPayload(projectId));
                    pending.put("message", "Class hierarchy index is building. Please wait and refresh.");
                    return ResponseEntity.status(org.springframework.http.HttpStatus.ACCEPTED).body(pending);
                }
            }
            // Desktop owlapi-first: while OWLAPI is actively loading, return a "loading" response
            // instead of running SPARQL. SPARQL misses classes that have only anonymous superclasses
            // (owl:Restriction patterns) with no explicit rdfs:subClassOf owl:Thing — they appear
            // as orphans only via the Phase 2 MINUS scan, which can produce incomplete results.
            // Keeping hierarchyReady:false here ensures the frontend keeps polling until the
            // authoritative OWLAPI result is available.
            boolean owlapiLoading = desktopOntologyLoader != null && desktopOntologyLoader.isLoading(projectId);
            if (preferOwlApiPath(projectId) && owlapiLoading) {
                Map<String, Object> pending = new java.util.LinkedHashMap<>();
                pending.put("success", true);
                pending.put("hierarchyReady", false);
                pending.put("classes", List.of());
                pending.put("hierarchyEngine", "owlapi-loading");
                pending.put("owlapiReady", false);
                pending.put("message", "Loading ontology into memory…");
                return ResponseEntity.status(org.springframework.http.HttpStatus.ACCEPTED).body(pending);
            }
            // SPARQL fallback when OWLAPI/snapshot unavailable (e.g. heap-skipped large files)
            var classes = queryService.topLevelClasses(projectId, limit);
            boolean inDesktopMode = desktopOntologyLoader != null;
            if (offset == 0 && classes.isEmpty()) {
                int topCount = 0;
                try {
                    topCount = queryService.topLevelClassCount(projectId);
                } catch (Exception ignored) {
                    /* still warming */
                }
                // In desktop mode, only return 202 while OWLAPI is actively loading; once it's
                // done (succeeded, failed, or skipped), fall through so we can return a final answer.
                // In cloud mode, keep the original topCount/graphHasTriples heuristic.
                boolean shouldReturn202 = owlapiLoading || (!inDesktopMode && (topCount > 0 || graphHasTriples(projectId)));
                if (shouldReturn202) {
                    Map<String, Object> pending = new java.util.LinkedHashMap<>();
                    pending.put("success", false);
                    pending.put("hierarchyReady", false);
                    pending.put("classes", List.of());
                    pending.put("hierarchyEngine", "sparql");
                    pending.put("sparqlFallback", true);
                    pending.put("message", owlapiLoading
                        ? "Loading ontology into memory…"
                        : "Triple store ready — loading class tree…");
                    return ResponseEntity.status(org.springframework.http.HttpStatus.ACCEPTED).body(pending);
                }
            }
            Map<String, Object> body = new java.util.LinkedHashMap<>();
            body.put("success", true);
            body.put("classes", classes);
            body.put("hierarchyEngine", "sparql");
            // Desktop: once OWLAPI is done (not loading), this is the final answer — always
            // signal hierarchyReady:true so the frontend stops polling even if SPARQL returned
            // empty (avoids infinite re-poll when empty SPARQL result returns hierarchyReady:false).
            boolean desktopFinalAnswer = inDesktopMode && !owlapiLoading;
            body.put("hierarchyReady", !classes.isEmpty() || desktopFinalAnswer);
            body.put("topLevelReturned", classes.size());
            // When signalling a final empty answer, explicitly confirm 0 top-level classes
            // so the frontend retry guard (tlTotal !== 0) does not fire.
            if (desktopFinalAnswer && classes.isEmpty()) {
                body.put("topLevelTotal", 0);
            }
            return ResponseEntity.ok(body);
        } catch (Exception e) {
            return ResponseEntity.status(org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("success", false, "error", "Query timed out or failed: " + e.getMessage()));
        }
    }

    @GetMapping("/classes/all/{projectId:.+}")
    public ResponseEntity<?> allClasses(@PathVariable String projectId,
                                        @RequestParam(defaultValue = "50000") int limit) {
        // Desktop fast path: read the live OWLAPI model so classes added in this session
        // appear immediately (Fuseki sync is deferred on desktop). Skipped when a draft
        // overlay is active — draft reads must merge Fuseki state.
        if (preferOwlApiPath(projectId)
                && desktopHierarchyService != null && desktopHierarchyService.hasOntology(projectId)) {
            return ResponseEntity.ok(desktopHierarchyService.allClasses(projectId, limit).toResponse());
        }
        try {
            return ResponseEntity.ok(queryService.allClasses(projectId, limit).toResponse());
        } catch (self.research.ontology.owlEditor.service.BusyException busy) {
            throw busy;
        } catch (Exception e) {
            return ResponseEntity.status(org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("success", false, "error", "Query timed out or failed: " + e.getMessage()));
        }
    }

    @GetMapping("/classes/children/{projectId:.+}")
    public ResponseEntity<?> children(@PathVariable String projectId,
                                      @RequestParam String parentIri,
                                      @RequestParam(defaultValue = "1000") int limit,
                                      @RequestParam(defaultValue = "0") int offset,
                                      @RequestParam(defaultValue = "active") String scope) {
        org.semanticweb.owlapi.model.parameters.Imports importsScope =
                "closure".equalsIgnoreCase(scope)
                        ? org.semanticweb.owlapi.model.parameters.Imports.INCLUDED
                        : org.semanticweb.owlapi.model.parameters.Imports.EXCLUDED;
        // Desktop fast path — skip when draft overlay is active (reads must merge Fuseki drafts)
        if (preferOwlApiPath(projectId)
                && desktopHierarchyService != null && desktopHierarchyService.hasOntology(projectId)) {
            return ResponseEntity.ok(desktopHierarchyService.children(projectId, parentIri, limit, offset, importsScope));
        }
        // The database hierarchy snapshot only ever reflects the main graph — skip it for a
        // drafter, same as topLevel() above, or they'd never see their own draft-only children.
        String childrenCtxUserId = SparqlQueryContext.getUserId();
        boolean childrenHasDraft = childrenCtxUserId != null && datasetService != null
                && datasetService.hasActiveDraftOverlay(projectId, childrenCtxUserId);
        if (!childrenHasDraft) {
            Optional<List<self.research.ontology.owlEditor.dto.OntologyDto.TreeNode>> snapChildren =
                    hierarchyIndexService.children(projectId, parentIri, limit, offset);
            if (snapChildren.isPresent()) {
                return ResponseEntity.ok(snapChildren.get());
            }
            if (hierarchyIndexService.isEnabled() && !hierarchyIndexService.allowsLegacySparqlFallback()) {
                Map<String, Object> pending = new java.util.LinkedHashMap<>();
                pending.put("success", false);
                pending.put("hierarchyReady", false);
                pending.put("children", List.of());
                pending.putAll(hierarchyIndexService.statusPayload(projectId));
                pending.put("message", "Class hierarchy index is building. Please wait and retry.");
                return ResponseEntity.status(org.springframework.http.HttpStatus.ACCEPTED).body(pending);
            }
        }
        try {
            return ResponseEntity.ok(queryService.children(projectId, parentIri, limit, offset));
        } catch (Exception e) {
            Map<String, Object> pending = new java.util.LinkedHashMap<>();
            pending.put("success", false);
            pending.put("hierarchyReady", false);
            pending.put("children", List.of());
            pending.put("message", "Children query is still running. Please retry.");
            pending.put("error", e.getMessage());
            return ResponseEntity.status(org.springframework.http.HttpStatus.ACCEPTED).body(pending);
        }
    }

    @GetMapping("/search/{projectId:.+}")
    public ResponseEntity<?> searchEntities(@PathVariable String projectId,
                                            @RequestParam("q") String q,
                                            @RequestParam(required = false) String types,
                                            @RequestParam(defaultValue = "false") boolean annotations,
                                            @RequestParam(defaultValue = "false") boolean regex,
                                            @RequestParam(defaultValue = "false") boolean hideDeprecated,
                                            @RequestParam(defaultValue = "false") boolean hideBuiltins,
                                            @RequestParam(defaultValue = "false") boolean caseSensitive,
                                            @RequestParam(defaultValue = "false") boolean wholeWords,
                                            @RequestParam(defaultValue = "false") boolean ignoreWhitespace,
                                            @RequestParam(defaultValue = "true") boolean searchIris,
                                            @RequestParam(defaultValue = "false") boolean showAll,
                                            @RequestParam(defaultValue = "50") int limit) {
        SearchRequest request;
        try {
            request = new SearchRequest(
                    SearchMatcher.of(q, regex, caseSensitive, wholeWords, ignoreWhitespace),
                    EntityType.parse(types), annotations, hideDeprecated, hideBuiltins,
                    showAll ? 5000 : Math.min(Math.max(1, limit), 200), searchIris);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "error", e.getMessage()));
        }
        org.semanticweb.owlapi.model.parameters.Imports importsScope =
                org.semanticweb.owlapi.model.parameters.Imports.INCLUDED;
        try {
            boolean owlApiPreferred = preferOwlApiPath(projectId);
            if (owlApiPreferred && desktopHierarchyService != null && desktopHierarchyService.hasOntology(projectId)) {
                return ResponseEntity.ok(desktopHierarchyService.searchEntities(projectId, request, importsScope));
            }
            if (owlApiPreferred && desktopMode) {
                ensureOwlApiWarming(projectId);
                return owlApiWarmingListResponse();
            }
            if (entitySearchSparql == null) {
                return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                        .body(Map.of("success", false, "error", "Search is not available"));
            }
            return ResponseEntity.ok(entitySearchSparql.search(projectId, request));
        } catch (SearchMatcher.SearchTimeoutException e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("success", false, "error", "Search failed: " + e.getMessage()));
        }
    }

    /**
     * Best-effort children fetch shared by {@code children()} and {@code descendants()} below.
     * Empty means "not ready yet" (hierarchy index still building, or SPARQL query still
     * running) — callers must treat that as retry-later, not "no children".
     */
    private Optional<List<self.research.ontology.owlEditor.dto.OntologyDto.TreeNode>> fetchChildrenOrEmpty(
            String projectId, String parentIri,
            org.semanticweb.owlapi.model.parameters.Imports importsScope) {
        if (preferOwlApiPath(projectId)
                && desktopHierarchyService != null && desktopHierarchyService.hasOntology(projectId)) {
            return Optional.of(desktopHierarchyService.children(projectId, parentIri, Limit.QUERY_MAX_DESCENDANTS.value(), 0, importsScope));
        }
        String userId = SparqlQueryContext.getUserId();
        boolean hasDraft = userId != null && datasetService != null
                && datasetService.hasActiveDraftOverlay(projectId, userId);
        if (!hasDraft) {
            Optional<List<self.research.ontology.owlEditor.dto.OntologyDto.TreeNode>> snap =
                    hierarchyIndexService.children(projectId, parentIri, Limit.QUERY_MAX_DESCENDANTS.value(), 0);
            if (snap.isPresent()) return snap;
            if (hierarchyIndexService.isEnabled() && !hierarchyIndexService.allowsLegacySparqlFallback()) {
                return Optional.empty();
            }
        }
        try {
            return Optional.of(queryService.children(projectId, parentIri, Limit.QUERY_MAX_DESCENDANTS.value(), 0));
        } catch (Exception e) {
            return Optional.empty();
        }
    }


    /**
     * All asserted descendants of a class (BFS over the same children source used by
     * /classes/children), for the "delete class + descendants" confirmation dialog.
     */
    @GetMapping("/classes/descendants/{projectId:.+}")
    public ResponseEntity<?> descendants(@PathVariable String projectId,
                                         @RequestParam String parentIri,
                                         @RequestParam(defaultValue = "active") String scope) {
        org.semanticweb.owlapi.model.parameters.Imports importsScope =
                "closure".equalsIgnoreCase(scope)
                        ? org.semanticweb.owlapi.model.parameters.Imports.INCLUDED
                        : org.semanticweb.owlapi.model.parameters.Imports.EXCLUDED;

        java.util.LinkedHashMap<String, String> found = new java.util.LinkedHashMap<>();
        java.util.ArrayDeque<String> frontier = new java.util.ArrayDeque<>();
        frontier.add(parentIri);
        boolean truncated = false;

        while (!frontier.isEmpty()) {
            String node = frontier.poll();
            Optional<List<self.research.ontology.owlEditor.dto.OntologyDto.TreeNode>> kids =
                    fetchChildrenOrEmpty(projectId, node, importsScope);
            if (kids.isEmpty()) {
                Map<String, Object> pending = new java.util.LinkedHashMap<>();
                pending.put("success", false);
                pending.put("message", "Class hierarchy is still loading. Please retry.");
                return ResponseEntity.status(org.springframework.http.HttpStatus.ACCEPTED).body(pending);
            }
            for (self.research.ontology.owlEditor.dto.OntologyDto.TreeNode child : kids.get()) {
                if (child.getId() == null || found.containsKey(child.getId())) continue; // already visited (asserted-hierarchy cycle guard)
                if (found.size() >= Limit.QUERY_MAX_DESCENDANTS.value()) {
                    truncated = true;
                    break;
                }
                found.put(child.getId(), child.getLabel());
                frontier.add(child.getId());
            }
            if (truncated) break;
        }

        Map<String, Object> body = new java.util.LinkedHashMap<>();
        body.put("success", true);
        body.put("iris", new java.util.ArrayList<>(found.keySet()));
        body.put("labels", found);
        body.put("truncated", truncated);
        return ResponseEntity.ok(body);
    }

    @GetMapping("/properties/{projectId:.+}")
    public ResponseEntity<?> properties(@PathVariable String projectId,
                                        @RequestParam(required = false) String type,
                                        @RequestParam(defaultValue = "2000") int limit,
                                        @RequestParam(defaultValue = "0") int offset) {
        Optional<ResponseEntity<?>> owl = owlApiOnlyOrWarming(projectId, () -> {
            if (owlApiPropertyQueryService == null) {
                throw new IllegalStateException("OWLAPI property service unavailable");
            }
            return ResponseEntity.ok(Map.of("success", true, "data",
                    owlApiPropertyQueryService.list(projectId, type, limit, offset)));
        });
        if (owl.isPresent()) {
            return owl.get();
        }
        try {
            return ResponseEntity.ok(Map.of("success", true, "data",
                    queryService.properties(projectId, type, limit, offset)));
        } catch (Exception e) {
            return sparqlListFallback(projectId, e);
        }
    }

    @GetMapping("/properties/detail/{projectId:.+}")
    public ResponseEntity<?> propertyDetail(@PathVariable String projectId,
                                            @RequestParam String iri) {
        Optional<ResponseEntity<?>> owl = owlApiOnlyOrWarming(projectId, () -> {
            if (owlApiPropertyQueryService == null) {
                throw new IllegalStateException("OWLAPI property service unavailable");
            }
            return ResponseEntity.ok(Map.of("success", true, "data",
                    owlApiPropertyQueryService.detail(projectId, iri)));
        });
        if (owl.isPresent()) {
            return owl.get();
        }
        try {
            return ResponseEntity.ok(Map.of("success", true, "data",
                    queryService.propertyDetail(projectId, iri)));
        } catch (Exception e) {
            return sparqlListFallback(projectId, e);
        }
    }

    @GetMapping("/individuals/{projectId:.+}")
    public ResponseEntity<?> individuals(@PathVariable String projectId,
                                         @RequestParam(defaultValue = "50") int limit,
                                         @RequestParam(defaultValue = "0") int offset) {
        Optional<ResponseEntity<?>> owl = owlApiOnlyOrWarming(projectId, () -> {
            if (owlApiIndividualQueryService == null) {
                throw new IllegalStateException("OWLAPI individual service unavailable");
            }
            return ResponseEntity.ok(Map.of(
                    "success", true,
                    "data", owlApiIndividualQueryService.list(projectId, limit, offset),
                    "total", owlApiIndividualQueryService.count(projectId)
            ));
        });
        if (owl.isPresent()) {
            return owl.get();
        }
        try {
            return ResponseEntity.ok(Map.of(
                    "success", true,
                    "data", queryService.individuals(projectId, limit, offset),
                    "total", queryService.individualCount(projectId)
            ));
        } catch (Exception e) {
            return sparqlListFallback(projectId, e);
        }
    }

    @GetMapping("/annotation-properties/{projectId:.+}")
    public ResponseEntity<?> annotationProperties(@PathVariable String projectId,
                                                  @RequestParam(defaultValue = "2000") int limit,
                                                  @RequestParam(defaultValue = "0") int offset) {
        Optional<ResponseEntity<?>> owl = owlApiOnlyOrWarming(projectId, () -> {
            if (owlApiAnnotationPropertyQueryService == null) {
                throw new IllegalStateException("OWLAPI annotation property service unavailable");
            }
            return ResponseEntity.ok(Map.of("success", true, "data",
                    owlApiAnnotationPropertyQueryService.list(projectId, limit, offset)));
        });
        if (owl.isPresent()) {
            return owl.get();
        }
        try {
            return ResponseEntity.ok(Map.of("success", true, "data",
                    queryService.annotationProperties(projectId, limit, offset)));
        } catch (Exception e) {
            return sparqlListFallback(projectId, e);
        }
    }

    @GetMapping("/annotation-properties/{projectId}/usage")
    public ResponseEntity<?> annotationPropertyUsage(@PathVariable String projectId,
                                                     @RequestParam String propertyIri) {
        Optional<ResponseEntity<?>> owl = owlApiOnlyOrWarming(projectId, () -> {
            if (owlApiAnnotationPropertyQueryService == null) {
                throw new IllegalStateException("OWLAPI annotation property service unavailable");
            }
            return ResponseEntity.ok(Map.of("success", true, "data",
                    owlApiAnnotationPropertyQueryService.usage(projectId, propertyIri)));
        });
        if (owl.isPresent()) {
            return owl.get();
        }
        return ResponseEntity.ok(Map.of("success", true, "data",
                queryService.annotationPropertyUsage(projectId, propertyIri)));
    }

    @GetMapping("/datatypes/{projectId:.+}")
    public ResponseEntity<?> datatypes(@PathVariable String projectId,
                                       @RequestParam(defaultValue = "100") int limit,
                                       @RequestParam(defaultValue = "0") int offset) {
        Optional<ResponseEntity<?>> owl = owlApiOnlyOrWarming(projectId, () -> {
            if (owlApiDatatypeQueryService == null) {
                throw new IllegalStateException("OWLAPI datatype service unavailable");
            }
            return ResponseEntity.ok(Map.of("success", true, "data",
                    owlApiDatatypeQueryService.list(projectId, limit, offset)));
        });
        if (owl.isPresent()) {
            return owl.get();
        }
        try {
            return ResponseEntity.ok(Map.of("success", true, "data",
                    queryService.datatypes(projectId, limit, offset)));
        } catch (Exception e) {
            return sparqlListFallback(projectId, e);
        }
    }

    @GetMapping("/classes/usage/{projectId}")
    public ResponseEntity<?> classUsage(@PathVariable String projectId,
                                       @RequestParam String classIri) {
        String usageUserId = SparqlQueryContext.getUserId();
        boolean usageHasDraft = usageUserId != null && datasetService != null
                && datasetService.hasActiveDraftOverlay(projectId, usageUserId);
        // 1. Desktop fast path: OWLAPI in-memory — skip when user has active draft overlay
        if (!usageHasDraft && desktopHierarchyService != null && desktopHierarchyService.hasOntology(projectId)) {
            return ResponseEntity.ok(Map.of("success", true, "data",
                    desktopHierarchyService.classUsage(projectId, classIri)));
        }
        // 2. Cloud fast path: pre-computed database index — skip when draft is active (index is main-graph-only)
        if (!usageHasDraft && entityUsageIndexService != null) {
            var cached = entityUsageIndexService.getUsage(projectId, classIri);
            if (cached.isPresent()) {
                return ResponseEntity.ok(Map.of("success", true, "data", cached.get(), "source", "index"));
            }
        }
        // 3. Fallback: live SPARQL query (slower, blank-node traversal)
        return ResponseEntity.ok(Map.of("success", true, "data",
                queryService.classUsage(projectId, classIri)));
    }

    @GetMapping("/deprecated/{projectId}")
    public ResponseEntity<?> deprecatedEntities(@PathVariable String projectId) {
        String deprecatedUserId = SparqlQueryContext.getUserId();
        boolean deprecatedHasDraft = deprecatedUserId != null && datasetService != null
                && datasetService.hasActiveDraftOverlay(projectId, deprecatedUserId);
        if (!deprecatedHasDraft && desktopHierarchyService != null && desktopHierarchyService.hasOntology(projectId)) {
            return ResponseEntity.ok(Map.of("success", true, "data",
                    desktopHierarchyService.deprecatedIris(projectId)));
        }
        return ResponseEntity.ok(Map.of("success", true, "data",
                queryService.deprecatedIris(projectId)));
    }

    @GetMapping("/properties/usage/{projectId}")
    public ResponseEntity<?> propertyUsage(@PathVariable String projectId,
                                          @RequestParam String propertyIri) {
        Optional<ResponseEntity<?>> owl = owlApiOnlyOrWarming(projectId, () -> {
            if (owlApiPropertyQueryService == null) {
                throw new IllegalStateException("OWLAPI property service unavailable");
            }
            return ResponseEntity.ok(Map.of("success", true, "data",
                    owlApiPropertyQueryService.usage(projectId, propertyIri)));
        });
        if (owl.isPresent()) {
            return owl.get();
        }
        return ResponseEntity.ok(Map.of("success", true, "data",
                queryService.propertyUsage(projectId, propertyIri)));
    }

    @GetMapping("/datatypes/usage/{projectId}")
    public ResponseEntity<?> datatypeUsage(@PathVariable String projectId,
                                          @RequestParam String datatypeIri) {
        Optional<ResponseEntity<?>> owl = owlApiOnlyOrWarming(projectId, () -> {
            if (owlApiDatatypeQueryService == null) {
                throw new IllegalStateException("OWLAPI datatype service unavailable");
            }
            return ResponseEntity.ok(Map.of("success", true, "data",
                    owlApiDatatypeQueryService.usage(projectId, datatypeIri)));
        });
        if (owl.isPresent()) {
            return owl.get();
        }
        return ResponseEntity.ok(Map.of("success", true, "data",
                queryService.datatypeUsage(projectId, datatypeIri)));
    }

    @GetMapping("/individuals/usage/{projectId}")
    public ResponseEntity<?> individualUsage(@PathVariable String projectId,
                                            @RequestParam String individualIri) {
        Optional<ResponseEntity<?>> owl = owlApiOnlyOrWarming(projectId, () -> {
            if (owlApiIndividualQueryService == null) {
                throw new IllegalStateException("OWLAPI individual service unavailable");
            }
            return ResponseEntity.ok(Map.of("success", true, "data",
                    owlApiIndividualQueryService.usage(projectId, individualIri)));
        });
        if (owl.isPresent()) {
            return owl.get();
        }
        return ResponseEntity.ok(Map.of("success", true, "data",
                queryService.individualUsage(projectId, individualIri)));
    }

    @GetMapping("/classes/details/{projectId}")
    public ResponseEntity<?> classDetails(@PathVariable String projectId,
                                         @RequestParam String classIri,
                                         jakarta.servlet.http.HttpServletRequest httpRequest) {
        // Skip OWLAPI and stored cache only when the user has an active draft overlay:
        // OWLAPI only knows the main graph; stored cache is also main-graph-only.
        // SPARQL path uses buildFromClause which adds FROM <draftGraph> automatically
        // when SparqlQueryContext.getUserId() is set (done by SparqlQueryContextInterceptor).
        // A bare userId with NO draft overlay reads the main graph either way, and every
        // main-graph write path invalidates these caches (per-IRI in OntologyMutationService,
        // project-wide in execUpdate's derived-cache choke point, publish in
        // DraftTrackingService) — so cached hits are safe. Forcing live SPARQL here made
        // every class click on large ontologies run ~20 throttled queries and 504.
        String ctxUserId = SparqlQueryContext.getUserId();
        boolean hasDraft = ctxUserId != null && datasetService != null
                && datasetService.hasActiveDraftOverlay(projectId, ctxUserId);

        // 1. OWLAPI in-memory (desktop / warm cloud) — instant, 
        if (!hasDraft && desktopHierarchyService != null && desktopHierarchyService.hasOntology(projectId)) {
            Map<String, Object> details = new java.util.LinkedHashMap<>(
                    desktopHierarchyService.classDetails(projectId, classIri));
            if (!details.isEmpty()) {
                return ResponseEntity.ok(Map.of("success", true, "data", details));
            }
        }
        // 2. database persistent cache — survives restarts, shared across pods
        if (!hasDraft && classDetailCacheService != null) {
            var cached = classDetailCacheService.getDetails(projectId, classIri);
            if (cached.isPresent()) {
                return ResponseEntity.ok(Map.of("success", true, "data", cached.get()));
            }
        }
        try {
            if (httpRequest.isAsyncStarted()) {
                Object ctx = httpRequest.getAttribute("asyncContext");
                if (ctx != null) return ResponseEntity.status(499).build();
            }
        } catch (Exception ignored) {}
        // 3. SPARQL fallback — store result in the database for next request
        Map<String, Object> details = queryService.classDetails(projectId, classIri);
        if (importedAxiomMarker != null) {
            importedAxiomMarker.mark(projectId, classIri, details);
        }
        if (!hasDraft && classDetailCacheService != null && !details.isEmpty()) {
            classDetailCacheService.putDetails(projectId, classIri, details);
        }
        return ResponseEntity.ok(Map.of("success", true, "data", details));
    }

    /**
     * Fast-path: annotations-only class details. Runs a single SPARQL query
     * (typically <100ms). UI calls this first to render the Annotations panel
     * immediately, then fires the full /classes/details call in the background.
     */
    @GetMapping("/classes/annotations/{projectId}")
    public ResponseEntity<?> classAnnotations(@PathVariable String projectId,
                                              @RequestParam String classIri) {
        String annCtxUserId = SparqlQueryContext.getUserId();
        boolean annHasDraft = annCtxUserId != null && datasetService != null
                && datasetService.hasActiveDraftOverlay(projectId, annCtxUserId);

        // 1. OWLAPI in-memory
        if (!annHasDraft && desktopHierarchyService != null && desktopHierarchyService.hasOntology(projectId)) {
            return ResponseEntity.ok(Map.of("success", true, "data",
                    desktopHierarchyService.classAnnotations(projectId, classIri)));
        }
        // 2. database — annotations extracted from stored classDetails document
        if (!annHasDraft && classDetailCacheService != null) {
            var cached = classDetailCacheService.getAnnotations(projectId, classIri);
            if (cached.isPresent()) {
                return ResponseEntity.ok(Map.of("success", true, "data", cached.get()));
            }
        }
        // 3. SPARQL fallback — store as partial doc so subsequent annotation requests hit database
        Map<String, Object> annotations = queryService.classAnnotations(projectId, classIri);
        if (!annHasDraft && classDetailCacheService != null && !annotations.isEmpty()) {
            classDetailCacheService.putAnnotationsIfAbsent(projectId, classIri, annotations);
        }
        return ResponseEntity.ok(Map.of("success", true, "data", annotations));
    }

    /**
     * Batch annotation lookup for the "Render by annotation property" hierarchy display mode.
     * Body: { "iris": ["iri1", ...], "propertyIri": "http://..." }
     * Response: { "iri1": "value1", ... }  (only IRIs that have a value are included)
     */
    @PostMapping("/annotations/batch/{projectId:.+}")
    public ResponseEntity<?> batchAnnotations(@PathVariable String projectId,
                                              @org.springframework.web.bind.annotation.RequestBody
                                              Map<String, Object> body) {
        try {
            @SuppressWarnings("unchecked")
            List<String> iris = (List<String>) body.get("iris");
            String propertyIri = (String) body.get("propertyIri");
            if (propertyIri == null || propertyIri.isBlank()) {
                return ResponseEntity.badRequest().body(Map.of("error", "propertyIri is required"));
            }
            if (iris == null || iris.isEmpty()) {
                return ResponseEntity.ok(Map.of());
            }
            // Guard against unbounded payloads; log if truncated
            if (iris.size() > 5000) {
                org.slf4j.LoggerFactory.getLogger(getClass()).warn("[batchAnnotations] IRI list truncated from {} to 5000 for project {}", iris.size(), projectId);
                iris = iris.subList(0, 5000);
            }
            // Filter out blank or syntactically invalid IRIs before passing to backends
            iris = iris.stream()
                .filter(iri -> iri != null && !iri.isBlank() && (iri.startsWith("http") || iri.startsWith("urn")))
                .collect(java.util.stream.Collectors.toList());
            if (iris.isEmpty()) {
                return ResponseEntity.ok(Map.of());
            }
            String ctxUserId = SparqlQueryContext.getUserId();
            boolean hasDraft = ctxUserId != null && datasetService != null
                    && datasetService.hasActiveDraftOverlay(projectId, ctxUserId);
            Map<String, String> result;
            if (!hasDraft && desktopHierarchyService != null && desktopHierarchyService.hasOntology(projectId)) {
                result = desktopHierarchyService.batchAnnotations(projectId, iris, propertyIri);
            } else {
                result = queryService.batchAnnotations(projectId, iris, propertyIri);
            }
            return ResponseEntity.ok(result);
        } catch (Exception e) {
            return ResponseEntity.status(500).body(Map.of("error", e.getMessage()));
        }
    }

    @GetMapping("/classes/instances/{projectId}")
    public ResponseEntity<?> classInstances(@PathVariable String projectId,
                                           @RequestParam String classIri) {
        // On desktop, a mutation patches the OWLAPI in-memory model immediately but Fuseki sync
        // is deferred (debounced, can take seconds) — the SPARQL path below reads from Fuseki
        // directly, so it was returning pre-mutation data every time right after adding/removing
        // an instance. classInstanceCounts (below) already does this correctly; this endpoint
        // never had the same fast-path wired in.
        Optional<ResponseEntity<?>> owl = owlApiOnlyOrWarming(projectId, () -> {
            if (desktopHierarchyService == null) {
                throw new IllegalStateException("OWLAPI hierarchy service unavailable");
            }
            return ResponseEntity.ok(desktopHierarchyService.classInstances(projectId, classIri));
        });
        if (owl.isPresent()) {
            return owl.get();
        }

        // Fallback for when the OWLAPI fast path above isn't available (cloud without fast-open,
        // or an active per-user draft overlay). reasonerClassInstanceMerger adds inferred
        // instances on the SPARQL path too.
        String instUserId = SparqlQueryContext.getUserId();
        boolean instHasDraft = instUserId != null && datasetService != null
                && datasetService.hasActiveDraftOverlay(projectId, instUserId);
        List<Map<String, Object>> instances = queryService.getClassInstances(projectId, classIri);
        log.info("[INSTANCES] path=sparql project={} class={} count={} hasDraft={}", projectId, classIri.substring(Math.max(0, classIri.lastIndexOf('#') + 1)), instances.size(), instHasDraft);
        if (reasonerClassInstanceMerger != null) {
            instances = reasonerClassInstanceMerger.mergeInferred(projectId, classIri, instances);
            log.info("[INSTANCES] path=sparql after-merge count={}", instances.size());
        }
        return ResponseEntity.ok(instances);
    }

    @GetMapping("/classes/instance-counts/{projectId:.+}")
    public ResponseEntity<?> classInstanceCounts(@PathVariable String projectId) {
        Optional<ResponseEntity<?>> owl = owlApiOnlyOrWarming(projectId, () -> {
            if (desktopHierarchyService == null) {
                throw new IllegalStateException("OWLAPI hierarchy service unavailable");
            }
            return ResponseEntity.ok(Map.of(
                    "success", true,
                    "data", desktopHierarchyService.classInstanceCounts(projectId)
            ));
        });
        if (owl.isPresent()) {
            return owl.get();
        }
        try {
            Map<String, Map<String, Integer>> counts = queryService.getClassInstanceCounts(projectId);
            if (reasonerClassInstanceMerger != null) {
                counts = reasonerClassInstanceMerger.mergeInferredCounts(projectId, counts);
            }
            return ResponseEntity.ok(Map.of(
                    "success", true,
                    "data", counts
            ));
        } catch (Exception e) {
            return sparqlListFallback(projectId, e);
        }
    }

    @GetMapping("/{projectId}/individuals/{individualIri}")
    public ResponseEntity<?> individualDetails(@PathVariable String projectId,
                                              @PathVariable String individualIri) {
        Optional<ResponseEntity<?>> owl = owlApiOnlyOrWarming(projectId, () -> {
            if (owlApiIndividualQueryService == null) {
                throw new IllegalStateException("OWLAPI individual service unavailable");
            }
            Map<String, Object> details = owlApiIndividualQueryService.details(projectId, individualIri);
            if (fuzzyMembershipQueryService != null && !details.isEmpty()) {
                details.put("fuzzyMemberships", fuzzyMembershipQueryService.forIndividual(projectId, individualIri));
            }
            return ResponseEntity.ok(details);
        });
        if (owl.isPresent()) {
            return owl.get();
        }
        Map<String, Object> details = queryService.getIndividualDetails(projectId, individualIri);
        if (reasonerIndividualAssertionMerger != null) {
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> assertions =
                    (List<Map<String, Object>>) details.getOrDefault("propertyAssertions", List.of());
            details.put("propertyAssertions",
                    reasonerIndividualAssertionMerger.mergeInferred(projectId, individualIri, assertions));
        }
        if (fuzzyMembershipQueryService != null) {
            details.put("fuzzyMemberships", fuzzyMembershipQueryService.forIndividual(projectId, individualIri));
        }
        return ResponseEntity.ok(details);
    }

    @GetMapping("/individual-details/{projectId}")
    public ResponseEntity<?> individualDetailsByParam(@PathVariable String projectId,
                                                      @RequestParam String individualIri) {
        Optional<ResponseEntity<?>> owl = owlApiOnlyOrWarming(projectId, () -> {
            if (owlApiIndividualQueryService == null) {
                throw new IllegalStateException("OWLAPI individual service unavailable");
            }
            Map<String, Object> details = owlApiIndividualQueryService.details(projectId, individualIri);
            if (fuzzyMembershipQueryService != null && !details.isEmpty()) {
                details.put("fuzzyMemberships", fuzzyMembershipQueryService.forIndividual(projectId, individualIri));
            }
            return ResponseEntity.ok(details);
        });
        if (owl.isPresent()) {
            return owl.get();
        }
        Map<String, Object> details = queryService.getIndividualDetails(projectId, individualIri);
        if (reasonerIndividualAssertionMerger != null) {
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> assertions =
                    (List<Map<String, Object>>) details.getOrDefault("propertyAssertions", List.of());
            details.put("propertyAssertions",
                    reasonerIndividualAssertionMerger.mergeInferred(projectId, individualIri, assertions));
        }
        if (fuzzyMembershipQueryService != null) {
            details.put("fuzzyMemberships", fuzzyMembershipQueryService.forIndividual(projectId, individualIri));
        }
        return ResponseEntity.ok(details);
    }

    @GetMapping("/debug/{projectId}")
    public ResponseEntity<?> debug(@PathVariable String projectId) {
        return ResponseEntity.ok(queryService.debugInfo(projectId));
    }

    @GetMapping("/{projectId}/schema")
    public ResponseEntity<?> getOntologySchema(@PathVariable String projectId) {
        Optional<ResponseEntity<?>> owl = owlApiOnlyOrWarming(projectId, () -> {
            if (owlApiMetadataQueryService == null) {
                throw new IllegalStateException("OWLAPI metadata service unavailable");
            }
            return ResponseEntity.ok(owlApiMetadataQueryService.schema(projectId));
        });
        if (owl.isPresent()) {
            return owl.get();
        }
        // Fallback (no OWLAPI fast path applicable): sync then read via SPARQL. This backs the
        // SWRL editor's entity picker, which otherwise misses anything created in roughly the
        // last ~20s on desktop. No-ops on cloud and when already in sync.
        if (projectImportService != null) {
            projectImportService.syncProjectToFuseki(projectId);
        }
        return ResponseEntity.ok(queryService.getOntologySchema(projectId));
    }
}
