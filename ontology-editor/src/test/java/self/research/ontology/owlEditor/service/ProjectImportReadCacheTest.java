package self.research.ontology.owlEditor.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.InOrder;
import org.springframework.core.task.AsyncTaskExecutor;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.test.util.ReflectionTestUtils;
import self.research.ontology.owlEditor.model.ImportQueueItem;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Optional;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ProjectImportReadCacheTest {

    @TempDir
    private Path dir;

    @Test
    void afterAnImportNobodyIsShownTheOldClassesAnyMore() throws Exception {
        SparqlDatasetService data = mock(SparqlDatasetService.class);
        ProjectMetadataService metadata = mock(ProjectMetadataService.class);
        StorageManager storage = mock(StorageManager.class);
        when(metadata.readStatus("p")).thenReturn(Optional.empty());
        when(storage.resolveProjectFile(eq("p"), anyString())).thenReturn(dir.resolve("project").resolve("ontology.current.ttl"));
        when(data.directHttpUpload(eq("p"), any(), any(), anyLong(), any(), any())).thenReturn(true);
        ProjectImportService imports = new ProjectImportService(mock(AsyncTaskExecutor.class), task -> { }, data,
                mock(OntologyIndexService.class), metadata, storage, mock(SimpMessagingTemplate.class), mock(ImportQueueManager.class),
                mock(ImportTimeEstimator.class), mock(OntologyHistoryService.class));
        Path file = Files.writeString(dir.resolve("new.ttl"), "<http://x/A> a <http://www.w3.org/2002/07/owl#Class> .");
        ImportQueueItem item = ImportQueueItem.builder().projectId("p").owlFile(file).build();

        ReflectionTestUtils.invokeMethod(imports, "runImport", item, 1L);

        InOrder order = inOrder(data, metadata);
        order.verify(data).directHttpUpload(eq("p"), any(), any(), anyLong(), any(), any());
        order.verify(data).raisePublicReadStamp("p");
        order.verify(metadata).writeStatus(eq("p"), argThat(status -> status.filename() != null && "COMPLETED".equals(status.status())));
        verify(data, never()).evictPublicReadCache("p");
    }
}
