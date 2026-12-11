package self.research.ontology.owlEditor.service;

import self.research.ontology.owlEditor.util.StandardVocabulary;
import self.research.ontology.owlEditor.util.OWLFormatConverter;
import org.semanticweb.owlapi.formats.RDFXMLDocumentFormat;
import self.research.ontology.owlEditor.util.SharedFileDocumentSource;
import org.semanticweb.owlapi.io.StringDocumentSource;
import org.semanticweb.owlapi.model.*;
import org.semanticweb.owlapi.util.OWLEntityRenamer;
import org.semanticweb.owlapi.vocab.OWLRDFVocabulary;
import self.research.ontology.owlEditor.service.delta.ExactDelta;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.core.io.FileSystemResource;
import org.springframework.http.*;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestTemplate;
import self.research.ontology.common.admission.WorkKind;
import self.research.ontology.common.disk.DiskSpaceGate;
import self.research.ontology.owlEditor.model.merge.*;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;
import java.util.stream.Collectors;

/**
 * Service for merging ontologies .
 * Supports:
 * - Simple merge (union of ontologies)
 * - Conflict detection (duplicate classes, properties, different definitions)
 * - Conflict resolution strategies
 * - Semantic alignment and mapping
 */
@Service
public class OntologyMergeService {

    private static final Logger log = LoggerFactory.getLogger(OntologyMergeService.class);

    public static final String MERGE_OPERATION = "ontologyMerge";
    public static final String MERGE_CHECKPOINT_OPERATION = "ontologyMergeCheckpoint";
    public static final String MERGE_IRI_PREFIX = "urn:ontocode:merge:";
    static final int MAX_LISTED_COPIES = 1000;

    private final SparqlDatasetService datasetService;
    private final ProjectImportService importService;
    private final StorageManager storageManager;
    private final ProjectMetadataService metadataService;
    private final OntologyHistoryService historyService;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private MergeLiveSource liveSource;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    HeavyWorkAdmission admission;

    DiskSpaceGate diskGate = DiskSpaceGate.defaults();

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    @org.springframework.context.annotation.Lazy
    private DraftMergeApplier draftApplier;

    @Value("${auth.service.url:http://localhost:8086}")
    private String authServiceUrl;

    @Value("${ontocode.demo.max-triples:0}")
    private int demoMaxTriples;

    private final RestTemplate restTemplate = new RestTemplate();

    private final Map<OWLOntology, OWLOntologyID> headers = Collections.synchronizedMap(new WeakHashMap<>());

    public OntologyMergeService(SparqlDatasetService datasetService,
                               ProjectImportService importService,
                               StorageManager storageManager,
                               ProjectMetadataService metadataService,
                               OntologyHistoryService historyService) {
        this.datasetService = datasetService;
        this.importService = importService;
        this.storageManager = storageManager;
        this.metadataService = metadataService;
        this.historyService = historyService;
    }

    /**
     * Analyze two ontologies for potential conflicts before merging
     */
    public MergeAnalysisResult analyzeOntologies(String sourceProjectId, Path sourceFile,
                                                  String targetProjectId) throws OWLOntologyCreationException {
        return analyzeOntologies(sourceProjectId, sourceFile, targetProjectId, null);
    }

    public MergeAnalysisResult analyzeOntologies(String sourceProjectId, Path sourceFile,
                                                  String targetProjectId,
                                                  String targetFileName) throws OWLOntologyCreationException {
        return analyzeOntologies(sourceProjectId, sourceFile, targetProjectId, targetFileName, null);
    }

    public MergeAnalysisResult analyzeOntologies(String sourceProjectId, Path sourceFile,
                                                  String targetProjectId,
                                                  String targetFileName,
                                                  String draftUserId) throws OWLOntologyCreationException {
        try (HeavyWorkAdmission.Hold hold = admitMerge(draftUserId, sourceFile, targetProjectId, targetFileName)) {
            return analyzeAdmitted(sourceFile, targetProjectId, targetFileName, draftUserId);
        }
    }

    private MergeAnalysisResult analyzeAdmitted(Path sourceFile, String targetProjectId, String targetFileName,
                                                String draftUserId) throws OWLOntologyCreationException {
        log.info("[MERGE] Analyzing ontologies for conflicts");
        log.info("[MERGE] Source: {}, Target project: {}", sourceFile, targetProjectId);

        OWLOntologyManager manager = OWLFormatConverter.createManagerWithSilentImports();
        
        // Configure to ignore missing imports (don't try to download from web)
        OWLOntologyLoaderConfiguration config = new OWLOntologyLoaderConfiguration()
            .setMissingImportHandlingStrategy(MissingImportHandlingStrategy.SILENT);
        
        // Load source ontology from file without resolving imports
        OWLOntology loadedSourceOntology = manager.loadOntologyFromOntologyDocument(
            SharedFileDocumentSource.of(sourceFile),
            config
        );
        OWLOntology sourceOntology = cloneAsAnonymousOntology(manager, loadedSourceOntology);
        manager.removeOntology(loadedSourceOntology);
        
        Path targetFile;
        try {
            targetFile = resolveTargetOntologyFile(targetProjectId, targetFileName);
        } catch (Exception e) {
            throw new OWLOntologyCreationException(e.getMessage(), e);
        }
        OWLOntology targetOntology = loadTarget(manager, config, targetProjectId, targetFile, draftUserId).ontology();

        MergeAnalysisResult result = new MergeAnalysisResult();

        // Pre-build annotation assertion indexes (IRI → Set<axiom>) in ONE pass
        // so conflict detection never re-scans all annotations per entity.
        Map<IRI, Set<OWLAnnotationAssertionAxiom>> sourceAnnotIndex = buildAnnotationIndex(sourceOntology);
        Map<IRI, Set<OWLAnnotationAssertionAxiom>> targetAnnotIndex = buildAnnotationIndex(targetOntology);

        // Pre-build label index from source (IRI → label) in ONE pass
        Map<IRI, String> sourceLabelIndex = buildLabelIndex(sourceOntology);
        
        detectEntityConflicts(sourceOntology, targetOntology, sourceAnnotIndex, targetAnnotIndex, result);
        detectAxiomConflicts(sourceOntology, targetOntology, result);
        
        // Calculate statistics
        result.setSourceClassCount((int) sourceOntology.getClassesInSignature().stream().filter(c -> !c.isBuiltIn()).count());
        result.setSourcePropertyCount((int) sourceOntology.getObjectPropertiesInSignature().size() + 
                                      (int) sourceOntology.getDataPropertiesInSignature().size());
        result.setTargetClassCount((int) targetOntology.getClassesInSignature().stream().filter(c -> !c.isBuiltIn()).count());
        result.setTargetPropertyCount((int) targetOntology.getObjectPropertiesInSignature().size() + 
                                      (int) targetOntology.getDataPropertiesInSignature().size());
        result.setSourceIndividualCount((int) sourceOntology.getIndividualsInSignature().size());
        result.setTargetIndividualCount((int) targetOntology.getIndividualsInSignature().size());

        // Compute source-vs-target differences so UI can show what will be added from source.
        Set<String> sourceClassIris = sourceOntology.getClassesInSignature().stream()
            .filter(c -> !c.isBuiltIn())
            .map(c -> c.getIRI().toString())
            .collect(Collectors.toSet());
        Set<String> targetClassIris = targetOntology.getClassesInSignature().stream()
            .filter(c -> !c.isBuiltIn())
            .map(c -> c.getIRI().toString())
            .collect(Collectors.toSet());
        Set<String> sourceOnlyClasses = new HashSet<>(sourceClassIris);
        sourceOnlyClasses.removeAll(targetClassIris);
        Set<String> targetOnlyClasses = new HashSet<>(targetClassIris);
        targetOnlyClasses.removeAll(sourceClassIris);
        result.setSourceOnlyClassCount(sourceOnlyClasses.size());
        result.setTargetOnlyClassCount(targetOnlyClasses.size());
        result.setSourceOnlyClasses(sourceOnlyClasses.stream().sorted().limit(100).collect(Collectors.toList()));
        Map<String, String> sourceOnlyClassLabels = new HashMap<>();
        sourceOnlyClasses.forEach(iri -> sourceOnlyClassLabels.put(iri, lookupLabel(sourceLabelIndex, IRI.create(iri))));
        result.setSourceOnlyClassLabels(sourceOnlyClassLabels);

        Set<String> sourcePropertyIris = new HashSet<>();
        sourceOntology.getObjectPropertiesInSignature().forEach(p -> sourcePropertyIris.add(p.getIRI().toString()));
        sourceOntology.getDataPropertiesInSignature().forEach(p -> sourcePropertyIris.add(p.getIRI().toString()));
        Set<String> targetPropertyIris = new HashSet<>();
        targetOntology.getObjectPropertiesInSignature().forEach(p -> targetPropertyIris.add(p.getIRI().toString()));
        targetOntology.getDataPropertiesInSignature().forEach(p -> targetPropertyIris.add(p.getIRI().toString()));
        Set<String> sourceOnlyProperties = new HashSet<>(sourcePropertyIris);
        sourceOnlyProperties.removeAll(targetPropertyIris);
        Set<String> targetOnlyProperties = new HashSet<>(targetPropertyIris);
        targetOnlyProperties.removeAll(sourcePropertyIris);
        result.setSourceOnlyPropertyCount(sourceOnlyProperties.size());
        result.setTargetOnlyPropertyCount(targetOnlyProperties.size());
        result.setSourceOnlyProperties(sourceOnlyProperties.stream().sorted().limit(100).collect(Collectors.toList()));
        Map<String, String> sourceOnlyPropertyLabels = new HashMap<>();
        sourceOnlyProperties.forEach(iri -> sourceOnlyPropertyLabels.put(iri, lookupLabel(sourceLabelIndex, IRI.create(iri))));
        result.setSourceOnlyPropertyLabels(sourceOnlyPropertyLabels);

        Set<String> sourceIndividualIris = sourceOntology.getIndividualsInSignature().stream()
            .map(i -> i.getIRI().toString())
            .collect(Collectors.toSet());
        Set<String> targetIndividualIris = targetOntology.getIndividualsInSignature().stream()
            .map(i -> i.getIRI().toString())
            .collect(Collectors.toSet());
        Set<String> sourceOnlyIndividuals = new HashSet<>(sourceIndividualIris);
        sourceOnlyIndividuals.removeAll(targetIndividualIris);
        Set<String> targetOnlyIndividuals = new HashSet<>(targetIndividualIris);
        targetOnlyIndividuals.removeAll(sourceIndividualIris);
        result.setSourceOnlyIndividualCount(sourceOnlyIndividuals.size());
        result.setTargetOnlyIndividualCount(targetOnlyIndividuals.size());
        result.setSourceOnlyIndividuals(sourceOnlyIndividuals.stream().sorted().limit(100).collect(Collectors.toList()));
        Map<String, String> sourceOnlyIndividualLabels = new HashMap<>();
        sourceOnlyIndividuals.forEach(iri -> sourceOnlyIndividualLabels.put(iri, lookupLabel(sourceLabelIndex, IRI.create(iri))));
        result.setSourceOnlyIndividualLabels(sourceOnlyIndividualLabels);

        // Count axiom differences without copying the full axiom sets.
        // Build one HashSet and probe the other to avoid creating two huge sets.
        Set<OWLAxiom> targetAxiomSet = new HashSet<>(targetOntology.getAxioms());
        int sourceOnlyAxiomCount = 0;
        for (OWLAxiom ax : sourceOntology.getAxioms()) {
            if (!targetAxiomSet.contains(ax)) sourceOnlyAxiomCount++;
        }
        Set<OWLAxiom> sourceAxiomSet = new HashSet<>(sourceOntology.getAxioms());
        int targetOnlyAxiomCount = 0;
        for (OWLAxiom ax : targetOntology.getAxioms()) {
            if (!sourceAxiomSet.contains(ax)) targetOnlyAxiomCount++;
        }
        result.setSourceOnlyAxiomCount(sourceOnlyAxiomCount);
        result.setTargetOnlyAxiomCount(targetOnlyAxiomCount);

        // DETECT DUPLICATE/IDENTICAL FILE UPLOADS
        // If source and target are identical or nearly identical (0 source-only axioms and 0 target-only axioms),
        // this means the same file was uploaded again. Flag this as a special conflict so the user is aware.
        if (sourceOnlyAxiomCount == 0 && targetOnlyAxiomCount == 0) {
            log.info("[MERGE] Duplicate file detected: source ontology is identical to target ontology");
            MergeConflict duplicateConflict = new MergeConflict();
            duplicateConflict.setEntityIRI("ontology://duplicate-file");
            duplicateConflict.setEntityType("Ontology");
            duplicateConflict.setConflictType(ConflictType.IDENTICAL_FILE_UPLOAD);
            duplicateConflict.setSeverity(ConflictSeverity.HIGH);
            duplicateConflict.setDescription(
                "The uploaded ontology is identical to the existing one. " +
                "This appears to be a duplicate upload of the same file. " +
                "No new content will be added if you proceed with the merge."
            );
            duplicateConflict.setSourceDefinition("Identical ontology (0 new axioms)");
            duplicateConflict.setTargetDefinition("Existing ontology");
            result.addConflict(duplicateConflict);
        }
        
        // DETECT NEAR-DUPLICATE FILES (mostly identical, only minor differences)
        // If the source axioms are less than 1% different from target, flag as potential duplicate
        int totalSourceAxioms = sourceOntology.getAxiomCount();
        if (totalSourceAxioms > 0) {
            double differencePercentage = ((double) sourceOnlyAxiomCount / totalSourceAxioms) * 100.0;
            if (differencePercentage < 1.0 && sourceOnlyAxiomCount > 0) {
                log.info("[MERGE] Near-duplicate file detected: {}% of axioms are different", String.format("%.2f", differencePercentage));
                MergeConflict nearDuplicateConflict = new MergeConflict();
                nearDuplicateConflict.setEntityIRI("ontology://near-duplicate-file");
                nearDuplicateConflict.setEntityType("Ontology");
                nearDuplicateConflict.setConflictType(ConflictType.DUPLICATE_FILE_CONTENT);
                nearDuplicateConflict.setSeverity(ConflictSeverity.MEDIUM);
                nearDuplicateConflict.setDescription(
                    String.format(
                        "The uploaded ontology is nearly identical to the existing one (%.2f%% difference). " +
                        "This may be a duplicate upload with only minor changes. " +
                        "Review the differences before proceeding.",
                        differencePercentage
                    )
                );
                nearDuplicateConflict.setSourceDefinition(sourceOnlyAxiomCount + " new axioms detected");
                nearDuplicateConflict.setTargetDefinition(totalSourceAxioms + " total axioms in source");
                result.addConflict(nearDuplicateConflict);
            }
        }

        // Build class hierarchy (parent → direct children) from both ontologies
        // so the frontend can cascade conflict resolutions to subclasses
        result.setClassHierarchy(buildClassHierarchy(sourceOntology, targetOntology));
        result.setPropertyHierarchy(buildPropertyHierarchy(sourceOntology, targetOntology));

        log.info("[MERGE] Analysis complete: {} conflicts detected", result.getTotalConflicts());
        
        // Clean up: remove ontologies from manager to release file handles (important for Windows)
        manager.removeOntology(sourceOntology);
        manager.removeOntology(targetOntology);
        
        return result;
    }

