package self.research.ontology.owlEditor.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import self.research.ontology.owlEditor.model.DraftChange;
import self.research.ontology.owlEditor.model.OntologyChange;
import self.research.ontology.owlEditor.service.spreadsheet.SpreadsheetImportDraftSupport;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

@Component
public class DraftChangeHistoryRecorder {

    private static final Logger log = LoggerFactory.getLogger(DraftChangeHistoryRecorder.class);

    private final ChangeTrackingService changeTrackingService;
    private final OntologyHistoryService historyService;

    public DraftChangeHistoryRecorder(ChangeTrackingService changeTrackingService,
                                      OntologyHistoryService historyService) {
        this.changeTrackingService = changeTrackingService;
        this.historyService = historyService;
    }

    private final Map<String, Set<String>> publishedEntities = new ConcurrentHashMap<>();

    private static String publishKey(String projectId, String userId) {
        return projectId + "::" + userId;
    }

    public java.util.List<String> draftChangeSetIds(String projectId, String userId) {
        try {
            return historyService.draftChangeSetIds(projectId, userId);
        } catch (Exception e) {
            log.warn("[DRAFT] Could not list draft change sets for project {} user {}: {}", projectId, userId, e.getMessage());
            return java.util.List.of();
        }
    }

    public boolean recordPrPublication(String projectId, String prId, String title, String authorName, String mergedBy, int changes) {
        try {
            historyService.recordEdit(projectId, mergedBy, mergedBy, RollbackWorkSupport.PR_PUBLISHED,
                    PrEntries.iriOf(prId), "Merged PR: " + title, null, null,
                    "Authored by " + authorName + ", merged by " + mergedBy + ": " + changes + " changes");
            return true;
        } catch (Exception e) {
            log.warn("[DRAFT] Could not record the merged PR {} for project {}: {}", prId, projectId, e.getMessage());
            return false;
        }
    }

    public void recordPrReversal(String projectId, String prId, String title, String revertedBy, int changeSets, String reason) {
        try {
            historyService.recordEdit(projectId, revertedBy, revertedBy, RollbackWorkSupport.PR_REVERTED,
                    PrEntries.iriOf(prId), "Reverted PR: " + title, null, null,
                    "Reverted by " + revertedBy + ": " + changeSets + " change sets undone. Reason: " + reason);
        } catch (Exception e) {
            log.warn("[DRAFT] Could not record the reverted PR {} for project {}: {}", prId, projectId, e.getMessage());
        }
    }

    public void tagPrPublishedRows(String projectId, java.util.List<String> changeSetIds, String prId,
                                   String authorId, java.time.LocalDateTime since) {
        try {
            historyService.tagPrPublishedRows(projectId, changeSetIds, prId, authorId, since);
        } catch (Exception e) {
            log.warn("[DRAFT] Could not tag the rows published by PR {} in project {}: {}", prId, projectId, e.getMessage());
        }
    }

    public void markChangeSetsPublished(String projectId, java.util.List<String> changeSetIds) {
        try {
            historyService.markChangeSetsPublished(projectId, changeSetIds);
        } catch (Exception e) {
            log.warn("[DRAFT] Could not mark the published change sets for project {}: {}", projectId, e.getMessage());
        }
    }

    public void markDiscarded(String projectId, String userId, java.util.Collection<String> keepChangeSetIds) {
        try {
            historyService.markDraftHistoryDiscarded(projectId, userId, keepChangeSetIds);
        } catch (Exception e) {
            log.warn("[DRAFT] Could not mark discarded draft history entries for project {} user {}: {}",
                    projectId, userId, e.getMessage());
        }
    }

    public void markDiscarded(String projectId, String userId) {
        try {
            historyService.markDraftHistoryDiscarded(projectId, userId);
        } catch (Exception e) {
            log.warn("[DRAFT] Could not mark discarded draft history entries for project {} user {}: {}",
                    projectId, userId, e.getMessage());
        }
    }

    public void markPublished(String projectId, String userId) {
        try {
            Set<String> iris = historyService.markDraftHistoryPublished(projectId, userId);
            if (iris != null && !iris.isEmpty()) {
                publishedEntities.put(publishKey(projectId, userId), iris);
            }
        } catch (Exception e) {
            log.warn("[DRAFT] Could not mark published draft history entries for project {} user {}: {}",
                    projectId, userId, e.getMessage());
        }
    }

