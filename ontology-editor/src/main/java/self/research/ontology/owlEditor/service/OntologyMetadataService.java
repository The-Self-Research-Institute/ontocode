package self.research.ontology.owlEditor.service;

import lombok.extern.slf4j.Slf4j;
import org.eclipse.rdf4j.query.BindingSet;
import org.eclipse.rdf4j.query.TupleQueryResult;
import org.eclipse.rdf4j.model.Value;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.semanticweb.owlapi.model.*;
import org.semanticweb.owlapi.model.parameters.Imports;
import self.research.ontology.owlEditor.service.owlapi.OwlApiQuerySupport;

import java.util.*;
import java.util.regex.Pattern;

/**
 * Service for managing ontology-level metadata: annotations, imports, and general class axioms
 */
@Slf4j
@Service
public class OntologyMetadataService {

    static final String PREFIXES = """
        PREFIX rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#>
        PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
        PREFIX owl: <http://www.w3.org/2002/07/owl#>
        PREFIX dc: <http://purl.org/dc/elements/1.1/>
        PREFIX dcterms: <http://purl.org/dc/terms/>
        """;
     
    private static final Pattern AND_SPLIT = Pattern.compile("(?i)(?<!\\s)\\s++and\\s++");
    private static final Pattern OR_SPLIT = Pattern.compile("(?i)(?<!\\s)\\s++or\\s++");

    private final SparqlDatasetService datasetService;
    private final ProjectMetadataService projectMetadataService;
    private final OntologyMutationService mutationService;
    private final GeneralClassAxiomService generalClassAxiomService;
    private final ProjectImportService importService;
    private final ManchesterExpressionService manchesterExpressionService;
    private final StorageManager storageManager;
    private final Map<String, String> ontologyIriCache = new java.util.concurrent.ConcurrentHashMap<>();
    private final OntologyCountQueries countQueries;
    private final OntologyMetrics metrics;
    private final CachedMetadataCounts cachedCounts;
    private final BackgroundCounts backgroundCounts;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private OntologyHistoryService historyService;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    @Lazy
    private DraftTrackingService draftTracking;

    @org.springframework.beans.factory.annotation.Value("${ontocode.desktop.mode:false}")
    private boolean desktopMode;


    public static final Map<String, String> STANDARD_PREFIXES;
    static {
        Map<String, String> defaults = new LinkedHashMap<>();
        defaults.put("owl",   "http://www.w3.org/2002/07/owl#");
        defaults.put("rdf",   "http://www.w3.org/1999/02/22-rdf-syntax-ns#");
        defaults.put("rdfs",  "http://www.w3.org/2000/01/rdf-schema#");
        defaults.put("xsd",   "http://www.w3.org/2001/XMLSchema#");
        defaults.put("dc",    "http://purl.org/dc/elements/1.1/");
        defaults.put("dcterms", "http://purl.org/dc/terms/");
        defaults.put("skos",  "http://www.w3.org/2004/02/skos/core#");
        STANDARD_PREFIXES = java.util.Collections.unmodifiableMap(defaults);
    }

    
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private self.research.ontology.owlEditor.cache.ProjectOntologyCache ontologyCache;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    @org.springframework.context.annotation.Lazy
    private ExactChangeRecorder exactRecorder;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private org.springframework.beans.factory.ObjectProvider<DesktopOwlApiMutationService> desktopProvider;

    private DesktopOwlApiMutationService desktopService() {
        return desktopProvider == null ? null : desktopProvider.getIfAvailable();
    }

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private HealthShapesWriteGuard shapesGuard;

    public OntologyMetadataService(SparqlDatasetService datasetService,
                                   ProjectMetadataService projectMetadataService,
                                   @Lazy OntologyMutationService mutationService,
                                   GeneralClassAxiomService generalClassAxiomService,
                                    @Lazy ProjectImportService importService,
                                   @Lazy ManchesterExpressionService manchesterExpressionService,
                                   StorageManager storageManager) {
        this.datasetService = datasetService;
        this.projectMetadataService = projectMetadataService;
        this.mutationService = mutationService;
        this.generalClassAxiomService = generalClassAxiomService;
         this.importService = importService;
        this.manchesterExpressionService = manchesterExpressionService;
        this.storageManager = storageManager;
        this.countQueries = new OntologyCountQueries(datasetService);
        this.metrics = new OntologyMetrics(datasetService, projectMetadataService, importService,
                manchesterExpressionService, countQueries, this::getOntologyIri,
                (project, user) -> storageManager == null ? 0L : storageManager.getDraftGraphVersion(project, user), this::liveModel);
        this.cachedCounts = CachedMetadataCounts.forService(datasetService, projectMetadataService, importService, storageManager);
        this.backgroundCounts = BackgroundCounts.forService(projectMetadataService, importService);
    }

    /**
     * Get all metadata for an ontology
     * Uses cached metadata from the database if available to avoid expensive GraphDB queries
     */
    public Map<String, Object> getMetadata(String projectId) {
        Map<String, Object> metadata = new HashMap<>();

        // The cached metadata below is shared project-wide and only ever reflects the public
        // graph (computed once after each direct/publish mutation). A drafter's own new
        // classes/properties/individuals only exist in their draft graph, so serving them this
        // cache would show stale, pre-draft counts (e.g. "Classes" badge not incrementing after
        // a draft createClass). Skip the cache for drafters and fall through to the live query
        // path below, which is draft-aware via SparqlDatasetService.execSelect's automatic
        // FROM <draftGraph> injection for the current SparqlQueryContext user.
        String ctxUserId = SparqlQueryContext.getUserId();
        boolean hasDraft = ctxUserId != null && datasetService.hasActiveDraftOverlay(projectId, ctxUserId);

        // 1. Check if cached metadata exists and is valid
        Optional<Map<String, Object>> cachedMetadata = hasDraft
                ? Optional.empty() : projectMetadataService.readMeta(projectId);

        if (cachedMetadata.isPresent() && !cachedMetadata.get().isEmpty()) {
            Map<String, Object> cached = cachedMetadata.get();

            // Reject a "complete" zero-entity cache when triples exist — that was typically a
            // failed/partial SPARQL metrics pass that then stuck the Classes badge at 0 forever.
            boolean hasCounts = cached.containsKey("counts") || cached.containsKey("classCount")
                    || cached.containsKey("cacheComplete");
            if (hasCounts && !isUnreliableZeroCache(cached)) {
            log.info("⚡ Using cached metadata for project {} (fast path, skipping GraphDB queries)", projectId);
            metadata.putAll(cached);

            projectMetadataService.readStatus(projectId).ifPresent(status -> {
                metadata.put("filename", status.filename());
                metadata.put("projectStatus", status.status());
            });

            metadata.putAll(backgroundCounts.collect(projectId,
                    FastPathCounts.tasks(metrics, projectId, cached, liveModel(projectId).isPresent(), datasetService.graphLooksLarge(projectId, FastPathCounts.LARGE_TRIPLES))));

            metrics.overlayLiveDesktopEntityCounts(projectId, metadata, ontologyCache);
            LiveOntologyHeaderOverlay.apply(metadata, projectId, ontologyCache, desktopService());
            return metadata;
            }
            if (hasCounts) {
                log.warn("♻️ Ignoring unreliable zero-count metadata cache for project {} — recomputing", projectId);
            }
        }

        // 2. Cache miss or incomplete - compute from GraphDB (slow path)
        log.info("📊 Computing fresh metadata for project {} (slow path, querying GraphDB)", projectId);
        var live = hasDraft ? java.util.Optional.<org.semanticweb.owlapi.model.OWLOntology>empty() : liveModel(projectId);
        if (importService != null && live.isEmpty()) {
            importService.syncProjectToFuseki(projectId);
        }

        projectMetadataService.readStatus(projectId).ifPresent(status -> {
            metadata.put("filename", status.filename());
            metadata.put("projectStatus", status.status());
        });
        
        metadata.putAll(cachedCounts.get(projectId, "dynamicMetrics", () -> getDynamicMetrics(projectId)));
        
        String ontologyIri = getOntologyIri(projectId);
        metadata.put("ontologyIRI", ontologyIri);
        
        if (ontologyIri != null && live.isEmpty()) {
            String query = PREFIXES + String.format("SELECT ?v WHERE { <%s> owl:versionIRI ?v }", ontologyIri);
            try {
                TupleQueryResult rs = datasetService.execSelect(projectId, query);
                if (rs.hasNext()) {
                    metadata.put("versionIRI", rs.next().getValue("v").stringValue());
                }
            } catch (Exception e) {
                log.error("Error fetching version IRI", e);
            }
        }
        
        metadata.put("prefixes", getPrefixes(projectId));
        metadata.put("annotations", live.isPresent() ? new ArrayList<Map<String, String>>() : getOntologyAnnotations(projectId));
        metadata.put("imports", live.isPresent() ? live.get().importsDeclarations().map(d -> d.getIRI().toString()).collect(java.util.stream.Collectors.toList()) : getOntologyImports(projectId));
        metadata.put("axioms", live.isPresent() ? GeneralClassAxioms.describe(live.get()) : getGeneralClassAxioms(projectId));
        if (!hasDraft) {
            LiveOntologyHeaderOverlay.apply(metadata, projectId, ontologyCache, desktopService());
        }

        // Save to cache for future fast loading — but never from a drafter's request, or their
        // draft-inclusive counts would leak into the shared cache and be served to everyone else.
        // Also never cache a "complete" zero-count payload when the graph has triples: that usually
        // means SPARQL metrics timed out/failed and would permanently pin the Classes badge at 0.
        if (!hasDraft) {
            try {
                if (isUnreliableZeroCache(metadata) || Boolean.TRUE.equals(metadata.get("metricsFailed"))) {
                    log.warn("⏭️ Skipping metadata cache for project {} — metrics look incomplete "
                                    + "(classCount={}, triples={}, metricsFailed={})",
                            projectId,
                            metadata.get("classCount"),
                            metadata.get("tripleCount") != null ? metadata.get("tripleCount") : metadata.get("axiomCount"),
                            metadata.get("metricsFailed"));
                } else {
                    metadata.put("cacheComplete", true);
                    metadata.put("cachedAt", java.time.Instant.now().toString());
                    projectMetadataService.writeMeta(projectId, new HashMap<>(metadata));
                    log.info("💾 Saved metadata to the database cache for project {}", projectId);
                }
            } catch (Exception e) {
                log.warn("Failed to cache metadata for project {}: {}", projectId, e.getMessage());
            }
        }

        return metadata;
    }

