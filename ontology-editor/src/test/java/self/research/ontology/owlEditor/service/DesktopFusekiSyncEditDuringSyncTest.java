package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ScheduledFuture;

import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class DesktopFusekiSyncEditDuringSyncTest {

    private final ProjectImportService imports = mock(ProjectImportService.class);
    private final SparqlDatasetService datasets = mock(SparqlDatasetService.class);
    private final DesktopFusekiSyncScheduler scheduler = new DesktopFusekiSyncScheduler(imports, datasets);

    @SuppressWarnings("unchecked")
    private ScheduledFuture<?> scheduledFor(String projectId) {
        return ((ConcurrentHashMap<String, ScheduledFuture<?>>) ReflectionTestUtils.getField(scheduler, "scheduled")).get(projectId);
    }

    @Test
    void aSyncThatLeavesNewerEditsPendingSchedulesAnotherSync() {
        when(imports.isFusekiSyncPending("p")).thenReturn(true);
        when(datasets.isFusekiReachable()).thenReturn(true);
        when(imports.syncProjectToFuseki("p")).thenReturn(Map.of("synced", true));

        ReflectionTestUtils.invokeMethod(scheduler, "runSync", "p");

        ScheduledFuture<?> next = scheduledFor("p");
        assertNotNull(next);
        next.cancel(false);
    }

    @Test
    void aSyncThatClearedEverythingSchedulesNothingMore() {
        when(imports.isFusekiSyncPending("p")).thenReturn(true, false);
        when(datasets.isFusekiReachable()).thenReturn(true);
        when(imports.syncProjectToFuseki("p")).thenReturn(Map.of("synced", true));

        ReflectionTestUtils.invokeMethod(scheduler, "runSync", "p");

        assertNull(scheduledFor("p"));
    }
}