    public int record(String projectId, List<DraftChange> drafts) {
        List<DraftChange> tracked = drafts.stream()
                .filter(draft -> !SpreadsheetImportDraftSupport.isImportSession(draft.getSessionId())
                        && !DraftMergeApplier.isMergeSession(draft.getSessionId()))
                .toList();
        int failures = 0;
        for (DraftChange draft : tracked) {
            try {
                recordTrackedChange(projectId, draft);
            } catch (Exception e) {
                failures++;
                log.error("[DRAFT] Failed to record a tracked change for draft {} on project {}: {}",
                        draft.getId(), projectId, e.getMessage());
            }
        }
        Map<String, List<DraftChange>> byEntity = groupByEntity(tracked.stream()
                .filter(draft -> !DraftTrackingService.isDescribed(draft))
                .toList());
        Set<String> alreadyRecorded = tracked.isEmpty() ? Set.of()
                : publishedEntities.getOrDefault(publishKey(projectId, tracked.get(0).getUserId()), Set.of());
        for (Map.Entry<String, List<DraftChange>> entry : byEntity.entrySet()) {
            if (alreadyRecorded.contains(entry.getKey())) {
                continue;
            }
            List<DraftChange> group = entry.getValue();
            try {
                recordBundledHistory(projectId, group);
            } catch (Exception e) {
                failures++;
                log.error("[DRAFT] Failed to record bundled history on project {}: {}", projectId, e.getMessage());
            }
        }
        if (!tracked.isEmpty()) {
            publishedEntities.remove(publishKey(projectId, tracked.get(0).getUserId()));
        }
        log.info("[DRAFT] Recorded {} changes to change tracking and GraphDB history ({} bundled entries, {} failed)",
                tracked.size(), byEntity.size(), failures);
        return failures;
    }

    private void recordTrackedChange(String projectId, DraftChange draft) {
        OntologyChange.ChangeType changeType = mapOperationToChangeType(draft.getOperationType());
        if (changeType == null) {
            return;
        }
        Map<String, Object> data = draft.getOperationData();
        String entityIri = (String) data.get("iri");
        String label = (String) data.get("label");
        String oldValue = stringOrNull(data.get("oldValue"));
        String newValue = newValueOf(data);

        log.info("[DRAFT] Recording change - operationType: {}, oldValue: '{}', newValue: '{}', entityIRI: {}",
                draft.getOperationType(), oldValue, newValue, entityIri);
        log.info("[DRAFT] Operation data keys: {}", data.keySet());

        OntologyChange change = new OntologyChange.Builder(projectId, draft.getUserId(), draft.getUsername(), changeType)
                .changeCategory(determineCategory(draft.getOperationType()))
                .entityIRI(entityIri)
                .entityLabel(label != null ? label : entityIri)
                .description(formatChangeDescription(draft))
                .sessionId(draft.getSessionId())
                .oldValue(oldValue)
                .newValue(newValue)
                .build();
        changeTrackingService.recordChange(change);
    }

    private static Map<String, List<DraftChange>> groupByEntity(List<DraftChange> drafts) {
        Map<String, List<DraftChange>> byEntity = new LinkedHashMap<>();
        for (DraftChange draft : drafts) {
            Object iri = draft.getOperationData().get("iri");
            String key = iri != null ? iri.toString() : ("__no_entity__:" + draft.getId());
            byEntity.computeIfAbsent(key, k -> new ArrayList<>()).add(draft);
        }
        return byEntity;
    }