    /** True when entity counts are all zero but the graph clearly has triples (or metricsFailed). */
    private static boolean isUnreliableZeroCache(Map<String, Object> meta) {
        if (Boolean.TRUE.equals(meta.get("metricsFailed"))) {
            return true;
        }
        int classCount = toInt(meta.get("classCount"));
        if (classCount == 0 && meta.get("counts") instanceof Map<?, ?> counts) {
            Object classes = counts.get("classes");
            if (classes instanceof Number) {
                classCount = ((Number) classes).intValue();
            }
        }
        int objectPropertyCount = toInt(meta.get("objectPropertyCount"));
        int dataPropertyCount = toInt(meta.get("dataPropertyCount"));
        int individualCount = toInt(meta.get("individualCount"));
        boolean zeroEntities = classCount == 0 && objectPropertyCount == 0
                && dataPropertyCount == 0 && individualCount == 0;
        if (!zeroEntities) {
            return false;
        }
        long triples = 0;
        Object tripleCountObj = meta.get("tripleCount");
        Object axiomCountObj = meta.get("axiomCount");
        if (tripleCountObj instanceof Number) {
            triples = ((Number) tripleCountObj).longValue();
        } else if (axiomCountObj instanceof Number) {
            triples = ((Number) axiomCountObj).longValue();
        }
        return triples > 0;
    }

    private static int toInt(Object value) {
        if (value instanceof Number) {
            return ((Number) value).intValue();
        }
        if (value instanceof String s) {
            try {
                return Integer.parseInt(s);
            } catch (NumberFormatException ignored) {
                return 0;
            }
        }
        return 0;
    }

    /**
     * Get all ontology annotations (dc:title, dc:creator, rdfs:label, rdfs:comment, etc.)
     */
    public List<Map<String, String>> getOntologyAnnotations(String projectId) {
        String ontologyIri = getOntologyIri(projectId);
        if (ontologyIri == null) {
            log.info("No ontology IRI found for project {}, returning empty annotations", projectId);
            return new ArrayList<>();
        }

        String formattedOntologyIri = formatResource(ontologyIri);
        String query = PREFIXES + String.format("""
            SELECT ?property ?value (LANG(?value) as ?lang) (DATATYPE(?value) as ?datatype) WHERE {
              %s ?property ?value .
              FILTER(?property != rdf:type || ?value != owl:Ontology)
              FILTER(?property != owl:imports)
              FILTER(?property != owl:versionIRI)

              # Keep common annotation properties and any other non-owl/rdf internal properties
              FILTER(
                strstarts(str(?property), str(rdfs:)) ||
                strstarts(str(?property), str(dc:)) ||
                strstarts(str(?property), str(dcterms:)) ||
                strstarts(str(?property), str(owl:)) ||
                (!strstarts(str(?property), "http://www.w3.org/1999/02/22-rdf-syntax-ns#") &&
                 !strstarts(str(?property), "http://www.w3.org/2002/07/owl#"))
              )
            }
            """, formattedOntologyIri);

        List<Map<String, String>> annotations = new ArrayList<>();
        try {
            TupleQueryResult rs = datasetService.execSelect(projectId, query);
            while (rs.hasNext()) {
                BindingSet sol = rs.next();
                if (sol.hasBinding("property") && sol.hasBinding("value")) {
                    Map<String, String> ann = new LinkedHashMap<>();
                    String propertyValue = sol.getValue("property").stringValue();
                    ann.put("property", propertyValue);
                    ann.put("propertyIri", propertyValue);
                    Value valueNode = sol.getValue("value");
                    String value = valueNode.isLiteral() ? valueNode.stringValue() : valueNode.toString();
                    ann.put("value", value);
                    
                    if (sol.hasBinding("lang") && !sol.getValue("lang").stringValue().isEmpty()) {
                        ann.put("language", sol.getValue("lang").stringValue());
                    }
                    if (sol.hasBinding("datatype")) {
                        String dt = sol.getValue("datatype").stringValue();
                        if (!dt.equals("http://www.w3.org/2001/XMLSchema#string")) {
                            ann.put("datatype", dt);
                        }
                    }
                    
                    annotations.add(ann);
                }
            }
        } catch (Exception e) {
            log.error("Error fetching ontology annotations for project " + projectId, e);
        }
        return annotations;
    }

    public void addOntologyAnnotation(String projectId, String propertyIri, String value, String language, String datatype) {
        addOntologyAnnotation(projectId, propertyIri, value, language, datatype, false, null, null);
    }

    public void addOntologyAnnotation(String projectId, String propertyIri, String value, String language, String datatype,
                                      boolean draft, String userId, String username) {
        Map<String, Object> record = DraftRecords.annotation(propertyIri, null, null, value, language, datatype);
        HealthShapesWriteGuard.Write shapes = HealthShapesWriteGuard.Write.add(projectId, draft, userId, propertyIri, value);
        DraftRecords.run(draftTracking, draft, projectId, userId, username, DraftRecords.ADD_ANNOTATION, record,
                () -> record.put("iri", HealthShapesWriteGuard.guard(shapesGuard, shapes, () -> writeOntologyAnnotation(
                        projectId, propertyIri, value, language, datatype, draft, userId, username))));
    }

