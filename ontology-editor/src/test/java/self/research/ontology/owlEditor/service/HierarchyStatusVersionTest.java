package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import self.research.ontology.owlEditor.document.HierarchySnapshotDoc;
import self.research.ontology.owlEditor.hierarchy.HierarchyAlgorithmVersion;

import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class HierarchyStatusVersionTest {

    private Map<String, Object> status(String algorithmVersion) {
        HierarchySnapshotDoc doc = new HierarchySnapshotDoc();
        doc.setStatus(HierarchySnapshotDoc.Status.READY);
        doc.setAlgorithmVersion(algorithmVersion);
        doc.setMeta(Map.of("individualCount", 500));
        HierarchySnapshotStore store = mock(HierarchySnapshotStore.class);
        when(store.findById("p1")).thenReturn(Optional.of(doc));
        HierarchyIndexService service = new HierarchyIndexService(store, mock(HierarchySnapshotBuildService.class), Runnable::run);
        ReflectionTestUtils.setField(service, "snapshotEnabled", true);
        return service.statusPayload("p1");
    }

    @Test
    void aSnapshotFromAnOlderVersionIsNotReadyAndItsCountsAreNotReported() {
        Map<String, Object> body = status("v1-old");

        assertFalse((Boolean) body.get("hierarchyReady"));
        assertEquals("none", body.get("hierarchyEngine"));
        assertFalse(body.containsKey("individualCount"));
    }

    @Test
    void aCurrentSnapshotReportsItsCounts() {
        Map<String, Object> body = status(HierarchyAlgorithmVersion.CURRENT);

        assertTrue((Boolean) body.get("hierarchyReady"));
        assertEquals(500, body.get("individualCount"));
    }
}
