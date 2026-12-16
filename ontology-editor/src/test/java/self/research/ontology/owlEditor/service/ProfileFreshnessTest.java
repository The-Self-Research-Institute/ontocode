package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ProfileFreshnessTest {

    private MainGraphRevisionService revisions;
    private StorageManager storage;
    private SparqlDatasetService datasets;
    private ProfileFreshness freshness;

    @BeforeEach
    void setUp() {
        revisions = mock(MainGraphRevisionService.class);
        storage = mock(StorageManager.class);
        datasets = mock(SparqlDatasetService.class);
        freshness = new ProfileFreshness();
        ReflectionTestUtils.setField(freshness, "revisions", revisions);
        ReflectionTestUtils.setField(freshness, "storageManager", storage);
        ReflectionTestUtils.setField(freshness, "datasetService", datasets);
    }

    private static Map<String, Object> saved(Object revision) {
        return revision == null
                ? Map.of("jobType", "PROFILE_CHECK", "projectId", "p1", "scope", "saved", "revisionCurrent", true)
                : Map.of("jobType", "PROFILE_CHECK", "projectId", "p1", "scope", "saved", "ontologyRevision", revision,
                        "revisionCurrent", true);
    }

    private static Map<String, Object> draft(String version) {
        return Map.of("jobType", "PROFILE_CHECK", "projectId", "p1", "scope", "draft", "privateOwner", "u1",
                "draftVersion", version, "revisionCurrent", true);
    }

    @Test
    void aSavedReportStaysCurrentWhileTheRevisionIsTheSame() {
        when(revisions.getRevision("p1")).thenReturn(5L);
        assertEquals(true, freshness.refresh(saved(5L)).get("revisionCurrent"));
    }

    @Test
    void aSavedReportTurnsStaleAfterAnotherSave() {
        when(revisions.getRevision("p1")).thenReturn(6L);
        assertEquals(false, freshness.refresh(saved(5)).get("revisionCurrent"));
    }

    @Test
    void aDraftReportTurnsStaleAfterADraftEdit() {
        when(storage.getDraftGraphVersion("p1", "u1")).thenReturn(3L, 4L);
        when(datasets.getDraftWriteStamp("p1", "u1")).thenReturn(9L);
        String checked = InstanceStamp.draftVersion(3, 9);

        assertEquals(true, freshness.refresh(draft(checked)).get("revisionCurrent"));
        assertEquals(false, freshness.refresh(draft(checked)).get("revisionCurrent"));
    }

    @Test
    void aDraftReportTurnsStaleWhenOnlyTheWriteStampMoves() {
        when(storage.getDraftGraphVersion("p1", "u1")).thenReturn(3L);
        when(datasets.getDraftWriteStamp("p1", "u1")).thenReturn(10L);

        assertEquals(false, freshness.refresh(draft(InstanceStamp.draftVersion(3, 9))).get("revisionCurrent"));
    }

    @Test
    void whenTheCheckedVersionIsUnknownNoClaimIsMade() {
        assertFalse(freshness.refresh(saved(null)).containsKey("revisionCurrent"));
        Map<String, Object> noOwner = Map.of("jobType", "PROFILE_CHECK", "projectId", "p1", "scope", "draft",
                "draftVersion", "x", "revisionCurrent", true);
        assertFalse(freshness.refresh(noOwner).containsKey("revisionCurrent"));
    }

    @Test
    void ifTheCurrentVersionCannotBeReadNoClaimIsMade() {
        when(revisions.getRevision("p1")).thenThrow(new IllegalStateException("down"));
        assertFalse(freshness.refresh(saved(5L)).containsKey("revisionCurrent"));
    }

    @Test
    void otherJobsAreReturnedUntouched() {
        Map<String, Object> classify = Map.of("jobType", "REASONER_CLASSIFY", "projectId", "p1");
        assertSame(classify, freshness.refresh(classify));
    }
}