    private void recordBundledHistory(String projectId, List<DraftChange> group) {
        DraftChange primary = group.stream()
                .filter(d -> d.getOperationType() != null
                        && (d.getOperationType().startsWith("create") || d.getOperationType().startsWith("delete")))
                .findFirst()
                .orElse(group.get(0));
        Map<String, Object> primaryData = primary.getOperationData();
        String entityIri = (String) primaryData.get("iri");
        String label = (String) primaryData.get("label");

        List<Map<String, String>> subChanges = new ArrayList<>();
        for (DraftChange draft : group) {
            if (draft != primary) {
                subChanges.add(toSubChangeMap(draft));
            }
        }
        addCreationParent(primary, primaryData, subChanges);
        String description = subChanges.isEmpty()
                ? formatChangeDescription(primary)
                : formatChangeDescription(primary) + " (" + subChanges.size() + " additional change"
                        + (subChanges.size() == 1 ? "" : "s") + ")";

        historyService.recordEdit(projectId, primary.getUserId(), primary.getUsername(), primary.getOperationType(),
                entityIri, label != null ? label : entityIri, stringOrNull(primaryData.get("oldValue")),
                newValueOf(primaryData), description, stringOrNull(primaryData.get("property")), subChanges, false);
    }

    private static void addCreationParent(DraftChange primary, Map<String, Object> data,
                                          List<Map<String, String>> subChanges) {
        String type = primary.getOperationType();
        String predicate;
        String parent;
        if ("createClass".equals(type)) {
            predicate = "http://www.w3.org/2000/01/rdf-schema#subClassOf";
            parent = stringOrNull(data.get("parent"));
        } else if ("createObjectProperty".equals(type) || "createDataProperty".equals(type)
                || "createAnnotationProperty".equals(type)) {
            predicate = "http://www.w3.org/2000/01/rdf-schema#subPropertyOf";
            parent = stringOrNull(data.get("parent"));
        } else {
            return;
        }
        if (parent == null || parent.isBlank() || "http://www.w3.org/2002/07/owl#Thing".equals(parent)) {
            return;
        }
        for (Map<String, String> existing : subChanges) {
            if (predicate.equals(existing.get("predicate")) && parent.equals(existing.get("newValue"))) {
                return;
            }
        }
        Map<String, String> sc = new HashMap<>();
        sc.put("predicate", predicate);
        sc.put("newValue", parent);
        sc.put("addition", "true");
        subChanges.add(0, sc);
    }

    private static String stringOrNull(Object value) {
        return value != null ? value.toString() : null;
    }

    private static String newValueOf(Map<String, Object> data) {
        return data.get("value") != null ? data.get("value").toString() : stringOrNull(data.get("newValue"));
    }

    private Map<String, String> toSubChangeMap(DraftChange draft) {
        Map<String, Object> data = draft.getOperationData();
        String opType = draft.getOperationType();
        boolean addition = opType == null || !(opType.startsWith("remove") || opType.startsWith("delete"));

        Map<String, String> subChange = new HashMap<>();
        subChange.put("addition", String.valueOf(addition));
        if (opType != null) {
            subChange.put("category", determineCategory(opType));
        }

        String predicate;
        if ("addSubClassOf".equals(opType) || "deleteSubClassOf".equals(opType)) {
            predicate = "http://www.w3.org/2000/01/rdf-schema#subClassOf";
            subChange.put(addition ? "newValue" : "oldValue", stringOrNull(data.get("parent")));
        } else if (data.get("property") != null) {
            predicate = data.get("property").toString();
            Object value = data.get("value") != null ? data.get("value") : data.get("newValue");
            if ((value == null || value.toString().isEmpty()) && data.get("target") != null) {
                value = data.get("target");
            }
            String valueStr = stringOrNull(value);
            boolean looksLikeIri = valueStr != null && (valueStr.startsWith("http://") || valueStr.startsWith("https://"));
            if (!looksLikeIri) {
                subChange.put("annotationProperty", predicate);
            }
            subChange.put(addition ? "newValue" : "oldValue", valueStr);
        } else {
            predicate = opType;
            Object value = "removeLogicalAxioms".equals(opType) ? "all"
                    : data.get("value") != null ? data.get("value") : data.get("newValue");
            subChange.put(addition ? "newValue" : "oldValue", stringOrNull(value));
        }
        subChange.put("predicate", predicate);
        return subChange;
    }

