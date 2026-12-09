package self.research.ontology.owlEditor.service;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

record HealthImportEvidence(Set<String> loaded, Set<String> failed) {
    static final String METADATA_KEY = "healthImportResolution";
    static final int MAX_IMPORTS = 50;
    private static final int MAX_IRI_LENGTH = 4096;

    static HealthImportEvidence read(Map<String, Object> metadata, long revision) {
        if (metadata == null || !(metadata.get(METADATA_KEY) instanceof Map<?, ?> row)
                || !(row.get("revision") instanceof Number stamp) || stamp.longValue() != revision) return null;
        return new HealthImportEvidence(iris(row.get("loaded")), iris(row.get("failed")));
    }

    static void persist(ProjectMetadataService metadata, String projectId, long initialRevision,
                        Map<String, Object> resolution) {
        if (!(resolution.get("loaded") instanceof List<?> loadedEntries)
                || !(resolution.get("failed") instanceof Map<?, ?> failures)) return;
        long revision = initialRevision + loadedEntries.size();
        var resolved = iris(loadedEntries);
        var unresolved = iris(resolution.get("declaredOnly"));
        var loaded = new LinkedHashSet<>(resolved);
        var failed = new LinkedHashSet<>(iris(failures.keySet()));
        loaded.removeAll(failed);
        failed.removeAll(resolved);
        loaded.removeAll(unresolved);
        failed.removeAll(unresolved);
        if (loaded.isEmpty() && failed.isEmpty()) return;
        metadata.storeHealthImportResolution(projectId, revision, Map.of(
                "revision", revision, "loaded", loaded, "failed", failed));
    }

    private static Set<String> iris(Object values) {
        if (!(values instanceof Iterable<?> entries)) return Set.of();
        var result = new LinkedHashSet<String>();
        for (Object entry : entries) {
            if (entry instanceof String iri && !iri.isBlank() && iri.length() <= MAX_IRI_LENGTH) result.add(iri);
            if (result.size() == MAX_IMPORTS) break;
        }
        return Set.copyOf(result);
    }
}