    private String writeOntologyAnnotation(String projectId, String propertyIri, String value, String language,
                                           String datatype, boolean draft, String userId, String username) {
        String ontologyIri = getOntologyIri(projectId, draft, userId);
        String plainIri = ontologyIri;
        if (ontologyIri == null) {
            // If no ontology triple exists, create one using a stable IRI based on project ID
            ontologyIri = "http://ontocode.org/resource/ontology/" + projectId;
            String initUpdate = PREFIXES + String.format("INSERT DATA { <%s> a owl:Ontology . }", ontologyIri);
            mutationService.applyRawUpdateWithHistory(projectId, initUpdate, draft, userId, username);
            if (!draft) {
                ontologyIriCache.put(projectId, ontologyIri);
            }
            plainIri = ontologyIri;
            ontologyIri = "<" + ontologyIri + ">";
        } else {
            // Format the ontology IRI for SPARQL
            ontologyIri = formatResource(ontologyIri);
        }

        String prop = formatResource(propertyIri);
        String literal = formatLiteral(value, language, datatype);

        String update = PREFIXES + String.format("""
            INSERT DATA {
              %s %s %s .
            }
            """, ontologyIri, prop, literal);

        mutationService.applyRawUpdateWithHistory(projectId, update, draft, userId, username);
        return plainIri;
    }

        public void updateOntologyAnnotation(
                        String projectId,
                        String propertyIri,
                        String oldValue,
                        String newValue,
                        String language,
                        String datatype,
                        String originalPropertyIri) {
        updateOntologyAnnotation(projectId, propertyIri, oldValue, newValue, language, datatype, originalPropertyIri,
                false, null, null);
    }

    public void updateOntologyAnnotation(
                    String projectId,
                    String propertyIri,
                    String oldValue,
                    String newValue,
                    String language,
                    String datatype,
                    String originalPropertyIri,
                    boolean draft,
                    String userId,
                    String username) {
        Map<String, Object> record = DraftRecords.annotation(propertyIri, originalPropertyIri, oldValue, newValue,
                language, datatype);
        HealthShapesWriteGuard.Write shapes = HealthShapesWriteGuard.Write.replace(projectId, draft, userId, propertyIri,
                originalPropertyIri, oldValue, newValue);
        DraftRecords.run(draftTracking, draft, projectId, userId, username, DraftRecords.UPDATE_ANNOTATION, record,
                () -> record.put("iri", HealthShapesWriteGuard.guard(shapesGuard, shapes, () -> rewriteOntologyAnnotation(
                        projectId, propertyIri, oldValue, newValue, language, datatype, originalPropertyIri, draft,
                        userId, username))));
    }

    private String rewriteOntologyAnnotation(String projectId, String propertyIri, String oldValue, String newValue,
                                             String language, String datatype, String originalPropertyIri,
                                             boolean draft, String userId, String username) {
        String plainIri = getOntologyIri(projectId, draft, userId);
        if (plainIri == null) {
            throw new RuntimeException("Ontology IRI not found for project " + projectId);
        }
        String ontologyIri = formatResource(plainIri);

                String insertProp = formatResource(propertyIri);
                String deleteProp = formatResource(
                                (originalPropertyIri != null && !originalPropertyIri.isBlank()) ? originalPropertyIri : propertyIri
                );
        String newLiteral = formatLiteral(newValue, language, datatype);
        
        // Use a robust DELETE/INSERT/WHERE that matches by string value if exact match fails
        String update = PREFIXES + String.format("""
            DELETE {
                            %s %s ?old .
            }
            INSERT {
                            %s %s %s .
            }
            WHERE {
                            %s %s ?old .
              FILTER(STR(?old) = "%s")
            }
                        """, ontologyIri, deleteProp,
                                 ontologyIri, insertProp, newLiteral,
                                 ontologyIri, deleteProp, escapeString(oldValue));

        mutationService.applyRawUpdateWithHistory(projectId, update, draft, userId, username);
        return plainIri;
    }

    /**
     * Delete an ontology annotation
     */
    public void deleteOntologyAnnotation(String projectId, String propertyIri, String value, String language) {
        deleteOntologyAnnotation(projectId, propertyIri, value, language, false, null, null);
    }

    public void deleteOntologyAnnotation(String projectId, String propertyIri, String value, String language,
                                         boolean draft, String userId, String username) {
        Map<String, Object> record = DraftRecords.annotation(propertyIri, null, null, value, language, null);
        DraftRecords.run(draftTracking, draft, projectId, userId, username, DraftRecords.DELETE_ANNOTATION, record,
                () -> record.put("iri", removeOntologyAnnotation(projectId, propertyIri, value, language, draft, userId,
                        username)));
    }

    private String removeOntologyAnnotation(String projectId, String propertyIri, String value, String language,
                                            boolean draft, String userId, String username) {
        String plainIri = getOntologyIri(projectId, draft, userId);
        if (plainIri == null) {
            throw new RuntimeException("Ontology IRI not found for project " + projectId);
        }
        String ontologyIri = formatResource(plainIri);

        String prop = formatResource(propertyIri);
        
        String languageTag = language == null ? "" : language.trim().toLowerCase(java.util.Locale.ROOT);
        String update = PREFIXES + String.format("""
            DELETE {
              %s %s ?v .
            }
            WHERE {
              %s %s ?v .
              FILTER(STR(?v) = "%s")
              FILTER(!isLiteral(?v) || LCASE(LANG(?v)) = "%s")
            }
            """, ontologyIri, prop,
                 ontologyIri, prop, escapeString(value), escapeString(languageTag));

        mutationService.applyRawUpdateWithHistory(projectId, update, draft, userId, username);
        return plainIri;
    }

    private String formatLiteral(String value, String language, String datatype) {
        String escaped = escapeString(value);
        if (language != null && !language.isEmpty()) {
            return String.format("\"%s\"@%s", escaped, language);
        } else if (datatype != null && !datatype.isEmpty() && !datatype.equals("xsd:string") && !datatype.endsWith("#string")) {
            if (datatype.startsWith("http")) {
                return String.format("\"%s\"^^<%s>", escaped, datatype);
            } else {
                return String.format("\"%s\"^^%s", escaped, datatype);
            }
        } else {
            return String.format("\"%s\"", escaped);
        }
    }

    /**
     * Get all ontology imports
     */
    public List<String> getOntologyImports(String projectId) {
        String ontologyIri = getOntologyIri(projectId);
        if (ontologyIri == null) {
            log.warn("No ontology IRI found for project {}, returning empty imports", projectId);
            return new ArrayList<>();
        }
        
        String formattedOntologyIri = formatResource(ontologyIri);
        String query = PREFIXES + String.format("""
            SELECT ?import WHERE {
              %s owl:imports ?import .
            }
            """, formattedOntologyIri);
        
        List<String> imports = new ArrayList<>();
        try {
            TupleQueryResult rs = datasetService.execSelect(projectId, query);
            while (rs.hasNext()) {
                BindingSet sol = rs.next();
                if (sol.hasBinding("import")) {
                    String importIri = sol.getValue("import").stringValue();
                    imports.add(importIri);
                    // Log local imports for debugging
                    if (!importIri.startsWith("http://") && !importIri.startsWith("https://")) {
                        log.info("Local import found: {}", importIri);
                    }
                }
            }
            log.info("Retrieved {} imports for project {} (local: {}, remote: {})", 
                imports.size(), projectId,
                imports.stream().filter(i -> !i.startsWith("http://") && !i.startsWith("https://")).count(),
                imports.stream().filter(i -> i.startsWith("http://") || i.startsWith("https://")).count());
        } catch (Exception e) {
            log.error("Error fetching ontology imports for project " + projectId, e);
        }
        return imports;
    }

    /**
     * Transitive import closure for each direct import of the active ontology.
     * Keys are direct import IRIs; values are nested child import trees.
     */
    public Map<String, List<Map<String, Object>>> getImportClosure(String projectId) {
        Map<String, List<String>> importGraph = loadImportGraph(projectId);
        Map<String, List<Map<String, Object>>> closure = new LinkedHashMap<>();
        for (String directImport : getOntologyImports(projectId)) {
            closure.put(directImport, buildImportSubtree(directImport, importGraph, new HashSet<>()));
        }
        return closure;
    }