    /**
     * Perform the actual merge with specified options
     */
    public MergeResult mergeOntologies(String sourceProjectId, Path sourceFile,
                                      String targetProjectId,
                                      String targetFileName,
                                      String outputFileName,
                                      MergeOptions options,
                                      String userId,
                                      String username) throws Exception {
        return mergeOntologies(sourceProjectId, sourceFile, targetProjectId, targetFileName, outputFileName, options,
                userId, username, false);
    }

    public MergeResult mergeOntologies(String sourceProjectId, Path sourceFile,
                                      String targetProjectId,
                                      String targetFileName,
                                      String outputFileName,
                                      MergeOptions options,
                                      String userId,
                                      String username,
                                      boolean draft) throws Exception {
        try (HeavyWorkAdmission.Hold hold = admitMerge(userId, sourceFile, targetProjectId, targetFileName)) {
            return mergeAdmitted(sourceFile, targetProjectId, targetFileName, outputFileName, options, userId, username,
                    draft);
        }
    }

    private MergeResult mergeAdmitted(Path sourceFile, String targetProjectId, String targetFileName,
                                      String outputFileName, MergeOptions options, String userId, String username,
                                      boolean draft) throws Exception {
        log.info("[MERGE] Starting merge operation");
        log.info("[MERGE] Source: {}, Target: {}", sourceFile, targetProjectId);
        log.info("[MERGE] Strategy: {}", options.getStrategy());

        OWLOntologyManager manager = OWLFormatConverter.createManagerWithSilentImports();
        
        // Configure to ignore missing imports (don't try to download from web)
        OWLOntologyLoaderConfiguration config = new OWLOntologyLoaderConfiguration()
            .setMissingImportHandlingStrategy(MissingImportHandlingStrategy.SILENT);
        
        // Load both ontologies without resolving imports
        OWLOntology loadedSourceOntology = manager.loadOntologyFromOntologyDocument(
            SharedFileDocumentSource.of(sourceFile),
            config
        );
        OWLOntology sourceOntology = cloneAsAnonymousOntology(manager, loadedSourceOntology);
        manager.removeOntology(loadedSourceOntology);
        Path targetFile = resolveTargetOntologyFile(targetProjectId, targetFileName);
        LoadedTarget loaded = loadTarget(manager, config, targetProjectId, targetFile, draft ? userId : null);
        OWLOntology targetOntology = loaded.ontology();

        MergeResult result = new MergeResult();
        result.setTargetProjectId(targetProjectId);
        boolean intoExisting = outputFileName == null || outputFileName.isBlank();
        AxiomDelta.Before axiomsBefore = intoExisting ? AxiomDelta.capture(targetOntology) : null;

        try {
            switch (options.getStrategy()) {
                case SIMPLE_UNION:
                    performSimpleUnion(sourceOntology, targetOntology, manager, result);
                    break;
                    
                case REPLACE_DUPLICATES:
                    performReplaceDuplicates(sourceOntology, targetOntology, manager, options, result);
                    break;
                    
                case KEEP_BOTH:
                    performKeepBoth(sourceOntology, targetOntology, manager, options, result);
                    break;
                    
                case MANUAL_RESOLUTION:
                    performManualResolution(sourceOntology, targetOntology, manager, options, result);
                    break;
                    
                default:
                    throw new IllegalArgumentException("Unknown merge strategy: " + options.getStrategy());
            }

            if (demoMaxTriples > 0) {
                ByteArrayOutputStream rdf = new ByteArrayOutputStream();
                manager.saveOntology(targetOntology, new RDFXMLDocumentFormat(), rdf);
                var graph = org.eclipse.rdf4j.rio.Rio.parse(new ByteArrayInputStream(rdf.toByteArray()), "",
                        org.eclipse.rdf4j.rio.RDFFormat.RDFXML);
                if (graph.size() > demoMaxTriples) {
                    throw new org.springframework.web.server.ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE,
                            "The merged ontology would exceed the demo limit of " + demoMaxTriples + " asserted triples.");
                }
            }

            if (draft && intoExisting) {
                ExactDelta delta = AxiomDelta.between(manager, axiomsBefore, targetOntology, Limit.MERGE_DELTA_MAX_TRIPLES.value())
                        .orElseThrow(DraftMergeTooLargeException::new);
                draftApplier.apply(targetProjectId, userId, username, delta, mergeSummary(result));
                result.setSuccess(true);
                result.setMessage("Merge completed successfully");
                log.info("[MERGE] Merge applied to the draft of user {}", userId);
                return result;
            }

            // Save merged ontology either back to selected target file or to a new file/project.
            Path outputPath;
            String importProjectId = targetProjectId; // Which project to import into GraphDB
            boolean isNewFile = outputFileName != null && !outputFileName.isBlank();

            if (isNewFile) {
                // "Save as new file" mode: save to a temporary project directory so the
                // frontend can download the merged content and upload it to the auth
                // service as a new project file. We do NOT import into GraphDB here –
                // the normal file-open flow will handle the import when the user opens
                // the new file from the project file list.
                String tempProjectId = "merge-temp-" + java.util.UUID.randomUUID();
                log.info("[MERGE] Saving merged output to temp project '{}' for file '{}'", tempProjectId, outputFileName);

                try {
                    storageManager.prepareProjectDir(tempProjectId);
                } catch (IOException e) {
                    throw new RuntimeException("Failed to create temp directory for merge output: " + tempProjectId, e);
                }

                // Save as ontology.current.owl so the standard download endpoint can find it
                outputPath = storageManager.resolveProjectFile(tempProjectId, "ontology.current.owl");
                result.setTargetProjectId(tempProjectId);
            } else {
                outputPath = targetFile;
            }

            diskGate.requireFree(outputPath, 3 * (fileSize(sourceFile) + fileSize(targetFile)));

            ChangeOrigin mergeOrigin = ChangeOrigin.manual();
            String checkpointId = null;
            if (!isNewFile) {
                mergeOrigin = AxiomDelta.between(manager, axiomsBefore, targetOntology, Limit.MERGE_DELTA_MAX_TRIPLES.value())
                        .map(delta -> ChangeOrigin.manual().withExact(new ExactCarrier(delta)))
                        .orElseGet(ChangeOrigin::manual);
                if (mergeOrigin.exact() == null) {
                    checkpointId = saveCheckpointBefore(importProjectId, targetFile);
                }
            }

            AtomicFileWrite.write(outputPath, out -> {
                try {
                    if (loaded.live()) {
                        manager.saveOntology(targetOntology, MergeLiveSource.formatFor(targetFile), out);
                    } else {
                        manager.saveOntology(targetOntology, out);
                    }
                } catch (OWLOntologyStorageException e) {
                    throw new IOException(e.getMessage(), e);
                }
            });
            if (checkpointId != null) {
                checkpointId = saveCheckpointAfter(importProjectId, checkpointId, outputPath);
            }

            boolean storedFileUpdated = true;
            if (!isNewFile) {
                // Only refresh metadata and reimport for "merge into existing" modes.
                // For "save as new file", the auth upload + file-open flow handles this.
                storedFileUpdated = updateStoredFile(importProjectId, targetFileName, outputPath);
                if (!importService.trySubmitImport(importProjectId, outputPath)) {
                    result.setReimportSkipped(true);
                    log.warn("[MERGE] Project {} was already importing a file, so the merged file was not imported again; "
                            + "the class tree and counts will not show the merge until the file is imported again", importProjectId);
                }
            }

            result.setSuccess(true);
            result.setMessage(storedFileUpdated ? "Merge completed successfully"
                    : "Merge completed, but the stored project file could not be updated");

            if (historyService != null) {
                String summary = mergeSummary(result);
                if (isNewFile) {
                    historyService.recordEdit(importProjectId, userId, username, MERGE_OPERATION, null, null,
                            null, null, summary);
                } else {
                    boolean checkpointed = checkpointId != null;
                    String operation = checkpointed ? MERGE_CHECKPOINT_OPERATION : MERGE_OPERATION;
                    String entity = MERGE_IRI_PREFIX + (checkpointed ? checkpointId : java.util.UUID.randomUUID());
                    historyService.recordEdit(importProjectId, userId, username, operation,
                            entity, "Ontology merge", null, null, summary, null, null, false, mergeOrigin);
                }
            }

            log.info("[MERGE] Merge operation completed successfully");
            
        } catch (Exception e) {
            log.error("[MERGE] Merge operation failed", e);
            result.setSuccess(false);
            result.setMessage("Merge failed: " + e.getMessage());
            MergeTempProjectSweeper.discard(storageManager.projectsRoot(), result.getTargetProjectId());
            throw e;
        } finally {
            // Clean up: remove ontologies from manager to release file handles (important for Windows)
            try {
                manager.removeOntology(sourceOntology);
                manager.removeOntology(targetOntology);
            } catch (Exception e) {
                log.debug("[MERGE] Error cleaning up OWL manager: {}", e.getMessage());
            }
        }
        
