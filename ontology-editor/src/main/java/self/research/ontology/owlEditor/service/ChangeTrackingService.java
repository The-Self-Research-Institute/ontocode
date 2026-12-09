package self.research.ontology.owlEditor.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import self.research.ontology.owlEditor.model.OntologyChange;
import self.research.ontology.owlEditor.model.OntologyChange.ChangeType;
import self.research.ontology.owlEditor.repository.OntologyChangeRepository;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.*;
import java.util.stream.Collectors;

/**
 * Service for tracking changes made to ontologies.
 * Records all modifications for audit, history, and revert capabilities.
 */
@Service
public class ChangeTrackingService {

    private static final Logger log = LoggerFactory.getLogger(ChangeTrackingService.class);

    @Autowired
    private OntologyChangeRepository changeRepository;

    /**
     * Record a change to the ontology
     */
    public OntologyChange recordChange(OntologyChange change) {
        log.info("[SAVE] Recording change - type: {}, entityIRI: {}, oldValue: '{}', newValue: '{}'", 
            change.getChangeType(), 
            // change.getEntityIri(),
            change.getOldValue(),
            change.getNewValue());
        OntologyChange saved = changeRepository.save(change);
        log.info("[SAVE COMPLETE] Saved change ID: {}, oldValue: '{}', newValue: '{}'",
            saved.getId(),
            saved.getOldValue(),
            saved.getNewValue());
        log.info("Recorded change: {} by {} for project {}", 
            change.getChangeType(), 
            change.getUsername(), 
            change.getProjectId());
        return saved;
    }

    /**
     * Get change history for a project
     */
    public List<OntologyChange> getProjectHistory(String projectId, int limit) {
        Pageable pageable = PageRequest.of(0, limit);
        return changeRepository.findByProjectIdOrderByTimestampDesc(projectId, pageable);
    }

    /**
     * Get change history for a specific entity
     */
    public List<OntologyChange> getEntityHistory(String projectId, String entityIRI) {
        return changeRepository.findByProjectIdAndEntityIRIOrderByTimestampDesc(projectId, entityIRI);
    }

    /**
     * Get changes by user
     */
    public List<OntologyChange> getUserChanges(String projectId, String userId) {
        List<OntologyChange> allUserChanges = changeRepository.findByUserIdOrderByTimestampDesc(userId);
        return allUserChanges.stream()
            .filter(change -> change.getProjectId().equals(projectId))
            .collect(Collectors.toList());
    }

    /**
     * Get changes in time range
     */
    public List<OntologyChange> getChangesInRange(String projectId, LocalDateTime start, LocalDateTime end) {
        return changeRepository.findByProjectIdAndTimestampBetweenOrderByTimestampDesc(projectId, start, end);
    }

    /**
     * Get recent changes (last N changes)
     */
    public List<OntologyChange> getRecentChanges(String projectId, int count) {
        Pageable pageable = PageRequest.of(0, count);
        return changeRepository.findRecentChanges(projectId, pageable);
    }

    /**
     * Get changes by session (grouped changes)
     */
    public List<OntologyChange> getSessionChanges(String sessionId) {
        return changeRepository.findBySessionIdOrderByTimestampDesc(sessionId);
    }

    /**
     * Get changes by type
     */
    public List<OntologyChange> getChangesByType(String projectId, ChangeType changeType) {
        return changeRepository.findByProjectIdAndChangeTypeOrderByTimestampDesc(projectId, changeType);
    }

    /**
     * Get changes by category
     */
    public List<OntologyChange> getChangesByCategory(String projectId, String category) {
        return changeRepository.findByProjectIdAndChangeCategoryOrderByTimestampDesc(projectId, category);
    }

    /**
     * Get change statistics
     */
    public Map<String, Object> getChangeStatistics(String projectId) {
        List<OntologyChange> allChanges = changeRepository.findByProjectIdOrderByTimestampDesc(projectId);
        
        Map<String, Object> stats = new HashMap<>();
        stats.put("totalChanges", allChanges.size());
        stats.put("revertedChanges", allChanges.stream().filter(OntologyChange::isReverted).count());
        
        // Count by type
        Map<ChangeType, Long> byType = allChanges.stream()
            .collect(Collectors.groupingBy(OntologyChange::getChangeType, Collectors.counting()));
        stats.put("changesByType", byType);
        
        // Count by category
        Map<String, Long> byCategory = allChanges.stream()
            .filter(c -> c.getChangeCategory() != null)
            .collect(Collectors.groupingBy(OntologyChange::getChangeCategory, Collectors.counting()));
        stats.put("changesByCategory", byCategory);
        
        // Count by user
        Map<String, Long> byUser = allChanges.stream()
            .filter(c -> c.getUsername() != null)
            .collect(Collectors.groupingBy(OntologyChange::getUsername, Collectors.counting()));
        stats.put("changesByUser", byUser);
        
        // Most active day
        Map<String, Long> byDay = allChanges.stream()
            .collect(Collectors.groupingBy(
                c -> c.getTimestamp().toLocalDate().toString(),
                Collectors.counting()
            ));
        stats.put("changesByDay", byDay);
        
        // Recent activity (last 24 hours)
        LocalDateTime yesterday = LocalDateTime.now(ZoneOffset.UTC).minusDays(1);
        long recentChanges = allChanges.stream()
            .filter(c -> c.getTimestamp().isAfter(yesterday))
            .count();
        stats.put("changesLast24Hours", recentChanges);
        
        return stats;
    }

    /**
     * Compare two versions (find diff)
     */
    public List<OntologyChange> getChangesBetweenVersions(String projectId, 
                                                          LocalDateTime version1, 
                                                          LocalDateTime version2) {
        return changeRepository.findByProjectIdAndTimestampBetweenOrderByTimestampDesc(
            projectId, 
            version1, 
            version2
        );
    }

    /**
     * Delete all changes for a project
     */
    public void clearProjectHistory(String projectId) {
        changeRepository.deleteByProjectId(projectId);
        log.info("Cleared change history for project: {}", projectId);
    }

    /**
     * Export change history
     */
    public List<Map<String, Object>> exportChangeHistory(String projectId) {
        List<OntologyChange> changes = changeRepository.findByProjectIdOrderByTimestampDesc(projectId);
        
        return changes.stream()
            .map(this::changeToMap)
            .collect(Collectors.toList());
    }

    // Helper methods

    private Map<String, Object> changeToMap(OntologyChange change) {
        Map<String, Object> map = new HashMap<>();
        map.put("id", change.getId());
        map.put("timestamp", change.getTimestampIso());
        map.put("username", change.getUsername());
        map.put("changeType", change.getChangeType().toString());
        map.put("category", change.getChangeCategory());
        map.put("entityIRI", change.getEntityIRI());
        map.put("entityLabel", change.getEntityLabel());
        map.put("description", change.getDescription());
        map.put("reverted", change.isReverted());
        return map;
    }
}