    private Map<String, List<String>> loadImportGraph(String projectId) {
        String query = PREFIXES + """
            SELECT ?subject ?import WHERE {
              ?subject owl:imports ?import .
            }
            """;
        Map<String, List<String>> graph = new HashMap<>();
        try {
            TupleQueryResult rs = datasetService.execSelect(projectId, query);
            while (rs.hasNext()) {
                BindingSet sol = rs.next();
                if (!sol.hasBinding("subject") || !sol.hasBinding("import")) {
                    continue;
                }
                String subject = sol.getValue("subject").stringValue();
                String importIri = sol.getValue("import").stringValue();
                graph.computeIfAbsent(subject, ignored -> new ArrayList<>()).add(importIri);
            }
        } catch (Exception e) {
            log.error("Error loading import graph for project {}", projectId, e);
        }
        return graph;
    }

    private List<Map<String, Object>> buildImportSubtree(String iri,
                                                         Map<String, List<String>> graph,
                                                         Set<String> visited) {
        if (!visited.add(iri)) {
            return List.of();
        }
        List<Map<String, Object>> nodes = new ArrayList<>();
        for (String childIri : graph.getOrDefault(iri, List.of())) {
            Map<String, Object> node = new LinkedHashMap<>();
            node.put("iri", childIri);
            node.put("children", buildImportSubtree(childIri, graph, new HashSet<>(visited)));
            nodes.add(node);
        }
        return nodes;
    }

    /**
     * Add an ontology import
     */
    public void addOntologyImport(String projectId, String importIri) {
        addOntologyImport(projectId, importIri, false, null, null);
    }

    public void addOntologyImport(String projectId, String importIri, boolean draft, String userId, String username) {
        addOntologyImport(projectId, importIri, draft, userId, username, () -> null);
    }