        return result;
    }

    private HeavyWorkAdmission.Hold admitMerge(String userId, Path sourceFile, String targetProjectId,
                                               String targetFileName) {
        long sourceBytes = fileSize(sourceFile);
        long targetBytes = 0;
        try {
            targetBytes = fileSize(resolveTargetOntologyFile(targetProjectId, targetFileName));
        } catch (Exception e) {
            log.debug("[MERGE] Target size unknown before loading: {}", e.getMessage());
        }
        long limit = Limit.MERGE_INPUT_MAX_MB.mb();
        if (sourceBytes > limit) {
            throw new MergeInputTooLargeException("The file you are merging", limit);
        }
        if (targetBytes > limit) {
            throw new MergeInputTooLargeException("The project ontology", limit);
        }
        if (admission == null) {
            return HeavyWorkAdmission.Hold.NONE;
        }
        return admission.admit(userId, WorkKind.IMPORT_PARSE, admission.estimates().importParse(2 * sourceBytes + targetBytes));
    }

    private static long fileSize(Path file) {
        try {
            return file == null || !Files.isRegularFile(file) ? 0L : Files.size(file);
        } catch (IOException e) {
            return 0L;
        }
    }

    private String saveCheckpointBefore(String projectId, Path file) {
        try {
            String id = java.util.UUID.randomUUID().toString();
            new MergeCheckpointStore(storageManager).saveBefore(projectId, id, file);
            return id;
        } catch (IOException | RuntimeException e) {
            log.warn("[MERGE] Could not keep a copy of the file before the merge for project {}: {}", projectId, e.getMessage());
            return null;
        }
    }

    private String saveCheckpointAfter(String projectId, String id, Path file) {
        try {
            new MergeCheckpointStore(storageManager).saveAfter(projectId, id, file);
            return id;
        } catch (IOException | RuntimeException e) {
            log.warn("[MERGE] Could not keep a copy of the merged file for project {}: {}", projectId, e.getMessage());
            return null;
        }
    }

    static String authProjectId(String projectId) {
        int sep = projectId.indexOf("--");
        return sep > 0 ? projectId.substring(0, sep) : projectId;
    }

    boolean updateStoredFile(String projectId, String fileName, Path mergedFilePath) {
        try {
            log.info("[MERGE] Updating stored file for project {} file {}", projectId, fileName);

            // Step 1: Get the file ID for the target file
            String getFilesUrl = authServiceUrl + "/api/projects/" + authProjectId(projectId) + "/files";
            ResponseEntity<Map<String, Object>> filesResponse = restTemplate.exchange(
                getFilesUrl,
                HttpMethod.GET,
                null,
                new ParameterizedTypeReference<Map<String, Object>>() {}
            );

            if (!filesResponse.getStatusCode().is2xxSuccessful() || filesResponse.getBody() == null) {
                log.warn("[MERGE] Failed to get files for project {}: {}", projectId, filesResponse.getStatusCode());
                return false;
            }

            @SuppressWarnings("unchecked")
            List<Map<String, Object>> files = (List<Map<String, Object>>) filesResponse.getBody().get("files");
            if (files == null) {
                log.warn("[MERGE] No files found for project {}", projectId);
                return false;
            }

            // Find the file ID for the target filename
            String targetFileId = null;
            for (Map<String, Object> file : files) {
                String fileNameInList = (String) file.get("name");
                if (fileName.equals(fileNameInList)) {
                    targetFileId = (String) file.get("id");
                    break;
                }
            }

            if (targetFileId == null) {
                log.warn("[MERGE] Target file {} not found in project {} files", fileName, projectId);
                return false;
            }

            log.info("[MERGE] Found target file ID: {} for file {}", targetFileId, fileName);

            // Stream from disk — never Files.readAllBytes for large merges (200MB+ would
            // double heap and often fail silently, leaving file store with a stale/partial file
            // while the editor disk copy is correct). Auth upload already accepts streamed multipart.
            long fileSizeBytes = Files.size(mergedFilePath);
            String updateFileUrl = authServiceUrl + "/api/projects/" + authProjectId(projectId) + "/files";

            MultiValueMap<String, Object> body = new LinkedMultiValueMap<>();
            body.add("file", new FileSystemResource(mergedFilePath.toFile()) {
                @Override
                public String getFilename() {
                    return fileName;
                }
            });
            body.add("fileName", fileName);
            body.add("replaceFileId", targetFileId);
            body.add("fileType", "application/rdf+xml");

            HttpHeaders headers = new HttpHeaders();
            headers.setContentType(MediaType.MULTIPART_FORM_DATA);

            HttpEntity<MultiValueMap<String, Object>> requestEntity = new HttpEntity<>(body, headers);

            ResponseEntity<Map<String, Object>> updateResponse = storeRestTemplate().exchange(
                updateFileUrl,
                HttpMethod.POST,
                requestEntity,
                new ParameterizedTypeReference<Map<String, Object>>() {}
            );

            if (updateResponse.getStatusCode().is2xxSuccessful()) {
                log.info("[MERGE] Successfully updated stored file {} for project {} ({} MB)",
                        targetFileId, projectId, fileSizeBytes / (1024 * 1024));
                return true;
            } else {
                log.error("[MERGE] Failed to update stored file {} for project {}: {} — "
                        + "library/download via auth may serve a stale file; editor disk copy is authoritative",
                    targetFileId, projectId, updateResponse.getStatusCode());
                return false;
            }

        } catch (Exception e) {
            log.error("[MERGE] Failed to update stored file for project {} file {}: {} — "
                    + "editor disk copy is still correct; re-upload from project library may import a stale file store object",
                projectId, fileName, e.getMessage(), e);
            return false;
        }
    }

    /** Long timeouts for streaming large merged OWL files into auth/file store. */
    private RestTemplate storeRestTemplate() {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(60_000);
        // 3 hours — aligned with ingress; 200MB+ multipart can take a long time on shared links
        factory.setReadTimeout(3 * 60 * 60 * 1000);
        return new RestTemplate(factory);
    }

    private record LoadedTarget(OWLOntology ontology, boolean live) {}

    private static String mergeSummary(MergeResult result) {
        return "Merged ontology: " + result.getAxiomsAdded() + " added, "
                + result.getAxiomsReplaced() + " replaced, " + result.getAxiomsRemoved() + " removed, "
                + result.getEntitiesRenamed() + " renamed, " + result.getConflictsResolved()
                + " conflicts resolved";
    }

    private LoadedTarget loadTarget(OWLOntologyManager manager, OWLOntologyLoaderConfiguration config,
                                    String projectId, Path targetFile, String draftUserId) throws OWLOntologyCreationException {
        Path live = null;
        if (draftUserId != null && draftApplier != null) {
            draftApplier.requireReady(projectId, draftUserId);
        }
        if (liveSource != null) {
            try {
                live = draftUserId != null ? liveSource.exportDraft(projectId, draftUserId)
                        : liveSource.export(projectId).orElse(null);
            } catch (Exception e) {
                log.warn("[MERGE] Could not read the live ontology for project '{}', using the stored file: {}", projectId, e.getMessage());
            }
        }
        Path source = live != null ? live : targetFile;
        log.info("[MERGE] Merge target for project '{}' is the {} ({})", projectId,
                live != null ? "live ontology" : "stored file", source.getFileName());
        try {
            OWLOntology ontology = manager.loadOntologyFromOntologyDocument(SharedFileDocumentSource.of(source), config);
            return new LoadedTarget(ontology, live != null);
        } finally {
            if (live != null) {
                try {
                    Files.deleteIfExists(live);
                } catch (IOException e) {
                    log.debug("[MERGE] Could not remove the temporary live copy {}", live);
                }
            }
        }
    }

    private Path resolveTargetOntologyFile(String targetProjectId, String targetFileName) throws Exception {
        if (targetFileName != null && !targetFileName.isBlank()) {
            Path namedTargetPath = storageManager.resolveProjectFile(targetProjectId, targetFileName);
            if (Files.exists(namedTargetPath)) {
                return namedTargetPath;
            }

            log.warn("[MERGE] Target file '{}' not found in local storage for project '{}'", targetFileName, targetProjectId);

            Optional<String> activeFilename = metadataService.readStatus(targetProjectId)
                .map(status -> status.filename())
                .filter(name -> name != null && !name.isBlank());

            if (activeFilename.isPresent() && activeFilename.get().equalsIgnoreCase(targetFileName)) {
                Optional<Path> currentOntology = storageManager.findCurrentOntology(targetProjectId);
                if (currentOntology.isPresent()) {
                    log.info("[MERGE] Resolved target '{}' to current ontology file '{}'", targetFileName, currentOntology.get());
                    return currentOntology.get();
                }
            }
        }

        Optional<Path> currentOntology = storageManager.findCurrentOntology(targetProjectId);
        if (currentOntology.isPresent()) {
            return currentOntology.get();
        }

        try {
            Path exported = storageManager.exportOntology(targetProjectId, "rdfxml");
            if (Files.exists(exported)) {
                log.info("[MERGE] Materialized target ontology from GraphDB for project '{}': {}", targetProjectId, exported);
                return exported;
            }
        } catch (Exception exportEx) {
            log.warn("[MERGE] Could not materialize target ontology from GraphDB for project '{}': {}", targetProjectId, exportEx.getMessage());
        }

        if (targetFileName != null && !targetFileName.isBlank()) {
            throw new Exception("Selected target file not found in project storage: " + targetFileName
                + ". No current ontology file or GraphDB export available for project: " + targetProjectId);
        }

        throw new Exception("Target ontology not found for project: " + targetProjectId);
    }

    /**
     * Simple union - combine all axioms from both ontologies.
     * Directly transfers every axiom type (declarations, logical axioms,
     * annotation assertions, etc.) from source to target.
     */
    private void performSimpleUnion(OWLOntology source, OWLOntology target, 
                                   OWLOntologyManager manager, MergeResult result) throws OWLOntologyCreationException {
        log.info("[MERGE] Performing simple union merge (direct axiom transfer)");
        
        int addedCount = 0;
        
        // Add ALL axioms from source to target – this covers declarations,
        // logical axioms, annotation assertions, SWRL rules, etc.
        for (OWLAxiom axiom : source.getAxioms()) {
            if (!target.containsAxiom(axiom)) {
                manager.addAxiom(target, axiom);
                addedCount++;
            }
        }
        
        // Copy ontology-level annotations from source
        for (OWLAnnotation annotation : source.getAnnotations()) {
            if (!target.getAnnotations().contains(annotation)) {
                manager.applyChange(new AddOntologyAnnotation(target, annotation));
            }
        }
        
        // Copy imports declarations from source
        for (OWLImportsDeclaration importDecl : source.getImportsDeclarations()) {
            if (!target.getImportsDeclarations().contains(importDecl)) {
                manager.applyChange(new AddImport(target, importDecl));
            }
        }
        
        result.setAxiomsAdded(addedCount);
        log.info("[MERGE] Added {} new axioms via simple union", addedCount);
    }

    /**
     * Replace duplicates - source definitions fully overwrite target definitions.
     * For shared entities (same IRI in both ontologies), the target's definition
     * is removed and replaced by the source's definition.
     *
     * Target-only children of shared parents are FULLY REMOVED (not just orphaned)
     * if they don't exist in the source. For example, if source has Animal→{Dog,Cat}
     * and target has Animal→{Dog,Horse}, then Horse is completely deleted from the
     * merged result. This recursively removes descendants too.
     */
    private void performReplaceDuplicates(OWLOntology source, OWLOntology target,
                                         OWLOntologyManager manager, MergeOptions options,
                                         MergeResult result) {
        log.info("[MERGE] Performing replace duplicates merge");
        
        Set<IRI> sourceIRIs = new HashSet<>();
        for (OWLEntity e : source.getSignature()) {
            sourceIRIs.add(e.getIRI());
        }
        
        // Step 1: Identify shared entities (present in both source and target)
        Set<IRI> sharedIRIs = new HashSet<>();
        for (OWLEntity entity : source.getSignature()) {
            if (target.containsEntityInSignature(entity)) {
                sharedIRIs.add(entity.getIRI());
            }
        }
        log.info("[MERGE] Found {} shared entities — source will replace target definitions", sharedIRIs.size());
        
        // Step 2: Find target-only entities that are children of shared parents.
        // These are entities that exist in target but NOT in source, and have a
        // hierarchy axiom linking them to a shared parent.
        Set<IRI> entitiesToFullyRemove = new HashSet<>();
        Set<OWLAxiom> sourceAxiomSet = new HashSet<>(source.getAxioms());
        
        // SubClassOf(X, SharedClass) where X is not in source
        for (OWLSubClassOfAxiom ax : target.getAxioms(AxiomType.SUBCLASS_OF)) {
            if (ax.getSuperClass().isAnonymous() || ax.getSubClass().isAnonymous()) continue;
            IRI superIRI = ax.getSuperClass().asOWLClass().getIRI();
            IRI subIRI = ax.getSubClass().asOWLClass().getIRI();
            if (sharedIRIs.contains(superIRI) && !sourceIRIs.contains(subIRI)) {
                entitiesToFullyRemove.add(subIRI);
            }
        }
        
        // SubObjectPropertyOf(X, SharedProp) where X is not in source
        for (OWLSubObjectPropertyOfAxiom ax : target.getAxioms(AxiomType.SUB_OBJECT_PROPERTY)) {
            if (ax.getSuperProperty().isAnonymous() || ax.getSubProperty().isAnonymous()) continue;
            IRI superIRI = ax.getSuperProperty().asOWLObjectProperty().getIRI();
            IRI subIRI = ax.getSubProperty().asOWLObjectProperty().getIRI();
            if (sharedIRIs.contains(superIRI) && !sourceIRIs.contains(subIRI)) {
                entitiesToFullyRemove.add(subIRI);
            }
        }
        
        // SubDataPropertyOf(X, SharedProp) where X is not in source
        for (OWLSubDataPropertyOfAxiom ax : target.getAxioms(AxiomType.SUB_DATA_PROPERTY)) {
            IRI superIRI = ax.getSuperProperty().asOWLDataProperty().getIRI();
            IRI subIRI = ax.getSubProperty().asOWLDataProperty().getIRI();
            if (sharedIRIs.contains(superIRI) && !sourceIRIs.contains(subIRI)) {
                entitiesToFullyRemove.add(subIRI);
            }
        }
        
        // ClassAssertion(SharedClass, individual) where individual is not in source
        for (OWLClassAssertionAxiom ax : target.getAxioms(AxiomType.CLASS_ASSERTION)) {
            if (ax.getClassExpression().isAnonymous()) continue;
            IRI classIRI = ax.getClassExpression().asOWLClass().getIRI();
            if (!ax.getIndividual().isAnonymous()) {
                IRI indIRI = ax.getIndividual().asOWLNamedIndividual().getIRI();
                if (sharedIRIs.contains(classIRI) && !sourceIRIs.contains(indIRI)) {
                    entitiesToFullyRemove.add(indIRI);
                }
            }
        }
        
        // Recursively find descendants of entities to remove
        // (e.g. if Horse is removed and Horse has subclass Pony, Pony is also removed)
        boolean changed = true;
        while (changed) {
            changed = false;
            for (OWLSubClassOfAxiom ax : target.getAxioms(AxiomType.SUBCLASS_OF)) {
                if (ax.getSuperClass().isAnonymous() || ax.getSubClass().isAnonymous()) continue;
                IRI superIRI = ax.getSuperClass().asOWLClass().getIRI();
                IRI subIRI = ax.getSubClass().asOWLClass().getIRI();
                if (entitiesToFullyRemove.contains(superIRI) && !sourceIRIs.contains(subIRI)
                        && !entitiesToFullyRemove.contains(subIRI)) {
                    entitiesToFullyRemove.add(subIRI);
                    changed = true;
                }
            }
            for (OWLSubObjectPropertyOfAxiom ax : target.getAxioms(AxiomType.SUB_OBJECT_PROPERTY)) {
                if (ax.getSuperProperty().isAnonymous() || ax.getSubProperty().isAnonymous()) continue;
                IRI superIRI = ax.getSuperProperty().asOWLObjectProperty().getIRI();
                IRI subIRI = ax.getSubProperty().asOWLObjectProperty().getIRI();
                if (entitiesToFullyRemove.contains(superIRI) && !sourceIRIs.contains(subIRI)
                        && !entitiesToFullyRemove.contains(subIRI)) {
                    entitiesToFullyRemove.add(subIRI);
                    changed = true;
                }
            }
        }
        
        log.info("[MERGE] Will fully remove {} target-only entities (children of shared parents)", entitiesToFullyRemove.size());
        
        // Step 3: Collect ALL axioms to remove from target.
        Set<OWLAxiom> toRemove = new HashSet<>();
        
        // 3a: Defining axioms of shared entities
        for (IRI iri : sharedIRIs) {
            toRemove.addAll(getDefiningAxioms(target, iri));
        }
        
        // 3b: ALL axioms referencing entities to fully remove
        for (IRI iri : entitiesToFullyRemove) {
            toRemove.addAll(getAllAxiomsForIRI(target, iri));
        }
        
        // 3c: Remaining hierarchy axioms where parent is shared but axiom not in source
        for (OWLSubClassOfAxiom ax : target.getAxioms(AxiomType.SUBCLASS_OF)) {
            if (ax.getSuperClass().isAnonymous()) continue;
            IRI superIRI = ax.getSuperClass().asOWLClass().getIRI();
            if (sharedIRIs.contains(superIRI) && !sourceAxiomSet.contains(ax)) {
                toRemove.add(ax);
            }
        }
        for (OWLSubObjectPropertyOfAxiom ax : target.getAxioms(AxiomType.SUB_OBJECT_PROPERTY)) {
            if (ax.getSuperProperty().isAnonymous()) continue;
            IRI superIRI = ax.getSuperProperty().asOWLObjectProperty().getIRI();
            if (sharedIRIs.contains(superIRI) && !sourceAxiomSet.contains(ax)) {
                toRemove.add(ax);
            }
        }
        for (OWLSubDataPropertyOfAxiom ax : target.getAxioms(AxiomType.SUB_DATA_PROPERTY)) {
            IRI superIRI = ax.getSuperProperty().asOWLDataProperty().getIRI();
            if (sharedIRIs.contains(superIRI) && !sourceAxiomSet.contains(ax)) {
                toRemove.add(ax);
            }
        }
        for (OWLSubAnnotationPropertyOfAxiom ax : target.getAxioms(AxiomType.SUB_ANNOTATION_PROPERTY_OF)) {
            IRI superIRI = ax.getSuperProperty().getIRI();
            if (sharedIRIs.contains(superIRI) && !sourceAxiomSet.contains(ax)) {
                toRemove.add(ax);
            }
        }
        for (OWLClassAssertionAxiom ax : target.getAxioms(AxiomType.CLASS_ASSERTION)) {
            if (ax.getClassExpression().isAnonymous()) continue;
            IRI classIRI = ax.getClassExpression().asOWLClass().getIRI();
            if (sharedIRIs.contains(classIRI) && !sourceAxiomSet.contains(ax)) {
                toRemove.add(ax);
            }
        }
        
        log.info("[MERGE] Collected {} target axioms to remove", toRemove.size());
        
        // Step 4: Apply all removals atomically
        if (!toRemove.isEmpty()) {
            List<OWLOntologyChange> removals = new ArrayList<>();
            for (OWLAxiom axiom : toRemove) {
                removals.add(new RemoveAxiom(target, axiom));
            }
            manager.applyChanges(removals);
        }
        
        // Step 5: Add ALL source axioms to target.
        int addedCount = 0;
        for (OWLAxiom axiom : source.getAxioms()) {
            if (!target.containsAxiom(axiom)) {
                manager.addAxiom(target, axiom);
                addedCount++;
            }
        }
        
        // Step 6: Copy ontology-level annotations from source
        for (OWLAnnotation annotation : source.getAnnotations()) {
            if (!target.getAnnotations().contains(annotation)) {
                manager.applyChange(new AddOntologyAnnotation(target, annotation));
            }
        }
        
        // Step 7: Copy imports declarations from source
        for (OWLImportsDeclaration importDecl : source.getImportsDeclarations()) {
            if (!target.getImportsDeclarations().contains(importDecl)) {
                manager.applyChange(new AddImport(target, importDecl));
            }
        }
        
        result.setAxiomsAdded(addedCount);
        result.setAxiomsReplaced(sharedIRIs.size());
        result.setAxiomsRemoved(toRemove.size());
        log.info("[MERGE] Replaced {} entities, removed {} target-only entities, added {} new axioms",
                sharedIRIs.size(), entitiesToFullyRemove.size(), addedCount);
    }

    /**
     * Keep both - rename source entities to avoid conflicts using OWLEntityRenamer
     * Renaming behavior
     */
    private void performKeepBoth(OWLOntology source, OWLOntology target,
                                OWLOntologyManager manager, MergeOptions options,
                                MergeResult result) {
        log.info("[MERGE] Performing keep both merge with renaming using OWLEntityRenamer");
        
        String renameSuffix = options.getRenameSuffix() != null && !options.getRenameSuffix().isBlank()
                ? options.getRenameSuffix() : "_imported";

        Map<OWLEntity, IRI> renameMap = new HashMap<>();
        for (OWLEntity entity : source.getSignature()) {
            if (isCopiedWhenKeepingBoth(entity)
                    && !StandardVocabulary.contains(entity)
                    && target.containsEntityInSignature(entity)) {
                IRI newIRI = IRI.create(entity.getIRI().toString() + renameSuffix);
                renameMap.put(entity, newIRI);
                log.debug("[MERGE] Will rename {} to {}", entity.getIRI(), newIRI);
            }
        }

        // Use OWLEntityRenamer to properly rename entities in all axioms
        OWLEntityRenamer renamer = new OWLEntityRenamer(manager, Collections.singleton(source));
        List<OWLOntologyChange> changes = renamer.changeIRI(renameMap);
        
        // Apply the renaming changes to the source ontology
        manager.applyChanges(changes);
        log.info("[MERGE] Applied {} renaming changes", changes.size());
        List<MergeCopy> copies = nameCopies(source, target, manager, renameMap, renameSuffix);

        // Now merge the renamed source into target
        int addedCount = 0;
        for (OWLAxiom axiom : source.getAxioms()) {
            manager.addAxiom(target, axiom);
            addedCount++;
        }
        
        // Add ontology annotations from source
        for (OWLAnnotation annotation : source.getAnnotations()) {
            if (!target.getAnnotations().contains(annotation)) {
                manager.applyChange(new AddOntologyAnnotation(target, annotation));
            }
        }
        
        // Copy imports declarations from source
        for (OWLImportsDeclaration importDecl : source.getImportsDeclarations()) {
            if (!target.getImportsDeclarations().contains(importDecl)) {
                manager.applyChange(new AddImport(target, importDecl));
            }
        }
        
        result.setEntitiesRenamed(renameMap.size());
        result.setConflictsResolved(renameMap.size());
        result.setAxiomsAdded(addedCount);
        result.setCopies(copies.size() > MAX_LISTED_COPIES ? new ArrayList<>(copies.subList(0, MAX_LISTED_COPIES)) : copies);
        log.info("[MERGE] Kept both versions of {} shared entities, added {} axioms", renameMap.size(), addedCount);
    }

    private static boolean isCopiedWhenKeepingBoth(OWLEntity entity) {
        return entity.isOWLClass() || entity.isOWLObjectProperty() || entity.isOWLDataProperty()
                || entity.isOWLNamedIndividual();
    }

    private List<MergeCopy> nameCopies(OWLOntology source, OWLOntology target, OWLOntologyManager manager,
                                       Map<OWLEntity, IRI> renameMap, String suffix) {
        OWLDataFactory df = manager.getOWLDataFactory();
        OWLAnnotationProperty rdfsLabel = df.getRDFSLabel();
        List<OWLOntologyChange> changes = new ArrayList<>();
        Map<IRI, String> shownLabels = new HashMap<>();
        for (Map.Entry<OWLEntity, IRI> entry : renameMap.entrySet()) {
            IRI original = entry.getKey().getIRI();
            IRI copy = entry.getValue();
            changes.add(new AddAxiom(source, df.getOWLDeclarationAxiom(df.getOWLEntity(entry.getKey().getEntityType(), copy))));
            if (shownLabels.containsKey(copy)) {
                continue;
            }
            List<OWLLiteral> names = new ArrayList<>();
            source.annotationAssertionAxioms(copy)
                    .filter(axiom -> axiom.getProperty().equals(rdfsLabel) && axiom.getValue().isLiteral())
                    .forEach(axiom -> {
                        OWLLiteral name = withSuffix(df, axiom.getValue().asLiteral().get(), suffix);
                        changes.add(new RemoveAxiom(source, axiom));
                        changes.add(new AddAxiom(source,
                                df.getOWLAnnotationAssertionAxiom(rdfsLabel, copy, name, axiom.getAnnotations())));
                        names.add(name);
                    });
            if (names.isEmpty()) {
                target.annotationAssertionAxioms(original)
                        .filter(axiom -> axiom.getProperty().equals(rdfsLabel) && axiom.getValue().isLiteral())
                        .map(axiom -> withSuffix(df, axiom.getValue().asLiteral().get(), suffix))
                        .distinct()
                        .forEach(names::add);
                if (names.isEmpty()) {
                    names.add(df.getOWLLiteral(localName(original) + suffix));
                }
                names.forEach(name -> changes.add(new AddAxiom(source, df.getOWLAnnotationAssertionAxiom(rdfsLabel, copy, name))));
            }
            shownLabels.put(copy, preferredLabel(names));
        }
        manager.applyChanges(changes);
        return renameMap.entrySet().stream()
                .map(entry -> new MergeCopy(entry.getKey().getIRI().toString(), entry.getValue().toString(),
                        shownLabels.get(entry.getValue()), kindOf(entry.getKey())))
                .sorted(Comparator.comparing((MergeCopy copy) -> copy.label().toLowerCase(Locale.ROOT))
                        .thenComparing(MergeCopy::newIri)
                        .thenComparing(MergeCopy::kind))
                .collect(Collectors.toList());
    }

    private static OWLLiteral withSuffix(OWLDataFactory df, OWLLiteral literal, String suffix) {
        String text = literal.getLiteral() + suffix;
        return literal.hasLang() || literal.isRDFPlainLiteral()
                ? df.getOWLLiteral(text, literal.getLang())
                : df.getOWLLiteral(text, literal.getDatatype());
    }

    private static String preferredLabel(List<OWLLiteral> names) {
        return names.stream()
                .min(Comparator.comparing((OWLLiteral name) -> !(name.getLang().isEmpty() || name.getLang().equalsIgnoreCase("en")))
                        .thenComparing(OWLLiteral::getLiteral))
                .map(OWLLiteral::getLiteral)
                .orElse("");
    }

    private static String kindOf(OWLEntity entity) {
        if (entity.isOWLClass()) {
            return "Class";
        }
        if (entity.isOWLObjectProperty()) {
            return "ObjectProperty";
        }
        if (entity.isOWLDataProperty()) {
            return "DataProperty";
        }
        return "Individual";
    }

    /**
     * Manual resolution - apply user-specified conflict resolutions
     * Properly handles annotations and all axiom types
     */
    private void performManualResolution(OWLOntology source, OWLOntology target,
                                        OWLOntologyManager manager, MergeOptions options,
                                        MergeResult result) throws OWLOntologyCreationException {
        log.info("[MERGE] Performing merge with manual conflict resolution");
        
        Map<String, ConflictResolution> resolutions = options.getConflictResolutions();
        if (resolutions == null || resolutions.isEmpty()) {
            log.warn("[MERGE] No conflict resolutions provided, defaulting to simple union");
            performSimpleUnion(source, target, manager, result);
            return;
        }
        
        // The frontend sends composite keys "entityIRI::entityType" so that
        // two conflicts for the same entity (e.g. Class definition conflict
        // + DisjointClassesAxiom conflict) can carry independent resolutions.
        // Normalise to plain entityIRI, deduplicating so each entity is only
        // processed once (last resolution wins if the same entity appears
        // with different actions).
        Map<String, ConflictResolution> normalised = new LinkedHashMap<>();
        Set<String> entityIRIs = new HashSet<>();
        for (Map.Entry<String, ConflictResolution> entry : resolutions.entrySet()) {
            String rawKey = entry.getKey();
            String entityIRI = rawKey.contains("::") ? rawKey.substring(0, rawKey.indexOf("::")) : rawKey;
            normalised.put(entityIRI, entry.getValue());
            entityIRIs.add(entityIRI);
        }
        
        int resolvedCount = 0;
        OWLDataFactory factory = manager.getOWLDataFactory();
        
        for (Map.Entry<String, ConflictResolution> entry : normalised.entrySet()) {
            String entityIRI = entry.getKey();
            ConflictResolution resolution = entry.getValue();
            
            IRI iri = IRI.create(entityIRI);
            
            switch (resolution.getAction()) {
                case KEEP_SOURCE:
                    // Remove target's defining axioms, add source's defining axioms
                    removeDefiningAxioms(target, iri, manager);
                    addDefiningAxioms(source, target, iri, manager);
                    resolvedCount++;
                    break;
                    
                case KEEP_TARGET:
                    // Do nothing - target is already there
                    resolvedCount++;
                    break;
                    
                case RENAME_SOURCE:
                    // Rename source entity and add using OWLEntityRenamer
                    String suffix = resolution.getRenameSuffix() != null ? 
                                  resolution.getRenameSuffix() : "_imported";
                    addEntityWithRename(source, target, iri, suffix, manager, factory);
                    resolvedCount++;
                    break;
                    
                case MERGE:
                    // Merge both versions (keep all axioms from both — add source's defining axioms)
                    addDefiningAxioms(source, target, iri, manager);
                    resolvedCount++;
                    break;
                    
                case SKIP:
                    // Do nothing — skip this conflict entirely
                    resolvedCount++;
                    break;
            }
        }
        
        // Add non-conflicting axioms from source
        int addedCount = 0;
        for (OWLAxiom axiom : source.getAxioms()) {
            if (!isConflictingAxiom(axiom, entityIRIs)) {
                if (!target.containsAxiom(axiom)) {
                    manager.addAxiom(target, axiom);
                    addedCount++;
                }
            }
        }
        
        // Add ontology-level annotations from source
        for (OWLAnnotation annotation : source.getAnnotations()) {
            if (!target.getAnnotations().contains(annotation)) {
                manager.applyChange(new AddOntologyAnnotation(target, annotation));
            }
        }
        
        // Copy imports declarations from source
        for (OWLImportsDeclaration importDecl : source.getImportsDeclarations()) {
            if (!target.getImportsDeclarations().contains(importDecl)) {
                manager.applyChange(new AddImport(target, importDecl));
            }
        }
        
        result.setConflictsResolved(resolvedCount);
        result.setAxiomsAdded(addedCount);
        log.info("[MERGE] Resolved {} conflicts, added {} new axioms", resolvedCount, addedCount);
    }

    // ========== Conflict Detection Methods ==========

    private void detectEntityConflicts(OWLOntology source, OWLOntology target,
                                       Map<IRI, Set<OWLAnnotationAssertionAxiom>> srcAnnot,
                                       Map<IRI, Set<OWLAnnotationAssertionAxiom>> tgtAnnot,
                                       MergeAnalysisResult result) {
        long analysisStart = System.nanoTime();
        java.util.concurrent.ExecutorService executor = java.util.concurrent.Executors.newFixedThreadPool(4);
        try {
            java.util.concurrent.Future<?> classFuture = executor.submit(() ->
                detectClassConflicts(source, target, srcAnnot, tgtAnnot, result)
            );
            java.util.concurrent.Future<?> propertyFuture = executor.submit(() ->
                detectPropertyConflicts(source, target, srcAnnot, tgtAnnot, result)
            );
            java.util.concurrent.Future<?> annotPropFuture = executor.submit(() ->
                detectAnnotationPropertyConflicts(source, target, srcAnnot, tgtAnnot, result)
            );
            java.util.concurrent.Future<?> individualFuture = executor.submit(() ->
                detectIndividualConflicts(source, target, srcAnnot, tgtAnnot, result)
            );

            classFuture.get();
            propertyFuture.get();
            annotPropFuture.get();
            individualFuture.get();

            long parallelDuration = (System.nanoTime() - analysisStart) / 1_000_000;
            log.info("PERFORMANCE: Parallel conflict detection completed in {} ms", parallelDuration);
        } catch (Exception e) {
            log.error("[MERGE] Parallel conflict detection failed, falling back to sequential", e);
            result.getConflicts().clear();
            detectClassConflicts(source, target, srcAnnot, tgtAnnot, result);
            detectPropertyConflicts(source, target, srcAnnot, tgtAnnot, result);
            detectAnnotationPropertyConflicts(source, target, srcAnnot, tgtAnnot, result);
            detectIndividualConflicts(source, target, srcAnnot, tgtAnnot, result);
        } finally {
            executor.shutdown();
        }
    }

    private void detectClassConflicts(OWLOntology source, OWLOntology target,
                                     Map<IRI, Set<OWLAnnotationAssertionAxiom>> srcAnnot,
                                     Map<IRI, Set<OWLAnnotationAssertionAxiom>> tgtAnnot,
                                     MergeAnalysisResult result) {
        Set<OWLClass> sourceClasses = source.getClassesInSignature().stream()
                                            .filter(c -> !StandardVocabulary.contains(c))
                                            .collect(Collectors.toSet());
        Set<OWLClass> targetClasses = target.getClassesInSignature();
        
        for (OWLClass cls : sourceClasses) {
            if (targetClasses.contains(cls)) {
                Set<OWLClassAxiom> sourceAxioms = source.getAxioms(cls);
                Set<OWLClassAxiom> targetAxioms = target.getAxioms(cls);
                Set<OWLAnnotationAssertionAxiom> sourceAnnotations = srcAnnot.getOrDefault(cls.getIRI(), Collections.emptySet());
                Set<OWLAnnotationAssertionAxiom> targetAnnotations = tgtAnnot.getOrDefault(cls.getIRI(), Collections.emptySet());
                
                if (!sourceAxioms.equals(targetAxioms) || !sourceAnnotations.equals(targetAnnotations)) {
                    MergeConflict conflict = new MergeConflict();
                    conflict.setEntityIRI(cls.getIRI().toString());
                    conflict.setEntityType("Class");
                    conflict.setConflictType(ConflictType.DIFFERENT_DEFINITION);
                    Set<OWLAxiom> allSource = new HashSet<>(sourceAxioms);
                    allSource.addAll(sourceAnnotations);
                    Set<OWLAxiom> allTarget = new HashSet<>(targetAxioms);
                    allTarget.addAll(targetAnnotations);
                    conflict.setSourceDefinition(formatAxioms(allSource));
                    conflict.setTargetDefinition(formatAxioms(allTarget));
                    result.addConflict(conflict);
                }
            }
        }
    }

    private void detectPropertyConflicts(OWLOntology source, OWLOntology target,
                                        Map<IRI, Set<OWLAnnotationAssertionAxiom>> srcAnnot,
                                        Map<IRI, Set<OWLAnnotationAssertionAxiom>> tgtAnnot,
                                        MergeAnalysisResult result) {
        // Object properties
        Set<OWLObjectProperty> sourceObjProps = source.getObjectPropertiesInSignature();
        Set<OWLObjectProperty> targetObjProps = target.getObjectPropertiesInSignature();
        
        for (OWLObjectProperty prop : sourceObjProps) {
            if (!StandardVocabulary.contains(prop) && targetObjProps.contains(prop)) {
                Set<OWLObjectPropertyAxiom> sourceAxioms = source.getAxioms(prop);
                Set<OWLObjectPropertyAxiom> targetAxioms = target.getAxioms(prop);
                Set<OWLAnnotationAssertionAxiom> sourceAnnotations = srcAnnot.getOrDefault(prop.getIRI(), Collections.emptySet());
                Set<OWLAnnotationAssertionAxiom> targetAnnotations = tgtAnnot.getOrDefault(prop.getIRI(), Collections.emptySet());
                
                if (!sourceAxioms.equals(targetAxioms) || !sourceAnnotations.equals(targetAnnotations)) {
                    MergeConflict conflict = new MergeConflict();
                    conflict.setEntityIRI(prop.getIRI().toString());
                    conflict.setEntityType("ObjectProperty");
                    conflict.setConflictType(ConflictType.DIFFERENT_DEFINITION);
                    Set<OWLAxiom> allSource = new HashSet<>(sourceAxioms);
                    allSource.addAll(sourceAnnotations);
                    Set<OWLAxiom> allTarget = new HashSet<>(targetAxioms);
                    allTarget.addAll(targetAnnotations);
                    conflict.setSourceDefinition(formatAxioms(allSource));
                    conflict.setTargetDefinition(formatAxioms(allTarget));
                    result.addConflict(conflict);
                }
            }
        }
        
        // Data properties
        Set<OWLDataProperty> sourceDataProps = source.getDataPropertiesInSignature();
        Set<OWLDataProperty> targetDataProps = target.getDataPropertiesInSignature();
        
        for (OWLDataProperty prop : sourceDataProps) {
            if (!StandardVocabulary.contains(prop) && targetDataProps.contains(prop)) {
                Set<OWLDataPropertyAxiom> sourceAxioms = source.getAxioms(prop);
                Set<OWLDataPropertyAxiom> targetAxioms = target.getAxioms(prop);
                Set<OWLAnnotationAssertionAxiom> sourceAnnotations = srcAnnot.getOrDefault(prop.getIRI(), Collections.emptySet());
                Set<OWLAnnotationAssertionAxiom> targetAnnotations = tgtAnnot.getOrDefault(prop.getIRI(), Collections.emptySet());
                
                if (!sourceAxioms.equals(targetAxioms) || !sourceAnnotations.equals(targetAnnotations)) {
                    MergeConflict conflict = new MergeConflict();
                    conflict.setEntityIRI(prop.getIRI().toString());
                    conflict.setEntityType("DataProperty");
                    conflict.setConflictType(ConflictType.DIFFERENT_DEFINITION);
                    Set<OWLAxiom> allSource = new HashSet<>(sourceAxioms);
                    allSource.addAll(sourceAnnotations);
                    Set<OWLAxiom> allTarget = new HashSet<>(targetAxioms);
                    allTarget.addAll(targetAnnotations);
                    conflict.setSourceDefinition(formatAxioms(allSource));
                    conflict.setTargetDefinition(formatAxioms(allTarget));
                    result.addConflict(conflict);
                }
            }
        }
    }

    private void detectIndividualConflicts(OWLOntology source, OWLOntology target,
                                          Map<IRI, Set<OWLAnnotationAssertionAxiom>> srcAnnot,
                                          Map<IRI, Set<OWLAnnotationAssertionAxiom>> tgtAnnot,
                                          MergeAnalysisResult result) {
        Set<OWLNamedIndividual> sourceIndividuals = source.getIndividualsInSignature();
        Set<OWLNamedIndividual> targetIndividuals = target.getIndividualsInSignature();
        
        for (OWLNamedIndividual individual : sourceIndividuals) {
            if (!StandardVocabulary.contains(individual) && targetIndividuals.contains(individual)) {
                Set<OWLIndividualAxiom> sourceAxioms = source.getAxioms(individual);
                Set<OWLIndividualAxiom> targetAxioms = target.getAxioms(individual);
                Set<OWLAnnotationAssertionAxiom> sourceAnnotations = srcAnnot.getOrDefault(individual.getIRI(), Collections.emptySet());
                Set<OWLAnnotationAssertionAxiom> targetAnnotations = tgtAnnot.getOrDefault(individual.getIRI(), Collections.emptySet());
                
                if (!sourceAxioms.equals(targetAxioms) || !sourceAnnotations.equals(targetAnnotations)) {
                    MergeConflict conflict = new MergeConflict();
                    conflict.setEntityIRI(individual.getIRI().toString());
                    conflict.setEntityType("Individual");
                    conflict.setConflictType(ConflictType.DIFFERENT_ASSERTIONS);
                    Set<OWLAxiom> allSource = new HashSet<>(sourceAxioms);
                    allSource.addAll(sourceAnnotations);
                    Set<OWLAxiom> allTarget = new HashSet<>(targetAxioms);
                    allTarget.addAll(targetAnnotations);
                    conflict.setSourceDefinition(formatAxioms(allSource));
                    conflict.setTargetDefinition(formatAxioms(allTarget));
                    result.addConflict(conflict);
                }
            }
        }
    }

    private void detectAnnotationPropertyConflicts(OWLOntology source, OWLOntology target,
                                                   Map<IRI, Set<OWLAnnotationAssertionAxiom>> srcAnnot,
                                                   Map<IRI, Set<OWLAnnotationAssertionAxiom>> tgtAnnot,
                                                   MergeAnalysisResult result) {
        Set<OWLAnnotationProperty> sourceAnnotProps = source.getAnnotationPropertiesInSignature();
        Set<OWLAnnotationProperty> targetAnnotProps = target.getAnnotationPropertiesInSignature();

        for (OWLAnnotationProperty prop : sourceAnnotProps) {
            if (!StandardVocabulary.contains(prop) && targetAnnotProps.contains(prop)) {
                Set<OWLAnnotationAxiom> sourceAxioms = source.getAxioms(prop);
                Set<OWLAnnotationAxiom> targetAxioms = target.getAxioms(prop);
                Set<OWLAnnotationAssertionAxiom> sourceAnnotations = srcAnnot.getOrDefault(prop.getIRI(), Collections.emptySet());
                Set<OWLAnnotationAssertionAxiom> targetAnnotations = tgtAnnot.getOrDefault(prop.getIRI(), Collections.emptySet());

                if (!sourceAxioms.equals(targetAxioms) || !sourceAnnotations.equals(targetAnnotations)) {
                    MergeConflict conflict = new MergeConflict();
                    conflict.setEntityIRI(prop.getIRI().toString());
                    conflict.setEntityType("AnnotationProperty");
                    conflict.setConflictType(ConflictType.DIFFERENT_DEFINITION);
                    Set<OWLAxiom> allSource = new HashSet<>(sourceAxioms);
                    allSource.addAll(sourceAnnotations);
                    Set<OWLAxiom> allTarget = new HashSet<>(targetAxioms);
                    allTarget.addAll(targetAnnotations);
                    conflict.setSourceDefinition(formatAxioms(allSource));
                    conflict.setTargetDefinition(formatAxioms(allTarget));
                    result.addConflict(conflict);
                }
            }
        }
    }

    private void detectAxiomConflicts(OWLOntology source, OWLOntology target,
                                     MergeAnalysisResult result) {
        // Detect disjoint axioms that might conflict.
        // Index target disjoint axioms by class to avoid O(n²) nested loop.
        Map<OWLClass, List<OWLDisjointClassesAxiom>> targetDisjointByClass = new HashMap<>();
        for (OWLDisjointClassesAxiom tgtAx : target.getAxioms(AxiomType.DISJOINT_CLASSES)) {
            for (OWLClass cls : tgtAx.getClassesInSignature()) {
                targetDisjointByClass.computeIfAbsent(cls, k -> new ArrayList<>()).add(tgtAx);
            }
        }
        Set<OWLDisjointClassesAxiom> reportedPairs = new HashSet<>();
        for (OWLDisjointClassesAxiom sourceDisjoint : source.getAxioms(AxiomType.DISJOINT_CLASSES)) {
            for (OWLClass cls : sourceDisjoint.getClassesInSignature()) {
                List<OWLDisjointClassesAxiom> candidates = targetDisjointByClass.get(cls);
                if (candidates == null) continue;
                for (OWLDisjointClassesAxiom targetDisjoint : candidates) {
                    if (sourceDisjoint.equals(targetDisjoint) || !reportedPairs.add(targetDisjoint)) continue;
                    MergeConflict conflict = new MergeConflict();
                    conflict.setEntityIRI(cls.getIRI().toString());
                    conflict.setEntityType("DisjointClassesAxiom");
                    conflict.setConflictType(ConflictType.INCOMPATIBLE_AXIOMS);
                    conflict.setSourceDefinition(sourceDisjoint.toString());
                    conflict.setTargetDefinition(targetDisjoint.toString());
                    result.addConflict(conflict);
                }
            }
        }
    }

    // ========== Helper Methods ==========

    private Set<OWLAxiom> getAllAxiomsForIRI(OWLOntology ontology, IRI entityIRI) {
        Set<OWLAxiom> axioms = new HashSet<>();
        for (OWLAxiom axiom : ontology.getAxioms()) {
            if (axiomReferencesIRI(axiom, entityIRI)) {
                axioms.add(axiom);
            }
        }
        return axioms;
    }

    /**
     * Check whether an axiom references the given IRI, either via its
     * logical signature (OWLEntity) or as an annotation assertion subject.
     */
    private boolean axiomReferencesIRI(OWLAxiom axiom, IRI entityIRI) {
        for (OWLEntity e : axiom.getSignature()) {
            if (e.getIRI().equals(entityIRI)) {
                return true;
            }
        }
        if (axiom instanceof OWLAnnotationAssertionAxiom) {
            OWLAnnotationSubject subject = ((OWLAnnotationAssertionAxiom) axiom).getSubject();
            if (subject instanceof IRI && entityIRI.equals(subject)) {
                return true;
            }
        }
        return false;
    }

    /**
     * Get the DEFINING axioms for an entity — axioms where the entity is the
     * primary subject. This does NOT include axioms where the entity is merely
     * referenced (e.g. SubClassOf(Dog, Animal) is a defining axiom of Dog,
     * not of Animal).
     *
     * This is the "definition" of an entity:
     * - Declaration
     * - Annotation assertions about the entity
     * - SubClassOf / EquivalentClasses / DisjointClasses where entity is the subject class
     * - SubPropertyOf / Domain / Range / Characteristics where entity is the subject property
     * - ClassAssertion / PropertyAssertion where entity is the subject individual
     */
    private Set<OWLAxiom> getDefiningAxioms(OWLOntology ontology, IRI entityIRI) {
        Set<OWLAxiom> defining = new HashSet<>();
        if (SwrlRuleKeys.isKey(entityIRI.toString())) {
            defining.addAll(SwrlRuleKeys.rulesFor(ontology, entityIRI.toString()));
            return defining;
        }

        // Declaration axioms
        for (OWLDeclarationAxiom ax : ontology.getAxioms(AxiomType.DECLARATION)) {
            if (ax.getEntity().getIRI().equals(entityIRI)) {
                defining.add(ax);
            }
        }

        // Annotation assertions where this entity is the subject
        for (OWLAnnotationAssertionAxiom ax : ontology.getAxioms(AxiomType.ANNOTATION_ASSERTION)) {
            if (ax.getSubject().equals(entityIRI)) {
                defining.add(ax);
            }
        }

        // Class axioms — only where entity is the subject (subclass, not superclass)
        if (ontology.containsClassInSignature(entityIRI)) {
            OWLClass cls = ontology.getOWLOntologyManager().getOWLDataFactory().getOWLClass(entityIRI);
            for (OWLSubClassOfAxiom ax : ontology.getSubClassAxiomsForSubClass(cls)) {
                defining.add(ax);
            }
            defining.addAll(ontology.getEquivalentClassesAxioms(cls));
            defining.addAll(ontology.getDisjointClassesAxioms(cls));
            defining.addAll(ontology.getDisjointUnionAxioms(cls));
        }

        // Object property axioms — where entity is the subject property
        if (ontology.containsObjectPropertyInSignature(entityIRI)) {
            OWLObjectProperty prop = ontology.getOWLOntologyManager().getOWLDataFactory().getOWLObjectProperty(entityIRI);
            for (OWLSubObjectPropertyOfAxiom ax : ontology.getAxioms(AxiomType.SUB_OBJECT_PROPERTY)) {
                if (!ax.getSubProperty().isAnonymous() && ax.getSubProperty().asOWLObjectProperty().getIRI().equals(entityIRI)) {
                    defining.add(ax);
                }
            }
            defining.addAll(ontology.getObjectPropertyDomainAxioms(prop));
            defining.addAll(ontology.getObjectPropertyRangeAxioms(prop));
            defining.addAll(ontology.getFunctionalObjectPropertyAxioms(prop));
            defining.addAll(ontology.getInverseFunctionalObjectPropertyAxioms(prop));
            defining.addAll(ontology.getTransitiveObjectPropertyAxioms(prop));
            defining.addAll(ontology.getSymmetricObjectPropertyAxioms(prop));
            defining.addAll(ontology.getAsymmetricObjectPropertyAxioms(prop));
            defining.addAll(ontology.getReflexiveObjectPropertyAxioms(prop));
            defining.addAll(ontology.getIrreflexiveObjectPropertyAxioms(prop));
            defining.addAll(ontology.getEquivalentObjectPropertiesAxioms(prop));
            defining.addAll(ontology.getDisjointObjectPropertiesAxioms(prop));
            defining.addAll(ontology.getInverseObjectPropertyAxioms(prop));
        }

        // Data property axioms
        if (ontology.containsDataPropertyInSignature(entityIRI)) {
            OWLDataProperty prop = ontology.getOWLOntologyManager().getOWLDataFactory().getOWLDataProperty(entityIRI);
            for (OWLSubDataPropertyOfAxiom ax : ontology.getAxioms(AxiomType.SUB_DATA_PROPERTY)) {
                if (ax.getSubProperty().asOWLDataProperty().getIRI().equals(entityIRI)) {
                    defining.add(ax);
                }
            }
            defining.addAll(ontology.getDataPropertyDomainAxioms(prop));
            defining.addAll(ontology.getDataPropertyRangeAxioms(prop));
            defining.addAll(ontology.getFunctionalDataPropertyAxioms(prop));
            defining.addAll(ontology.getEquivalentDataPropertiesAxioms(prop));
            defining.addAll(ontology.getDisjointDataPropertiesAxioms(prop));
        }

        // Individual axioms — where entity is the subject individual
        if (ontology.containsIndividualInSignature(entityIRI)) {
            OWLNamedIndividual ind = ontology.getOWLOntologyManager().getOWLDataFactory().getOWLNamedIndividual(entityIRI);
            defining.addAll(ontology.getClassAssertionAxioms(ind));
            defining.addAll(ontology.getObjectPropertyAssertionAxioms(ind));
            defining.addAll(ontology.getDataPropertyAssertionAxioms(ind));
            defining.addAll(ontology.getNegativeObjectPropertyAssertionAxioms(ind));
            defining.addAll(ontology.getNegativeDataPropertyAssertionAxioms(ind));
            defining.addAll(ontology.getSameIndividualAxioms(ind));
            defining.addAll(ontology.getDifferentIndividualAxioms(ind));
        }

        // Annotation property axioms
        if (ontology.containsAnnotationPropertyInSignature(entityIRI)) {
            OWLAnnotationProperty prop = ontology.getOWLOntologyManager().getOWLDataFactory().getOWLAnnotationProperty(entityIRI);
            defining.addAll(ontology.getAxioms(prop));

            // Explicitly include sub-annotation-property hierarchy axioms.
            for (OWLSubAnnotationPropertyOfAxiom ax : ontology.getAxioms(AxiomType.SUB_ANNOTATION_PROPERTY_OF)) {
                if (ax.getSubProperty().getIRI().equals(entityIRI) || ax.getSuperProperty().getIRI().equals(entityIRI)) {
                    defining.add(ax);
                }
            }

            // Also include annotation assertions where this annotation property is the predicate.
            for (OWLAnnotationAssertionAxiom ax : ontology.getAxioms(AxiomType.ANNOTATION_ASSERTION)) {
                if (ax.getProperty().equals(prop)) {
                    defining.add(ax);
                }
            }
        }

        return defining;
    }

    /**
     * Remove only the DEFINING axioms of an entity from the ontology.
     * Does not remove axioms where the entity is merely referenced by other entities.
     * Uses batch applyChanges for atomic removal.
     */
    public void removeEntityDefinition(OWLOntology ontology, IRI entityIRI) {
        removeDefiningAxioms(ontology, entityIRI, ontology.getOWLOntologyManager());
    }

    private void removeDefiningAxioms(OWLOntology ontology, IRI entityIRI, OWLOntologyManager manager) {
        Set<OWLAxiom> toRemove = getDefiningAxioms(ontology, entityIRI);
        if (!toRemove.isEmpty()) {
            List<OWLOntologyChange> changes = new ArrayList<>();
            for (OWLAxiom axiom : toRemove) {
                changes.add(new RemoveAxiom(ontology, axiom));
            }
            manager.applyChanges(changes);
        }
    }

    /**
     * Add the DEFINING axioms of an entity from source to target.
     */
    private void addDefiningAxioms(OWLOntology source, OWLOntology target, IRI entityIRI,
                                   OWLOntologyManager manager) {
        Set<OWLAxiom> toAdd = getDefiningAxioms(source, entityIRI);
        for (OWLAxiom axiom : toAdd) {
            manager.addAxiom(target, axiom);
        }
    }

    /**
     * Add ALL axioms about an entity from source to target, including declarations,
     * SubClassOf (where the entity is sub or super), property domain/range,
     * annotation assertions, etc.
     */
    private void addEntityAxioms(OWLOntology source, OWLOntology target, IRI entityIRI,
                                OWLOntologyManager manager) {
        Set<OWLAxiom> toAdd = getAllAxiomsForIRI(source, entityIRI);
        for (OWLAxiom axiom : toAdd) {
            manager.addAxiom(target, axiom);
        }
    }

    /**
     * Add entity with renaming using OWLEntityRenamer.
     * Finds the entity in any role (class, property, individual, annotation property, datatype),
     * renames it, and then adds ALL referencing axioms to the target.
     */
    private void addEntityWithRename(OWLOntology source, OWLOntology target, IRI entityIRI,
                                    String suffix, OWLOntologyManager manager, 
                                    OWLDataFactory factory) {
        // Find the entity in source — try all entity types
        OWLEntity entityToRename = null;
        
        if (source.containsClassInSignature(entityIRI)) {
            entityToRename = factory.getOWLClass(entityIRI);
        } else if (source.containsObjectPropertyInSignature(entityIRI)) {
            entityToRename = factory.getOWLObjectProperty(entityIRI);
        } else if (source.containsDataPropertyInSignature(entityIRI)) {
            entityToRename = factory.getOWLDataProperty(entityIRI);
        } else if (source.containsIndividualInSignature(entityIRI)) {
            entityToRename = factory.getOWLNamedIndividual(entityIRI);
        } else if (source.containsAnnotationPropertyInSignature(entityIRI)) {
            entityToRename = factory.getOWLAnnotationProperty(entityIRI);
        } else if (source.containsDatatypeInSignature(entityIRI)) {
            entityToRename = factory.getOWLDatatype(entityIRI);
        }
        
        if (entityToRename != null) {
            // Create rename map
            IRI newIRI = IRI.create(entityIRI.toString() + suffix);
            Map<OWLEntity, IRI> renameMap = new HashMap<>();
            renameMap.put(entityToRename, newIRI);
            
            // Use OWLEntityRenamer
            OWLEntityRenamer renamer = new OWLEntityRenamer(manager, Collections.singleton(source));
            List<OWLOntologyChange> changes = renamer.changeIRI(renameMap);
            manager.applyChanges(changes);
            
            // Add ALL axioms about the renamed entity to target
            addEntityAxioms(source, target, newIRI, manager);
        }
    }

    private boolean isConflictingAxiom(OWLAxiom axiom, Set<String> conflictEntityIRIs) {
        for (String iriStr : conflictEntityIRIs) {
            if (axiomReferencesIRI(axiom, IRI.create(iriStr))) {
                return true;
            }
        }
        return false;
    }

    private String formatAxioms(Set<? extends OWLAxiom> axioms) {
        return axioms.stream()
                    .map(OWLAxiom::toString)
                    .collect(Collectors.joining("\n"));
    }

    /**
     * Build a map of parent class IRI → list of direct subclass IRIs.
     * Merges hierarchy from both source and target so the frontend can
     * cascade conflict resolutions from a parent class to all descendants.
     */
    private Map<String, List<String>> buildClassHierarchy(OWLOntology source, OWLOntology target) {
        Map<String, Set<String>> hierarchy = new HashMap<>();
        
        for (OWLOntology ont : List.of(source, target)) {
            for (OWLSubClassOfAxiom ax : ont.getAxioms(AxiomType.SUBCLASS_OF)) {
                if (ax.getSubClass().isAnonymous() || ax.getSuperClass().isAnonymous()) continue;
                String parentIRI = ax.getSuperClass().asOWLClass().getIRI().toString();
                String childIRI = ax.getSubClass().asOWLClass().getIRI().toString();
                hierarchy.computeIfAbsent(parentIRI, k -> new LinkedHashSet<>()).add(childIRI);
            }
        }

        Map<String, List<String>> result = new HashMap<>();
        hierarchy.forEach((parent, children) -> result.put(parent, new ArrayList<>(children)));
        return result;
    }

    /**
     * Build a map of parent property IRI → list of direct sub-property IRIs.
     */
    private Map<String, List<String>> buildPropertyHierarchy(OWLOntology source, OWLOntology target) {
        Map<String, Set<String>> hierarchy = new HashMap<>();

        for (OWLOntology ont : List.of(source, target)) {
            for (OWLSubObjectPropertyOfAxiom ax : ont.getAxioms(AxiomType.SUB_OBJECT_PROPERTY)) {
                if (ax.getSubProperty().isAnonymous() || ax.getSuperProperty().isAnonymous()) continue;
                String parentIRI = ax.getSuperProperty().asOWLObjectProperty().getIRI().toString();
                String childIRI = ax.getSubProperty().asOWLObjectProperty().getIRI().toString();
                hierarchy.computeIfAbsent(parentIRI, k -> new LinkedHashSet<>()).add(childIRI);
            }
            for (OWLSubDataPropertyOfAxiom ax : ont.getAxioms(AxiomType.SUB_DATA_PROPERTY)) {
                String parentIRI = ax.getSuperProperty().asOWLDataProperty().getIRI().toString();
                String childIRI = ax.getSubProperty().asOWLDataProperty().getIRI().toString();
                hierarchy.computeIfAbsent(parentIRI, k -> new LinkedHashSet<>()).add(childIRI);
            }
            for (OWLSubAnnotationPropertyOfAxiom ax : ont.getAxioms(AxiomType.SUB_ANNOTATION_PROPERTY_OF)) {
                String parentIRI = ax.getSuperProperty().getIRI().toString();
                String childIRI = ax.getSubProperty().getIRI().toString();
                hierarchy.computeIfAbsent(parentIRI, k -> new LinkedHashSet<>()).add(childIRI);
            }
        }

        Map<String, List<String>> result = new HashMap<>();
        hierarchy.forEach((parent, children) -> result.put(parent, new ArrayList<>(children)));
        return result;
    }

    /**
     * Clones {@code original} under a fresh, valid IRI in {@code manager} — never a truly
     * anonymous ontology. A same-manager anonymous ontology (createOntology with no IRI) gets
     * an auto-generated "urn:unnamed:ontology#..." placeholder IRI when later serialized via
     * saveOntologyToRdfXml, and OWLAPI's RDF/XML writer derives a malformed default namespace
     * from it (a literal double "#") — which Fuseki accepts as data but chokes on when the
     * dataset's RDF/XML serializer later reflects it back as a namespace declaration, breaking
     * every subsequent export from that dataset. A valid synthetic IRI avoids this entirely and
     * still prevents baseline/ours/theirs from colliding IRIs within one manager.
     */
    private OWLOntology cloneAsAnonymousOntology(OWLOntologyManager manager, OWLOntology original)
            throws OWLOntologyCreationException {
        IRI scratchIri = IRI.create("http://ontocode.org/merge-scratch/" + java.util.UUID.randomUUID());
        OWLOntology clone = manager.createOntology(scratchIri);
        manager.addAxioms(clone, original.getAxioms());
        for (OWLAnnotation annotation : original.getAnnotations()) {
            manager.applyChange(new AddOntologyAnnotation(clone, annotation));
        }
        for (OWLImportsDeclaration importDecl : original.getImportsDeclarations()) {
            manager.applyChange(new AddImport(clone, importDecl));
        }
        return clone;
    }

    /**
     * Build an annotation assertion index (subject IRI → axioms) in a single pass.
     */
    private Map<IRI, Set<OWLAnnotationAssertionAxiom>> buildAnnotationIndex(OWLOntology ontology) {
        Map<IRI, Set<OWLAnnotationAssertionAxiom>> index = new HashMap<>();
        for (OWLAnnotationAssertionAxiom ax : ontology.getAxioms(AxiomType.ANNOTATION_ASSERTION)) {
            OWLAnnotationSubject subject = ax.getSubject();
            if (subject instanceof IRI iri) {
                index.computeIfAbsent(iri, k -> new HashSet<>()).add(ax);
            }
        }
        return index;
    }

    /**
     * Build a label index (entity IRI → label string) in a single pass.
     */
    private Map<IRI, String> buildLabelIndex(OWLOntology ontology) {
        Map<IRI, String> labels = new HashMap<>();
        for (OWLAnnotationAssertionAxiom axiom : ontology.getAxioms(AxiomType.ANNOTATION_ASSERTION)) {
            OWLAnnotationSubject subject = axiom.getSubject();
            if (!(subject instanceof IRI entityIri)) continue;
            if (labels.containsKey(entityIri)) continue;
            if (!(axiom.getValue() instanceof OWLLiteral literal)) continue;

            IRI propIri = axiom.getProperty().getIRI();
            String iriString = propIri.toString();
            if (propIri.equals(OWLRDFVocabulary.RDFS_LABEL.getIRI())
                || iriString.endsWith("#label")
                || iriString.endsWith("/label")
                || iriString.endsWith("#prefLabel")
                || iriString.endsWith("/prefLabel")
                || iriString.endsWith("#title")
                || iriString.endsWith("/title")) {
                String label = literal.getLiteral();
                if (label != null && !label.isBlank()) {
                    labels.put(entityIri, label);
                }
            }
        }
        return labels;
    }

    /**
     * Lookup a label from the pre-built index, falling back to local name.
     */
    private String lookupLabel(Map<IRI, String> labelIndex, IRI entityIri) {
        String cached = labelIndex.get(entityIri);
        if (cached != null) return cached;
        return localName(entityIri);
    }

    private static String localName(IRI entityIri) {
        String iri = entityIri.toString();
        String local = iri.contains("#") ? iri.substring(iri.lastIndexOf('#') + 1) : iri.substring(iri.lastIndexOf('/') + 1);
        return local.isBlank() ? iri : local;
    }

    // ── Draft publish three-way merge (baseline / ours / theirs) ─────────────

    public OWLOntology loadOntologyFromRdf(String rdfXml) throws OWLOntologyCreationException {
        OWLOntologyManager manager = OWLFormatConverter.createManagerWithSilentImports();
        OWLOntologyLoaderConfiguration config = new OWLOntologyLoaderConfiguration()
                .setMissingImportHandlingStrategy(MissingImportHandlingStrategy.SILENT);
        OWLOntology loaded = manager.loadOntologyFromOntologyDocument(
                new StringDocumentSource(rdfXml), config);
        OWLOntology clone = cloneAsAnonymousOntology(manager, loaded);
        headers.put(clone, loaded.getOntologyID());
        manager.removeOntology(loaded);
        return StableErrorNames.stabilise(StableAnonymousIndividuals.stabilise(StableAnonymousNodes.stabilise(clone)));
    }

    public OWLOntologyID headerOf(OWLOntology ontology) {
        OWLOntologyID remembered = headers.get(ontology);
        return remembered != null ? remembered : ontology.getOntologyID();
    }

    public OntologyHeaderMerge.Header header(OWLOntology ontology) {
        return OntologyHeaderMerge.Header.of(headerOf(ontology), ontology);
    }

    public Set<OWLAxiom> definingAxioms(OWLOntology ontology, IRI entityIRI) {
        return getDefiningAxioms(ontology, entityIRI);
    }

    public void withholdFromOntology(OWLOntology ontology, Set<OWLAnnotation> annotations,
                                     Set<OWLImportsDeclaration> imports, Set<OWLAxiom> axioms) {
        List<OWLOntologyChange> changes = new ArrayList<>();
        annotations.forEach(annotation -> changes.add(new RemoveOntologyAnnotation(ontology, annotation)));
        imports.forEach(declaration -> changes.add(new RemoveImport(ontology, declaration)));
        axioms.forEach(axiom -> changes.add(new RemoveAxiom(ontology, axiom)));
        if (!changes.isEmpty()) {
            ontology.getOWLOntologyManager().applyChanges(changes);
        }
    }

    public String saveOntologyToRdfXml(OWLOntology ontology) throws OWLOntologyStorageException {
        OWLOntologyID header = headerOf(ontology);
        if (OntologyHeaderMerge.isScratch(header.getOntologyIRI().orElse(null))) {
            header = new OWLOntologyID();
        }
        OWLOntologyID working = ontology.getOntologyID();
        if (header.equals(working)) {
            return renderRdfXml(ontology);
        }
        OWLOntologyManager manager = ontology.getOWLOntologyManager();
        manager.applyChange(new SetOntologyID(ontology, header));
        try {
            String rdf = renderRdfXml(ontology);
            return header.isAnonymous() ? withoutBareHeader(rdf) : rdf;
        } finally {
            manager.applyChange(new SetOntologyID(ontology, working));
        }
    }

    private static String renderRdfXml(OWLOntology ontology) throws OWLOntologyStorageException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ontology.getOWLOntologyManager().saveOntology(ontology, new RDFXMLDocumentFormat(), out);
        return out.toString(StandardCharsets.UTF_8);
    }

    private static String withoutBareHeader(String rdfXml) {
        try {
            org.eclipse.rdf4j.model.Model model = org.eclipse.rdf4j.rio.Rio.parse(
                    new java.io.StringReader(rdfXml), "", org.eclipse.rdf4j.rio.RDFFormat.RDFXML);
            List<org.eclipse.rdf4j.model.Resource> bare = model
                    .filter(null, org.eclipse.rdf4j.model.vocabulary.RDF.TYPE,
                            org.eclipse.rdf4j.model.vocabulary.OWL.ONTOLOGY)
                    .subjects().stream()
                    .filter(subject -> subject instanceof org.eclipse.rdf4j.model.BNode)
                    .filter(subject -> model.filter(subject, null, null).size() == 1)
                    .toList();
            if (bare.isEmpty()) {
                return rdfXml;
            }
            bare.forEach(subject -> model.remove(subject, null, null));
            java.io.StringWriter out = new java.io.StringWriter();
            org.eclipse.rdf4j.rio.Rio.write(model, out, org.eclipse.rdf4j.rio.RDFFormat.RDFXML);
            return out.toString();
        } catch (Exception e) {
            log.warn("[DRAFT-MERGE] Could not tidy the unnamed ontology header: {}", e.getMessage());
            return rdfXml;
        }
    }

    /**
     * Three-way merge for draft publish: start from {@code theirs} (current main),
     * apply the user's deltas from {@code ours} relative to {@code baseline},
     * resolving overlapping IRIs per {@code resolutions} (default MERGE).
     */
    public OWLOntology mergeDraftPublishThreeWay(OWLOntology baseline,
                                                 OWLOntology ours,
                                                 OWLOntology theirs,
                                                 Set<String> conflictEntityIris,
                                                 Map<String, ConflictResolution> resolutions)
            throws OWLOntologyCreationException {
        return mergeDraftPublishThreeWay(baseline, ours, theirs, conflictEntityIris, resolutions, header(baseline));
    }

    public OWLOntology mergeDraftPublishThreeWay(OWLOntology baseline,
                                                 OWLOntology ours,
                                                 OWLOntology theirs,
                                                 Set<String> conflictEntityIris,
                                                 Map<String, ConflictResolution> resolutions,
                                                 OntologyHeaderMerge.Header headerBaseline)
            throws OWLOntologyCreationException {
        OWLOntologyManager manager = theirs.getOWLOntologyManager();
        Set<String> touchedIris = collectTouchedIris(baseline, ours);
        Map<String, ConflictResolution> safeResolutions =
                resolutions != null ? resolutions : Collections.emptyMap();

        log.info("[DRAFT-MERGE] Three-way merge: {} touched IRIs, {} conflicts",
                touchedIris.size(), conflictEntityIris != null ? conflictEntityIris.size() : 0);

        for (String iriStr : touchedIris) {
            IRI iri = IRI.create(iriStr);
            Set<OWLAxiom> baseDefs = getDefiningAxioms(baseline, iri);
            Set<OWLAxiom> ourDefs = getDefiningAxioms(ours, iri);
            if (ourDefs.equals(baseDefs)) {
                continue;
            }

            if (conflictEntityIris != null && conflictEntityIris.contains(iriStr)) {
                ConflictResolution resolution = safeResolutions.get(iriStr);
                if (resolution == null) {
                    resolution = new ConflictResolution();
                    resolution.setAction(ResolutionAction.MERGE);
                }
                applyDraftConflictResolution(ours, theirs, iri, resolution, manager);
            } else {
                removeDefiningAxioms(theirs, iri, manager);
                addDefiningAxioms(ours, theirs, iri, manager);
            }
        }

        if (conflictEntityIris != null) {
            for (String iriStr : conflictEntityIris) {
                if (touchedIris.contains(iriStr) || OntologyHeaderMerge.isSectionKey(iriStr)) {
                    continue;
                }
                IRI iri = IRI.create(iriStr);
                ConflictResolution resolution = safeResolutions.get(iriStr);
                if (resolution == null) {
                    resolution = new ConflictResolution();
                    resolution.setAction(ResolutionAction.MERGE);
                }
                applyDraftConflictResolution(ours, theirs, iri, resolution, manager);
            }
        }

        OntologyHeaderMerge.Header oursHeader = header(ours);
        OntologyHeaderMerge.Header theirsHeader = header(theirs);
        headers.put(theirs, OntologyHeaderMerge.apply(headerBaseline, oursHeader, theirsHeader, theirs, safeResolutions));
        return theirs;
    }

    /**
     * Entities whose defining axioms differ between {@code baseline} and {@code modified}.
     * Public so both the publish (draft vs main) and pull (main vs draft) directions can
     * compute touched/conflict sets without duplicating the OWLAPI diff logic.
     */
    public Set<String> collectTouchedIris(OWLOntology baseline, OWLOntology ours) {
        Set<String> touched = new LinkedHashSet<>();
        Set<OWLEntity> allEntities = new LinkedHashSet<>(ours.getSignature());
        allEntities.addAll(baseline.getSignature());
        for (OWLEntity entity : allEntities) {
            if (entity.isBuiltIn()) {
                continue;
            }
            IRI iri = entity.getIRI();
            if (!getDefiningAxioms(baseline, iri).equals(getDefiningAxioms(ours, iri))) {
                touched.add(iri.toString());
            }
        }
        Set<String> ruleKeys = new LinkedHashSet<>(SwrlRuleKeys.keysIn(baseline));
        ruleKeys.addAll(SwrlRuleKeys.keysIn(ours));
        for (String key : ruleKeys) {
            if (!SwrlRuleKeys.rulesFor(baseline, key).equals(SwrlRuleKeys.rulesFor(ours, key))) {
                touched.add(key);
            }
        }
        return touched;
    }

    private void applyDraftConflictResolution(OWLOntology ours,
                                              OWLOntology target,
                                              IRI entityIRI,
                                              ConflictResolution resolution,
                                              OWLOntologyManager manager) {
        OWLDataFactory factory = manager.getOWLDataFactory();
        switch (resolution.getAction()) {
            case KEEP_SOURCE -> {
                removeDefiningAxioms(target, entityIRI, manager);
                addDefiningAxioms(ours, target, entityIRI, manager);
            }
            case KEEP_TARGET -> {
                // current main already has their version
            }
            case MERGE -> {
                if (SwrlRuleKeys.isKey(entityIRI.toString())) {
                    removeDefiningAxioms(target, entityIRI, manager);
                }
                addDefiningAxioms(ours, target, entityIRI, manager);
            }
            case RENAME_SOURCE -> {
                String suffix = resolution.getRenameSuffix() != null
                        ? resolution.getRenameSuffix() : "_draft";
                addEntityWithRename(ours, target, entityIRI, suffix, manager, factory);
            }
            case SKIP -> removeDefiningAxioms(target, entityIRI, manager);
        }
    }
}
