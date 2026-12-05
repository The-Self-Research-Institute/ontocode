package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import self.research.ontology.owlEditor.document.ProjectDocument;
import self.research.ontology.owlEditor.repository.ProjectAccessRepository;
import self.research.ontology.owlEditor.repository.ProjectRepository;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class HealthImportEvidenceTest {

    private static final String A = "http://ex.org/a.owl";
    private static final String B = "http://ex.org/b.owl";
    private static final String C = "http://ex.org/c.owl";
    private static final String D = "http://ex.org/d.owl";

    private final ProjectRepository projects = mock(ProjectRepository.class);
    private final ProjectMetadataService metadata = new ProjectMetadataService(projects, mock(ProjectAccessRepository.class));

    private static Map<String, Object> stored(long revision, Object loaded, Object failed) {
        Map<String, Object> row = new HashMap<>();
        row.put("revision", revision);
        row.put("loaded", loaded);
        row.put("failed", failed);
        return Map.of(HealthImportEvidence.METADATA_KEY, row);
    }

    @Test
    void evidenceCountsOnlyForTheExactRevisionItWasRecordedFor() {
        HealthImportEvidence evidence = HealthImportEvidence.read(stored(7, List.of(A), List.of(B)), 7);
        assertEquals(Set.of(A), evidence.loaded());
        assertEquals(Set.of(B), evidence.failed());

        assertNull(HealthImportEvidence.read(stored(6, List.of(A), List.of()), 7));
        assertNull(HealthImportEvidence.read(null, 7));
        assertNull(HealthImportEvidence.read(Map.of(), 7));
        assertNull(HealthImportEvidence.read(Map.of(HealthImportEvidence.METADATA_KEY, "not a row"), 7));
        assertNull(HealthImportEvidence.read(Map.of(HealthImportEvidence.METADATA_KEY, Map.of("revision", "7")), 7));
    }

    @Test
    void unreadableOrOversizedIrisAreDroppedAndTheListIsCapped() {
        List<Object> loaded = new ArrayList<>(List.of("", " ", 42, "http://ex.org/" + "x".repeat(4100)));
        for (int i = 0; i < HealthImportEvidence.MAX_IMPORTS + 10; i++) {
            loaded.add("http://ex.org/i" + i);
        }
        HealthImportEvidence evidence = HealthImportEvidence.read(stored(1, loaded, "not a list"), 1);

        assertEquals(HealthImportEvidence.MAX_IMPORTS, evidence.loaded().size());
        assertTrue(evidence.loaded().contains("http://ex.org/i0"));
        assertTrue(evidence.failed().isEmpty());
    }

    @Test
    void persistKeepsOnlyClearOutcomesAndStampsTheRevisionAfterTheAppends() {
        Map<String, Object> resolution = Map.of(
                "loaded", List.of(A, B, C),
                "failed", Map.of(B, "timeout", D, "404"),
                "declaredOnly", List.of(C));
        when(projects.storeHealthImportResolution(anyString(), anyLong(), any())).thenReturn(true);

        HealthImportEvidence.persist(metadata, "p1", 10, resolution);

        ArgumentCaptor<Map<String, Object>> row = ArgumentCaptor.forClass(Map.class);
        verify(projects).storeHealthImportResolution(eq("p1"), eq(13L), row.capture());
        assertEquals(13L, row.getValue().get("revision"));
        assertEquals(Set.of(A), Set.copyOf((Set<?>) row.getValue().get("loaded")));
        assertEquals(Set.of(D), Set.copyOf((Set<?>) row.getValue().get("failed")));
    }

    @Test
    void persistStoresNothingWhenTheResolverLeftNothingClear() {
        HealthImportEvidence.persist(metadata, "p1", 1, Map.of("loaded", List.of(C), "failed", Map.of(),
                "declaredOnly", List.of(C)));
        HealthImportEvidence.persist(metadata, "p1", 1, Map.of("loaded", "not a list", "failed", Map.of()));
        HealthImportEvidence.persist(metadata, "p1", 1, Map.of("loaded", List.of(A)));

        verify(projects, never()).storeHealthImportResolution(anyString(), anyLong(), any());
    }

    @Test
    void projectMetadataHidesTheEvidenceFromClientsButHealthReadsItWithTheRevision() {
        ProjectDocument document = new ProjectDocument("p1", "Project", "p.owl");
        Map<String, Object> meta = new HashMap<>(stored(5, List.of(A), List.of()));
        meta.put("title", "Kept");
        document.setMetadata(meta);
        document.setStatus("READY");
        document.setMainGraphRevision(5L);
        when(projects.findById("p1")).thenReturn(Optional.of(document));

        Map<String, Object> visible = metadata.readMeta("p1").orElseThrow();
        assertFalse(visible.containsKey(HealthImportEvidence.METADATA_KEY));
        assertEquals("Kept", visible.get("title"));

        ProjectMetadataService.HealthSavedState state = metadata.readHealthSavedState("p1").orElseThrow();
        assertEquals("READY", state.status());
        assertEquals(5L, state.revision());
        assertEquals(Set.of(A), state.imports().loaded());

        document.setMetadata(Map.of("title", "Only"));
        document.setMainGraphRevision(null);
        assertEquals(Map.of("title", "Only"), metadata.readMeta("p1").orElseThrow());
        assertEquals(0L, metadata.readHealthSavedState("p1").orElseThrow().revision());
        assertNull(metadata.readHealthSavedState("p1").orElseThrow().imports());

        when(projects.storeHealthImportResolution("p1", 5L, Map.of())).thenReturn(true);
        assertTrue(metadata.storeHealthImportResolution("p1", 5L, Map.of()));
    }
}