    public <T> T addOntologyImport(String projectId, String importIri, boolean draft, String userId, String username,
                                   java.util.function.Supplier<T> afterwards) {
        Map<String, Object> record = DraftRecords.ontologyImport(importIri);
        try {
            return DraftRecords.describe(draftTracking, draft, projectId, userId, username, DraftRecords.ADD_IMPORT,
                    record, () -> {
                        record.put("iri", writeOntologyImport(projectId, importIri, draft, userId, username));
                        return afterwards.get();
                    });
        } catch (RuntimeException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private String writeOntologyImport(String projectId, String importIri, boolean draft, String userId, String username) {
        log.info("Adding import '{}' to project {} (draft={})", importIri, projectId, draft);

        String ontologyIri = getOntologyIri(projectId, draft, userId);
        String plainIri = ontologyIri;
        if (ontologyIri == null) {
            // If no ontology triple exists, create one using a stable IRI
            ontologyIri = "http://ontocode.org/resource/ontology/" + projectId;
            String initUpdate = PREFIXES + String.format("INSERT DATA { <%s> a owl:Ontology . }", ontologyIri);
            mutationService.applyRawUpdateWithHistory(projectId, initUpdate, draft, userId, username);
            plainIri = ontologyIri;
            ontologyIri = "<" + ontologyIri + ">";
            log.info("Created new ontology IRI: {}", ontologyIri);
        } else {
            ontologyIri = formatResource(ontologyIri);
        }

        // Handle relative imports (starting with ./ or ../) differently
        // Relative imports should not be wrapped in angle brackets if they don't have a scheme
        String formattedImportIri;
        if (importIri.startsWith("./") || importIri.startsWith("../")) {
            // For relative imports, wrap in angle brackets to make them valid RDF IRIs
            formattedImportIri = "<" + importIri + ">";
            log.info("Relative import detected: {}", importIri);
        } else if (importIri.startsWith("http://") || importIri.startsWith("https://") || 
                   importIri.startsWith("ftp://") || importIri.startsWith("file://")) {
            // Absolute IRIs (URLs or file:// URIs)
            formattedImportIri = "<" + importIri + ">";
            if (importIri.startsWith("file://")) {
                log.info("Local file import (file://) detected: {}", importIri);
            } else {
                log.info("Remote import detected: {}", importIri);
            }
        } else {
            // Bare filenames or other formats - treat as relative
            formattedImportIri = "<./" + importIri + ">";
            log.info("Bare filename detected, converting to relative: {} -> ./{}", importIri, importIri);
        }

        String update = PREFIXES + String.format("""
            INSERT DATA {
              %s owl:imports %s .
            }
            """, ontologyIri, formattedImportIri);

        log.debug("SPARQL Update: {}", update);
        mutationService.applyRawUpdateWithHistory(projectId, update, draft, userId, username);
        log.info("✅ Successfully added import '{}' to project {}", importIri, projectId);
        return plainIri;
    }

    /**
     * Delete an ontology import
     */
    public void deleteOntologyImport(String projectId, String importIri) {
        deleteOntologyImport(projectId, importIri, false, null, null);
    }

    public void deleteOntologyImport(String projectId, String importIri, boolean draft, String userId, String username) {
        Map<String, Object> record = DraftRecords.ontologyImport(importIri);
        DraftRecords.run(draftTracking, draft, projectId, userId, username, DraftRecords.DELETE_IMPORT, record,
                () -> record.put("iri", removeOntologyImport(projectId, importIri, draft, userId, username)));
    }

    private String removeOntologyImport(String projectId, String importIri, boolean draft, String userId, String username) {
        String plainIri = getOntologyIri(projectId, draft, userId);
        if (plainIri == null) {
            throw new RuntimeException("Ontology IRI not found");
        }
        String ontologyIri = formatResource(plainIri);

        // Handle relative imports (starting with ./ or ../) differently
        String formattedImportIri;
        if (importIri.startsWith("./") || importIri.startsWith("../")) {
            formattedImportIri = "<" + importIri + ">";
        } else if (importIri.startsWith("http://") || importIri.startsWith("https://") || 
                   importIri.startsWith("ftp://") || importIri.startsWith("file://")) {
            formattedImportIri = "<" + importIri + ">";
        } else {
            formattedImportIri = "<./" + importIri + ">";
        }

        String update = PREFIXES + String.format("""
            DELETE {
              %s owl:imports %s .
            }
            WHERE {
              %s owl:imports %s .
            }
            """, ontologyIri, formattedImportIri, ontologyIri, formattedImportIri);

        mutationService.applyRawUpdateWithHistory(projectId, update, draft, userId, username);
        return plainIri;
    }

    /**
     * One-time migration: convert legacy {@code ontocode.org/resource/gci} string literals into real OWL GCIs.
     */
    private void migrateLegacyGciStrings(String projectId) {
        String ontologyIri = getOntologyIri(projectId);
        if (ontologyIri == null) return;
        String formattedOntologyIri = formatResource(ontologyIri);
        String query = PREFIXES + String.format("""
            SELECT ?gci WHERE {
              %s <http://ontocode.org/resource/gci> ?gci .
            }
            """, formattedOntologyIri);
        try {
            TupleQueryResult rs = datasetService.execSelect(projectId, query);
            List<String> legacy = new ArrayList<>();
            while (rs.hasNext()) {
                BindingSet sol = rs.next();
                if (sol.hasBinding("gci")) {
                    legacy.add(sol.getValue("gci").stringValue());
                }
            }
            for (String value : legacy) {
                if (!value.contains(" SubClassOf ")) {
                    deleteLegacyGciLiteral(projectId, formattedOntologyIri, value);
                    continue;
                }
                String[] parts = value.split(" SubClassOf ", 2);
                try {
                    addGCI(projectId, parts[0].trim(), parts[1].trim());
                    deleteLegacyGciLiteral(projectId, formattedOntologyIri, value);
                    log.info("Migrated legacy GCI string to real axiom for project {}", projectId);
                } catch (Exception e) {
                    log.warn("Could not migrate legacy GCI '{}': {}", value, e.getMessage());
                }
            }
        } catch (Exception e) {
            log.warn("Legacy GCI migration skipped for {}: {}", projectId, e.getMessage());
        }
    }

    private void deleteLegacyGciLiteral(String projectId, String formattedOntologyIri, String legacyValue) {
        String update = PREFIXES + String.format("""
            DELETE {
              %s <http://ontocode.org/resource/gci> "%s" .
            }
            WHERE {
              %s <http://ontocode.org/resource/gci> "%s" .
            }
            """, formattedOntologyIri, escapeString(legacyValue),
                formattedOntologyIri, escapeString(legacyValue));
        datasetService.execUpdate(projectId, update);
    }

    /**
     * Get all General Class Axioms (GCIs)
     */
    public List<Map<String, Object>> getGeneralClassAxioms(String projectId) {
        migrateLegacyGciStrings(projectId);

        try {
            return GeneralClassAxioms.describe(manchesterExpressionService.loadOntology(projectId));
        } catch (Exception e) {
            log.error("Error fetching general class axioms for project " + projectId, e);
            return new ArrayList<>();
        }
    }

    /**
     * Add a General Class Axiom (GCI) as a real OWL blank-node SubClassOf axiom.
     */
    public void addGCI(String projectId, String subClassExpr, String superClassExpr) {
        addGCI(projectId, subClassExpr, superClassExpr, false, null, null);
    }

    /**
     * Draft-aware variant: when {@code draft} is true, the axiom is written to the user's
     * private draft graph instead of the shared/public ontology.
     */
    public void addGCI(String projectId, String subClassExpr, String superClassExpr, boolean draft, String userId, String username) {
        if (subClassExpr == null || subClassExpr.isBlank()) {
            throw new IllegalArgumentException("GCA sub-class expression is required");
        }
        if (superClassExpr == null || superClassExpr.isBlank()) {
            throw new IllegalArgumentException("GCA super-class is required");
        }
        DraftRecords.run(draftTracking, draft, projectId, userId, username, DraftRecords.ADD_GCI,
                DraftRecords.gci(null, DraftRecords.gciText(subClassExpr, superClassExpr)),
                () -> writeGCI(projectId, subClassExpr, superClassExpr, draft, userId, username));
    }

    public void updateGCI(String projectId, String oldValue, String subClassExpr, String superClassExpr, boolean draft,
                          String userId, String username) {
        DraftRecords.run(draftTracking, draft, projectId, userId, username, DraftRecords.UPDATE_GCI,
                DraftRecords.gci(oldValue, DraftRecords.gciText(subClassExpr, superClassExpr)), () -> {
                    if (oldValue != null) {
                        deleteGCI(projectId, oldValue, draft, userId, username);
                    }
                    addGCI(projectId, subClassExpr, superClassExpr, draft, userId, username);
                });
    }

    private void writeGCI(String projectId, String subClassExpr, String superClassExpr, boolean draft, String userId,
                          String username) {
        try {
            generalClassAxiomService.addGeneralClassAxiom(
                    projectId, subClassExpr.trim(), superClassExpr.trim(), draft, userId, username);
            return;
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            log.debug("Full Manchester GCA parse failed, trying simple named intersection/union: {}", e.getMessage());
        }

        String superIri = resolveClassIri(projectId, superClassExpr.trim());
        if (superIri == null || superIri.isBlank()) {
            throw new IllegalArgumentException("Cannot resolve super-class: " + superClassExpr);
        }

        String sub = subClassExpr.trim();
        OntologyMutationService.MutationOp op;
        String[] andParts = AND_SPLIT.split(sub);
        String[] orParts = OR_SPLIT.split(sub);
        if (andParts.length >= 2) {
            String[] parts = andParts;
            String members = String.join(",", resolveClassIris(projectId, parts));
            op = new OntologyMutationService.MutationOp(
                    "addGCAIntersection", superIri, null, null, null, members,
                    null, null, null, null, null, null, null, null, null);
        } else if (orParts.length >= 2) {
            String[] parts = orParts;
            String members = String.join(",", resolveClassIris(projectId, parts));
            op = new OntologyMutationService.MutationOp(
                    "addGCAUnion", superIri, null, null, null, members,
                    null, null, null, null, null, null, null, null, null);
        } else {
            throw new IllegalArgumentException(
                    "GCA could not be parsed. Use Manchester syntax (e.g. 'A and (p some B) SubClassOf C')");
        }
        applyRecorded(projectId, userId, username, draft, List.of(op));
    }

    private void applyRecorded(String projectId, String userId, String username, boolean draft,
                               List<OntologyMutationService.MutationOp> ops) {
        Runnable apply = () -> {
            if (draft) {
                mutationService.applyDraft(projectId, userId, ops);
            } else {
                mutationService.apply(projectId, ops);
            }
        };
        String changeSetId = null;
        if (exactRecorder != null && historyService != null) {
            changeSetId = exactRecorder.recordGrouped(projectId, draft, userId, username, ops, apply);
        } else {
            apply.run();
            if (historyService != null) {
                changeSetId = historyService.recordGroupedMutations(projectId, userId, username, ops, draft);
            }
        }
        if (draft && historyService != null) {
            DraftRecordScope.link(changeSetId);
        }
    }

    /**
     * Delete a General Class Axiom — supports legacy string literals and real blank-node GCIs.
     */
    public void deleteGCI(String projectId, String gciValue) {
        deleteGCI(projectId, gciValue, false, null, null);
    }

    /**
     * Draft-aware variant: when {@code draft} is true, the deletion is applied to the user's
     * private draft graph instead of the shared/public ontology.
     */
    public void deleteGCI(String projectId, String gciValue, boolean draft, String userId, String username) {
        if (gciValue == null || gciValue.isBlank()) return;
        DraftRecords.run(draftTracking, draft, projectId, userId, username, DraftRecords.DELETE_GCI,
                DraftRecords.gci(null, gciValue), () -> removeGCI(projectId, gciValue, draft, userId, username));
    }

    private void removeGCI(String projectId, String gciValue, boolean draft, String userId, String username) {
        // Legacy custom-predicate string storage
        if (gciValue.contains(" SubClassOf ")) {
            String ontologyIri = getOntologyIri(projectId, draft, userId);
            if (ontologyIri != null) {
                String formattedOntologyIri = formatResource(ontologyIri);
                String legacyValue = gciValue.contains(" SubClassOf ")
                        ? gciValue
                        : gciValue;
                String update = PREFIXES + String.format("""
                    DELETE {
                      %s <http://ontocode.org/resource/gci> "%s" .
                    }
                    WHERE {
                      %s <http://ontocode.org/resource/gci> "%s" .
                    }
                    """, formattedOntologyIri, escapeString(legacyValue),
                        formattedOntologyIri, escapeString(legacyValue));
                mutationService.applyRawUpdateWithHistory(projectId, update, draft, userId, username);
            }
        }

        if (deleteListedGCI(projectId, gciValue, draft, userId, username)) {
            return;
        }

        String blankNodeId = gciValue;
        if (gciValue.contains(" SubClassOf ")) {
            String subPart = gciValue.split(" SubClassOf ", 2)[0].trim();
            if (looksLikeBlankNodeId(subPart)) {
                blankNodeId = subPart;
            }
        }
        if (looksLikeBlankNodeId(blankNodeId)) {
            List<OntologyMutationService.MutationOp> ops = List.of(
                    new OntologyMutationService.MutationOp(
                            "deleteAxiom", blankNodeId, null, null, null, null,
                            null, null, null, null, null, null, null, null, null));
            applyRecorded(projectId, userId, username, draft, ops);
        }
    }

    private boolean deleteListedGCI(String projectId, String gciValue, boolean draft, String userId, String username) {
        try {
            return generalClassAxiomService.deleteGeneralClassAxiom(projectId, gciValue, draft, userId, username);
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalStateException("Could not delete the general class axiom: " + e.getMessage(), e);
        }
    }

    private boolean looksLikeBlankNodeId(String value) {
        if (value == null || value.isBlank()) return false;
        return value.startsWith("_:")
                || value.contains("/genid/")
                || value.contains("/.well-known/genid/");
    }

    private String resolveClassIri(String projectId, String name) {
        if (name == null) return null;
        String trimmed = name.trim();
        if (trimmed.startsWith("http") || trimmed.startsWith("urn:")) return trimmed;
        if (trimmed.contains(":") && !trimmed.contains(" ")) {
            if (trimmed.startsWith("owl:")) {
                return "http://www.w3.org/2002/07/owl#" + trimmed.substring(4);
            }
            if (trimmed.startsWith("rdfs:")) {
                return "http://www.w3.org/2000/01/rdf-schema#" + trimmed.substring(5);
            }
        }
        String escaped = trimmed.replace("\"", "\\\"");
        String query = PREFIXES + """
            SELECT ?iri WHERE {
              { ?iri rdfs:label "%s" }
              UNION
              { ?iri rdfs:label ?lbl . FILTER(LCASE(STR(?lbl)) = LCASE("%s")) }
            } LIMIT 1
            """.formatted(escaped, escaped);
        try {
            TupleQueryResult result = datasetService.execSelect(projectId, query);
            if (result.hasNext()) {
                return result.next().getValue("iri").stringValue();
            }
        } catch (Exception e) {
            log.warn("Failed to resolve class '{}': {}", trimmed, e.getMessage());
        }
        return trimmed;
    }

    private List<String> resolveClassIris(String projectId, String[] parts) {
        List<String> iris = new ArrayList<>();
        for (String part : parts) {
            if (part == null || part.isBlank()) continue;
            iris.add(resolveClassIri(projectId, part.trim()));
        }
        return iris;
    }

    /**
     * Update ontology IRI and version IRI
     */
    public void updateOntologyIRIs(String projectId, String newOntologyIri, String newVersionIri) {
        updateOntologyIRIs(projectId, newOntologyIri, newVersionIri, false, null, null);
    }

    public void updateOntologyIRIs(String projectId, String newOntologyIri, String newVersionIri,
                                   boolean draft, String userId, String username) {
        String oldOntologyIri = getOntologyIri(projectId, draft, userId);
        if (!draft || draftTracking == null) {
            moveOntologyIri(projectId, oldOntologyIri, newOntologyIri, newVersionIri, draft, userId, username);
            return;
        }
        String newVersion = newVersionIri == null || newVersionIri.isEmpty() ? null : newVersionIri;
        Map<String, Object> record = DraftRecords.ontologyIri(oldOntologyIri, newOntologyIri,
                versionIri(projectId, oldOntologyIri, userId), newVersion);
        DraftRecords.run(draftTracking, true, projectId, userId, username, DraftRecords.ONTOLOGY_IRI, record,
                () -> moveOntologyIri(projectId, oldOntologyIri, newOntologyIri, newVersionIri, true, userId, username));
    }

    private String versionIri(String projectId, String ontologyIri, String userId) {
        if (ontologyIri == null) {
            return null;
        }
        String previousUser = SparqlQueryContext.getUserId();
        boolean previousWantsDraft = SparqlQueryContext.wantsDraft();
        SparqlQueryContext.setUserId(userId);
        SparqlQueryContext.setWantsDraft(true);
        try (TupleQueryResult rs = datasetService.execSelect(projectId,
                PREFIXES + "SELECT ?v WHERE { " + formatResource(ontologyIri) + " owl:versionIRI ?v } LIMIT 1")) {
            return rs.hasNext() ? rs.next().getValue("v").stringValue() : null;
        } catch (Exception e) {
            log.debug("Could not read the draft version IRI for project {}: {}", projectId, e.getMessage());
            return null;
        } finally {
            SparqlQueryContext.setUserId(previousUser);
            SparqlQueryContext.setWantsDraft(previousWantsDraft);
        }
    }

    private void moveOntologyIri(String projectId, String oldOntologyIri, String newOntologyIri, String newVersionIri,
                                 boolean draft, String userId, String username) {
        String formattedOld = oldOntologyIri != null ? formatResource(oldOntologyIri) : null;
        String formattedNew = formatResource(newOntologyIri);

        StringBuilder update = new StringBuilder(PREFIXES);
        if (formattedOld != null) {
            // Move ALL triples from the old IRI to the new IRI (preserves annotations, imports, etc.)
            update.append("DELETE { ").append(formattedOld).append(" ?p ?o } ");
            update.append("INSERT { ").append(formattedNew).append(" ?p ?o } ");
            update.append("WHERE  { ").append(formattedOld).append(" ?p ?o } ;");
        }
        // Ensure the new IRI is declared as owl:Ontology (in case old IRI had no triples)
        update.append("\nINSERT DATA { ").append(formattedNew).append(" a owl:Ontology . } ;");
        update.append("\nDELETE { ").append(formattedNew).append(" owl:versionIRI ?v } ");
        update.append("WHERE  { ").append(formattedNew).append(" owl:versionIRI ?v }");
        if (newVersionIri != null && !newVersionIri.isEmpty()) {
            update.append(" ;\nINSERT DATA { ").append(formattedNew).append(" owl:versionIRI <").append(newVersionIri).append("> . }");
        }

        mutationService.applyRawUpdateWithHistory(projectId, update.toString(), draft, userId, username);

        // The IRI cache and shared database metadata reflect the PUBLIC graph only — a draft
        // IRI change must not leak into what other users (or this user's public view) see.
        if (!draft) {
            ontologyIriCache.put(projectId, newOntologyIri);
            projectMetadataService.readMeta(projectId).ifPresent(cached -> {
                Map<String, Object> meta = new HashMap<>(cached);
                meta.put("ontologyIRI", newOntologyIri);
                if (newVersionIri != null && !newVersionIri.isEmpty()) {
                    meta.put("versionIRI", newVersionIri);
                } else {
                    meta.remove("versionIRI");
                }
                projectMetadataService.writeMeta(projectId, meta);
            });
        }
    }

    @org.springframework.context.event.EventListener
    public void onMainGraphChanged(MainGraphRevisionService.MainGraphChanged event) {
        ontologyIriCache.remove(event.projectId()); cachedCounts.invalidate(event.projectId()); backgroundCounts.invalidate(event.projectId());
    }

    private java.util.Optional<org.semanticweb.owlapi.model.OWLOntology> liveModel(String projectId) {
        DesktopOwlApiMutationService desktopOwlApi = desktopService();
        boolean live = desktopOwlApi != null && ontologyCache != null && desktopOwlApi.isAuthoritative(projectId);
        return live ? ontologyCache.get(projectId).map(entry -> entry.ontology()) : java.util.Optional.empty();
    }

    private String[] liveOntologyIds(String projectId) {
        return liveModel(projectId).map(ontology -> {
            var id = ontology.getOntologyID();
            return new String[] {id.getOntologyIRI().map(Object::toString).orElse(null), id.getVersionIRI().map(Object::toString).orElse(null)};
        }).orElse(null);
    }

    public void refreshOntologyMetadata(String projectId) {
        ontologyIriCache.remove(projectId);
        String[] live = liveOntologyIds(projectId);
        String iri = live != null ? live[0] : getOntologyIri(projectId);
        String version = live != null ? live[1] : null;
        if (live == null && iri != null) {
            try (TupleQueryResult rs = datasetService.execSelect(projectId,
                    PREFIXES + "SELECT ?v WHERE { " + formatResource(iri) + " owl:versionIRI ?v } LIMIT 1")) {
                version = rs.hasNext() ? rs.next().getValue("v").stringValue() : null;
            }
        }
        final String currentIri = iri;
        final String currentVersion = version;
        projectMetadataService.readMeta(projectId).ifPresent(cached -> {
            Map<String, Object> meta = new HashMap<>(cached);
            putOrRemove(meta, "ontologyIRI", currentIri);
            putOrRemove(meta, "versionIRI", currentVersion);
            projectMetadataService.writeMeta(projectId, meta);
        });
    }

    private static void putOrRemove(Map<String, Object> meta, String key, String value) {
        if (value == null) {
            meta.remove(key);
        } else {
            meta.put(key, value);
        }
    }

    public Map<String, Object> getDynamicMetrics(String projectId) {
        return metrics.getDynamicMetrics(projectId);
    }

    private static String stripTrailingColon(String prefix) {
        return prefix != null && prefix.endsWith(":") ? prefix.substring(0, prefix.length() - 1) : prefix;
    }

    /**
     * Get all prefixes
     */
    public List<Map<String, String>> getPrefixes(String projectId) {
        String ctxUserId = SparqlQueryContext.getUserId();
        boolean hasDraft = ctxUserId != null && datasetService.hasActiveDraftOverlay(projectId, ctxUserId);

        Map<String, String> prefixMap = new HashMap<>();

        // 1. Try to get from the database metadata
        boolean hasCachedPrefixes = false;
        Optional<Map<String, Object>> meta = projectMetadataService.readMeta(projectId);
        if (meta.isPresent() && meta.get().containsKey("prefixes")) {
            Object prefixesObj = meta.get().get("prefixes");
            if (prefixesObj instanceof Map) {
                Map<?, ?> rawMap = (Map<?, ?>) prefixesObj;
                for (Map.Entry<?, ?> entry : rawMap.entrySet()) {
                    prefixMap.put(stripTrailingColon(entry.getKey().toString()), entry.getValue().toString());
                }
                hasCachedPrefixes = !prefixMap.isEmpty();
            } else if (prefixesObj instanceof List) {
                // Handle list of objects format: [{prefix: "...", namespace: "..."}, ...]
                List<?> list = (List<?>) prefixesObj;
                for (Object item : list) {
                    if (item instanceof Map) {
                        Map<?, ?> map = (Map<?, ?>) item;
                        Object p = map.get("prefix");
                        Object n = map.get("namespace");
                        if (p != null && n != null) {
                            prefixMap.put(stripTrailingColon(p.toString()), n.toString());
                        }
                    }
                }
                hasCachedPrefixes = !prefixMap.isEmpty();
            }
        }

        // 2. Only query GraphDB if the database has no cached prefixes.
        //    All prefix mutations (add/update/delete) already update database,
        //    so cached prefixes are always in sync. Skipping the expensive
        //    SPARQL namespace-usage query avoids running it twice during import.
        if (!hasCachedPrefixes) {
            Map<String, String> live = hasDraft ? Map.of() : LivePrefixes.of(ontologyCache, desktopService(), projectId);
            prefixMap.putAll(live);
            if (live.isEmpty()) {
                log.debug("No cached prefixes in the database, querying GraphDB for project {}", projectId);
                // Same reasoning as getMetadata(): only sync on the actual SPARQL fallback.
                if (importService != null) {
                    importService.syncProjectToFuseki(projectId);
                }
                datasetService.getPrefixes(projectId)
                        .forEach((p, ns) -> prefixMap.put(stripTrailingColon(p), ns));
            }
        } else {
            log.debug("Using cached prefixes from the database for project {} ({} entries)", projectId, prefixMap.size());
        }

        if (hasDraft) {
            prefixMap.putAll(datasetService.readProjectPrefixes(projectId, true, ctxUserId));
        }

        // Always include the standard OWL/RDF/RDFS/XSD prefixes .
        // User-defined prefixes take precedence; we only add a standard one if not already present.
        STANDARD_PREFIXES.forEach(prefixMap::putIfAbsent);

        // Convert to list of objects for frontend compatibility
        List<Map<String, String>> result = new ArrayList<>();
        for (Map.Entry<String, String> entry : prefixMap.entrySet()) {
            Map<String, String> p = new LinkedHashMap<>();
            p.put("prefix", entry.getKey());
            p.put("namespace", entry.getValue());
            result.add(p);
        }

        // Sort by prefix name
        result.sort(Comparator.comparing(m -> m.get("prefix")));

        return result;
    }

    /**
     * Update or add a prefix
     */
    public void updatePrefix(String projectId, String prefix, String iri, String oldPrefix) {
        updatePrefix(projectId, prefix, iri, oldPrefix, false, null);
    }

    public void updatePrefix(String projectId, String prefix, String iri, String oldPrefix,
                             boolean draft, String userId) {
        updatePrefix(projectId, prefix, iri, oldPrefix, draft, userId, userId, null);
    }

    public void updatePrefix(String projectId, String prefix, String iri, String oldPrefix,
                             boolean draft, String userId, String actorId, String actorName) {
        if (draft) {
            boolean changed = oldPrefix != null && !oldPrefix.isBlank();
            String draftPrevious = datasetService.readProjectPrefixes(projectId, true, userId).get(changed ? oldPrefix : prefix);
            boolean renamedInDraft = changed && !oldPrefix.equals(prefix);
            String draftType = changed || draftPrevious != null ? "prefixModified" : "prefixAdded";
            Runnable write = () -> {
                datasetService.updateDraftPrefix(projectId, userId, prefix, iri, oldPrefix);
                storageManager.bumpDraftGraphVersion(projectId, userId);
                recordPrefixHistory(projectId, actorId, actorName, true, draftType, prefix, renamedInDraft ? oldPrefix : null,
                        draftPrevious, iri);
            };
            if (!renamedInDraft && iri != null && iri.equals(draftPrevious)) {
                write.run();
            } else {
                DraftRecords.run(draftTracking, true, projectId, userId, actorName, DraftRecords.prefixOperation(draftType),
                        DraftRecords.prefix(prefix, renamedInDraft ? oldPrefix : null, draftPrevious, iri), write);
            }
            return;
        }
        // 1. Update in the database
        Optional<Map<String, Object>> metaOpt = projectMetadataService.readMeta(projectId);
        Map<String, Object> meta = metaOpt.orElse(new HashMap<>());
        
        Map<String, String> prefixes = new HashMap<>();
        Object existingPrefixes = meta.get("prefixes");
        if (existingPrefixes instanceof Map) {
            Map<?, ?> rawMap = (Map<?, ?>) existingPrefixes;
            for (Map.Entry<?, ?> entry : rawMap.entrySet()) {
                prefixes.put(stripTrailingColon(entry.getKey().toString()), entry.getValue().toString());
            }
        } else if (existingPrefixes instanceof List) {
            List<?> list = (List<?>) existingPrefixes;
            for (Object item : list) {
                if (item instanceof Map) {
                    Map<?, ?> map = (Map<?, ?>) item;
                    Object p = map.get("prefix");
                    Object n = map.get("namespace");
                    if (p != null && n != null) {
                        prefixes.put(stripTrailingColon(p.toString()), n.toString());
                    }
                }
            }
        }

        // If the database prefixes are empty, try to pull from GraphDB first to avoid wiping them
        if (prefixes.isEmpty()) {
            log.info("database prefixes empty for project {}, pulling from GraphDB before update", projectId);
            datasetService.getPrefixes(projectId).forEach((p, ns) -> prefixes.put(stripTrailingColon(p), ns));
        }
        
        boolean renamed = oldPrefix != null && !oldPrefix.isBlank() && !oldPrefix.equals(prefix);
        String previousNamespace = prefixes.get(renamed ? oldPrefix : prefix);

        // If we are renaming a prefix, remove the old one
        if (oldPrefix != null && !oldPrefix.equals(prefix)) {
            prefixes.remove(oldPrefix);
        }
        
        prefixes.put(prefix, iri);
        meta.put("prefixes", prefixes);
        meta.put("prefixCount", prefixes.size());
        projectMetadataService.writeMeta(projectId, meta);
        storageManager.clearCodeViewCache(projectId);

        if (renamed || previousNamespace == null) {
            recordPrefixHistory(projectId, actorId, actorName, false, renamed ? "prefixModified" : "prefixAdded",
                    prefix, renamed ? oldPrefix : null, previousNamespace, iri);
        } else if (!previousNamespace.equals(iri)) {
            recordPrefixHistory(projectId, actorId, actorName, false, "prefixModified",
                    prefix, null, previousNamespace, iri);
        }
    }

    private void recordPrefixHistory(String projectId, String actorId, String actorName, boolean draft,
                                     String opType, String prefix, String oldPrefix, String oldNamespace,
                                     String newNamespace) {
        if (historyService == null || PrefixRollbackActions.historySuppressed()) {
            return;
        }
        try {
            ChangeOrigin origin = ChangeOrigin.manual();
            historyService.recordEdit(projectId, CodeViewHistoryRecorder.effectiveUserId(actorId, desktopMode),
                    CodeViewHistoryRecorder.effectiveUsername(actorName), opType, null, prefix, oldNamespace,
                    newNamespace, describePrefixEdit(opType, prefix, oldPrefix, oldNamespace, newNamespace),
                    oldPrefix, null, draft, origin);
            if (draft) {
                DraftRecordScope.link(origin.changeSetId());
            }
        } catch (Exception e) {
            log.warn("[Prefix] Could not record the prefix change in the history for project {}: {}",
                    projectId, e.getMessage());
        }
    }

    static String describePrefixEdit(String opType, String prefix, String oldPrefix, String oldNamespace,
                                     String newNamespace) {
        return switch (opType) {
            case "prefixAdded" -> "added " + prefix + ": <" + newNamespace + ">";
            case "prefixDeleted" -> "removed " + prefix;
            default -> {
                if (oldPrefix != null && !oldPrefix.isBlank() && !oldPrefix.equals(prefix)) {
                    yield "renamed " + oldPrefix + " to " + prefix + ": <" + newNamespace + ">";
                }
                yield oldNamespace != null
                        ? "changed " + prefix + " from <" + oldNamespace + "> to <" + newNamespace + ">"
                        : "changed " + prefix + " to <" + newNamespace + ">";
            }
        };
    }

    /**
     * Delete a prefix
     */
    public void deletePrefix(String projectId, String prefix) {
        deletePrefix(projectId, prefix, false, null);
    }

    public void deletePrefix(String projectId, String prefix, boolean draft, String userId) {
        deletePrefix(projectId, prefix, draft, userId, userId, null);
    }

    public void deletePrefix(String projectId, String prefix, boolean draft, String userId,
                             String actorId, String actorName) {
        if (draft) {
            String draftRemoved = datasetService.readProjectPrefixes(projectId, true, userId).get(prefix);
            Runnable write = () -> {
                datasetService.deleteDraftPrefix(projectId, userId, prefix);
                storageManager.bumpDraftGraphVersion(projectId, userId);
                recordPrefixHistory(projectId, actorId, actorName, true, "prefixDeleted", prefix, null, draftRemoved, null);
            };
            if (draftRemoved == null) {
                write.run();
            } else {
                DraftRecords.run(draftTracking, true, projectId, userId, actorName, DraftRecords.DELETE_PREFIX,
                        DraftRecords.prefix(prefix, null, draftRemoved, null), write);
            }
            return;
        }
        // 1. Update in the database
        Optional<Map<String, Object>> metaOpt = projectMetadataService.readMeta(projectId);
        if (metaOpt.isPresent()) {
            Map<String, Object> meta = metaOpt.get();
            Map<String, String> prefixes = new HashMap<>();
            Object existingPrefixes = meta.get("prefixes");
            if (existingPrefixes instanceof Map) {
                Map<?, ?> rawMap = (Map<?, ?>) existingPrefixes;
                for (Map.Entry<?, ?> entry : rawMap.entrySet()) {
                    prefixes.put(stripTrailingColon(entry.getKey().toString()), entry.getValue().toString());
                }
            } else if (existingPrefixes instanceof List) {
                List<?> list = (List<?>) existingPrefixes;
                for (Object item : list) {
                    if (item instanceof Map) {
                        Map<?, ?> map = (Map<?, ?>) item;
                        Object p = map.get("prefix");
                        Object n = map.get("namespace");
                        if (p != null && n != null) {
                            prefixes.put(stripTrailingColon(p.toString()), n.toString());
                        }
                    }
                }
            }

            if (prefixes.containsKey(prefix)) {
                String removedNamespace = prefixes.remove(prefix);
                meta.put("prefixes", prefixes);
                meta.put("prefixCount", prefixes.size());
                projectMetadataService.writeMeta(projectId, meta);
                storageManager.clearCodeViewCache(projectId);
                recordPrefixHistory(projectId, actorId, actorName, false, "prefixDeleted", prefix, null,
                        removedNamespace, null);
            }
        }
    }

    /**
     * Get the ontology IRI for a project
     */
    public String currentOntologyIri(String projectId, boolean draft, String userId) {
        return getOntologyIri(projectId, draft, userId);
    }

    private String getOntologyIri(String projectId, boolean draft, String userId) {
        String previousUser = SparqlQueryContext.getUserId();
        boolean previousWantsDraft = SparqlQueryContext.wantsDraft();
        SparqlQueryContext.setUserId(draft ? userId : previousUser);
        SparqlQueryContext.setWantsDraft(draft);
        try {
            return resolveOntologyIri(projectId, !draft);
        } finally {
            SparqlQueryContext.setUserId(previousUser);
            SparqlQueryContext.setWantsDraft(previousWantsDraft);
        }
    }

    private String getOntologyIri(String projectId) {
        return resolveOntologyIri(projectId, !SparqlQueryContext.wantsDraft());
    }

    private void rememberOntologyIri(String projectId, String iri, boolean useCache) {
        if (useCache) {
            ontologyIriCache.put(projectId, iri);
        }
    }

    private String resolveOntologyIri(String projectId, boolean useCache) {
        if (useCache) {
            String[] live = liveOntologyIds(projectId);
            if (live != null && live[0] != null) {
                ontologyIriCache.put(projectId, live[0]);
                return live[0];
            }
        }
        // 1. Check cache
        if (useCache && ontologyIriCache.containsKey(projectId)) {
            return ontologyIriCache.get(projectId);
        }

        String declaredHeader = """
                SELECT ?ont WHERE {
                  ?ont a owl:Ontology .
                  BIND(EXISTS {
                    ?source owl:imports ?target .
                    FILTER(?source != ?ont && (?target = ?ont || EXISTS { ?ont owl:versionIRI ?target }))
                  } AS ?imported)
                  BIND(EXISTS { ?ont owl:imports ?dependency } AS ?hasImports)
                } ORDER BY ?imported DESC(?hasImports) DESC(isIRI(?ont)) STR(?ont) LIMIT 1
                """;
        String importingHeader = "SELECT ?ont WHERE { ?ont owl:imports ?any . FILTER(isIRI(?ont)) } LIMIT 1";
        String metadataHeader = """
                SELECT ?ont WHERE { 
                  ?ont ?p ?o . 
                  FILTER(?p IN (rdfs:label, rdfs:comment, dc:title, dc:creator, owl:versionInfo)) 
                  # Ensure it's an IRI and not a class/property (heuristic)
                  FILTER(isIRI(?ont))
                  FILTER(!EXISTS { ?ont a owl:Class } && !EXISTS { ?ont a owl:ObjectProperty })
                } LIMIT 1
                """;
        try {
            for (String query : List.of(declaredHeader, importingHeader, metadataHeader)) {
                try (TupleQueryResult rows = datasetService.execSelect(projectId, PREFIXES + query)) {
                    if (rows.hasNext()) {
                        var ontologyIri = rows.next().getValue("ont");
                        if (ontologyIri == null || !ontologyIri.isIRI()) return null;
                        String iri = ontologyIri.stringValue();
                        rememberOntologyIri(projectId, iri, useCache);
                        return iri;
                    }
                }
            }
        } catch (Exception e) {
            log.error("Error fetching ontology IRI for project " + projectId, e);
        }
        return null;
    }

    static String formatResource(String iri) {
        if (iri == null) return null;
        if (iri.startsWith("<")) return iri;
        if (iri.startsWith("_:")) return iri;
        // A genuine SPARQL prefixed name (owl:Class, rdfs:label) has no ':', '/', or '#' after the colon.
        // Full URIs with non-http schemes (urn:, file:, urn:uuid:) must be wrapped in < >.
        int colonIdx = iri.indexOf(':');
        if (colonIdx > 0) {
            String localPart = iri.substring(colonIdx + 1);
            if (!localPart.contains(":") && !localPart.contains("/") && !localPart.contains("#")) {
                return iri; // genuine CURIE like owl:Class
            }
        }
        return "<" + iri + ">";
    }

    private String escapeString(String s) {
        if (s == null) return "";
        return s.replace("\\", "\\\\")
                .replace("\"", "\\\"")
                .replace("'", "\\'")
                .replace("\n", "\\n")
                .replace("\r", "\\r");
    }
}