    private OntologyChange.ChangeType mapOperationToChangeType(String operationType) {
        return switch (operationType) {
            case "createClass" -> OntologyChange.ChangeType.ADD_CLASS;
            case "deleteClass" -> OntologyChange.ChangeType.REMOVE_CLASS;
            case "updateClassLabel" -> OntologyChange.ChangeType.RENAME_CLASS;
            case "createIndividual" -> OntologyChange.ChangeType.ADD_INDIVIDUAL;
            case "deleteIndividual" -> OntologyChange.ChangeType.REMOVE_INDIVIDUAL;
            case "createObjectProperty" -> OntologyChange.ChangeType.ADD_OBJECT_PROPERTY;
            case "deleteObjectProperty" -> OntologyChange.ChangeType.REMOVE_OBJECT_PROPERTY;
            case "createDataProperty" -> OntologyChange.ChangeType.ADD_DATA_PROPERTY;
            case "deleteDataProperty" -> OntologyChange.ChangeType.REMOVE_DATA_PROPERTY;
            case "addAnnotation" -> OntologyChange.ChangeType.ADD_ANNOTATION;
            case "updateAnnotation" -> OntologyChange.ChangeType.MODIFY_ANNOTATION;
            case "deleteAnnotation" -> OntologyChange.ChangeType.REMOVE_ANNOTATION;
            case "addSubClassOf" -> OntologyChange.ChangeType.ADD_SUBCLASS;
            case "deleteSubClassOf" -> OntologyChange.ChangeType.REMOVE_SUBCLASS;
            case "addEquivalentClass", "deleteEquivalentClass", "addDisjointWith", "deleteDisjointWith" -> OntologyChange.ChangeType.ADD_AXIOM;
            case "addPropertyDomain" -> OntologyChange.ChangeType.ADD_DOMAIN;
            case "deletePropertyDomain" -> OntologyChange.ChangeType.REMOVE_DOMAIN;
            case "addPropertyRange" -> OntologyChange.ChangeType.ADD_RANGE;
            case "deletePropertyRange" -> OntologyChange.ChangeType.REMOVE_RANGE;
            case "addSubPropertyOf", "deleteSubPropertyOf" -> OntologyChange.ChangeType.ADD_AXIOM;
            default -> OntologyChange.ChangeType.OTHER;
        };
    }

    private String determineCategory(String operationType) {
        if (operationType.contains("Class")) {
            return "CLASS";
        }
        if (operationType.contains("Individual")) {
            return "INDIVIDUAL";
        }
        if (operationType.contains("Property")) {
            return "PROPERTY";
        }
        if (operationType.contains("Annotation")) {
            return "ANNOTATION";
        }
        if (operationType.contains("Axiom")) {
            return "AXIOM";
        }
        return "OTHER";
    }

    private String formatChangeDescription(DraftChange draft) {
        Map<String, Object> data = draft.getOperationData();
        String label = (String) data.get("label");
        String iri = (String) data.get("iri");
        String displayName = label != null ? label : iri;

        return switch (draft.getOperationType()) {
            case "createClass" -> "Created class: " + displayName;
            case "deleteClass" -> "Deleted class: " + displayName;
            case "updateClassLabel" -> "Updated label: " + displayName;
            case "createIndividual" -> "Created individual: " + displayName;
            case "deleteIndividual" -> "Deleted individual: " + displayName;
            case "createObjectProperty" -> "Created property: " + displayName;
            case "deleteObjectProperty" -> "Deleted property: " + displayName;
            case "createDataProperty" -> "Created data property: " + displayName;
            case "deleteDataProperty" -> "Deleted data property: " + displayName;
            case "createAnnotationProperty" -> "Created annotation property: " + displayName;
            case "deleteAnnotationProperty" -> "Deleted annotation property: " + displayName;
            case "addAnnotation" -> "Added annotation to: " + displayName;
            case "updateAnnotation" -> "Updated annotation for: " + displayName;
            case "deleteAnnotation" -> "Removed annotation from: " + displayName;
            case "addSubClassOf" -> "Added subclass axiom for: " + displayName;
            case "deleteSubClassOf" -> "Removed subclass axiom from: " + displayName;
            case "addEquivalentClass" -> "Added equivalent class for: " + displayName;
            case "deleteEquivalentClass" -> "Removed equivalent class from: " + displayName;
            case "addDisjointWith" -> "Added disjoint axiom for: " + displayName;
            case "deleteDisjointWith" -> "Removed disjoint axiom from: " + displayName;
            default -> "Modified: " + displayName;
        };
    }
}
