package self.research.ontology.owlEditor.service;

import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;
import java.util.regex.Matcher;

import com.fasterxml.jackson.databind.JsonNode;

import lombok.extern.slf4j.Slf4j;

@Slf4j
class OpenProjectLookupResolver {

    private static final Pattern TRAILING_NUMBER = Pattern.compile("-(\\d+)$");

    private final OpenProjectService owner;
    private final Map<String, Map<String, String>> typeCacheByProject = new ConcurrentHashMap<>();
    private final Map<String, String> priorityCache = new HashMap<>();
    private final Map<String, String> statusCache = new HashMap<>();
    private final Map<String, Optional<String>> parentIdCache = new ConcurrentHashMap<>();
    

    OpenProjectLookupResolver(OpenProjectService owner) {
        this.owner = owner;
    }

    
    String resolveTypeHref(String issueType) {
        return resolveTypeHref(owner.projectId, issueType);
    }

 
    String resolveTypeHref(String projectRef, String issueType) {
        Map<String, String> types = typesFor(projectRef);
        String preferred = types.get(issueType == null ? "" : issueType.trim().toLowerCase());
        if (preferred != null) {
            return preferred;
        }
        String fallback = types.get(owner.defaultType.trim().toLowerCase());
        if (fallback == null) {
            throw new IllegalStateException("OpenProject type not found for \"" + issueType + "\" in project " + projectRef
                    + ". Available: " + types.keySet());
        }
        log.warn("OpenProject type \"{}\" not enabled on project {}; falling back to \"{}\"", issueType, projectRef, owner.defaultType);
        return fallback;
    }

    
    private Map<String, String> typesFor(String projectRef) {
        Map<String, String> cached = typeCacheByProject.get(projectRef);
        if (cached != null) {
            return cached;
        }
        Map<String, String> fetched = toHrefMap(owner.fetch(owner.hostUrl() + "/api/v3/projects/" + owner.encode(projectRef) + "/types"));
        if (!fetched.isEmpty()) {
            typeCacheByProject.put(projectRef, fetched);
        }
        return fetched;
    }

    String resolvePriorityHref(String priority) {
        if (priorityCache.isEmpty()) {
            priorityCache.putAll(toHrefMap(owner.fetch(owner.hostUrl() + "/api/v3/priorities")));
        }
        String href = priorityCache.get(priority.trim().toLowerCase());
        if (href == null) {
            log.warn("OpenProject priority \"{}\" not found on this instance ({}); leaving priority unset", priority, priorityCache.keySet());
        }
        return href;
    }

    String resolveStatusHref() {
        if (owner.configuredStatus == null || owner.configuredStatus.isBlank()) {
            return null;
        }
        if (statusCache.isEmpty()) {
            statusCache.putAll(toHrefMap(owner.fetch(owner.hostUrl() + "/api/v3/statuses")));
        }
        String href = statusCache.get(owner.configuredStatus.trim().toLowerCase());
        if (href == null) {
            log.warn("openproject.status=\"{}\" does not match any OpenProject status ({}); the type default will be used", owner.configuredStatus, statusCache.keySet());
        }
        return href;
    }

        
    String resolveParentId() {
        return resolveParentId(owner.configuredParentId);
    }

   
    String resolveParentId(String parentRef) {
        String configured = parentRef == null ? "" : parentRef.trim();
        if (configured.isEmpty()) {
            return null;
        }
        return parentIdCache.computeIfAbsent(configured, this::lookupParentId).orElse(null);
    }

    private Optional<String> lookupParentId(String configured) {
        if (configured.matches("[0-9]+")) {
            return Optional.of(configured);
        }
        try {
            JsonNode data = owner.fetch(owner.hostUrl() + "/api/v3/work_packages/" + owner.encode(configured));
            String id = String.valueOf(data.path("id").asInt());
            log.info("OpenProject parent \"{}\" resolved to work package {}", configured, id);
            return Optional.of(id);
        } catch (Exception e) {
            Matcher matcher = TRAILING_NUMBER.matcher(configured);
            if (matcher.find()) {
                String trailingId = matcher.group(1);
                log.warn("OpenProject parent \"{}\" could not be looked up ({}); assuming work package {} from the identifier suffix. Configure the numeric id to remove this guess.",
                        configured, owner.describeError(e), trailingId);
                return Optional.of(trailingId);
            }
            log.error("OpenProject parent \"{}\" could not be resolved to a numeric work package id ({}). Work packages will be created without a parent.",
                    configured, owner.describeError(e));
            return Optional.empty();
        }
    }

    private static Map<String, String> toHrefMap(JsonNode collection) {
        Map<String, String> map = new HashMap<>();
        if (collection == null) {
            return map;
        }
        for (JsonNode element : collection.path("_embedded").path("elements")) {
            String name = element.path("name").asText(null);
            String href = element.path("_links").path("self").path("href").asText(null);
            if (name != null && href != null) {
                map.put(name.trim().toLowerCase(), href);
            }
        }
        return map;
    }
}
