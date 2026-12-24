package self.research.ontology.plugins.controller;

import org.junit.jupiter.api.Test;
import org.springframework.http.ResponseEntity;
import org.springframework.test.util.ReflectionTestUtils;
import self.research.ontology.plugins.service.ReasonerWorkerClient;

import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ReasonerTaskOwnershipTest {

    @SuppressWarnings("unchecked")
    private ReasonerController controllerWithTask(String taskId, String projectId) {
        ReasonerController controller = new ReasonerController();
        Map<String, Map<String, Object>> tasks =
                (Map<String, Map<String, Object>>) ReflectionTestUtils.getField(controller, "classifyTasks");
        Map<String, Object> info = new ConcurrentHashMap<>();
        info.put("status", "COMPLETED");
        info.put("projectId", projectId);
        info.put("classHierarchy", "secret-hierarchy");
        tasks.put(taskId, info);
        return controller;
    }

    @Test
    void statusOfATaskIsOnlyVisibleThroughItsOwnProject() {
        ReasonerController controller = controllerWithTask("t1", "proj-a");

        ResponseEntity<Map<String, Object>> other = controller.classifyStatus("proj-b", "t1");
        ResponseEntity<Map<String, Object>> own = controller.classifyStatus("proj-a", "t1");

        assertEquals(404, other.getStatusCode().value());
        assertTrue(!other.getBody().containsKey("classHierarchy"));
        assertEquals(200, own.getStatusCode().value());
        assertEquals("secret-hierarchy", own.getBody().get("classHierarchy"));
    }

    @Test
    void cancellingATaskThroughAnotherProjectIsRefused() {
        ReasonerController controller = controllerWithTask("t1", "proj-a");

        Map<String, Object> other = controller.cancelClassify("proj-b", "t1").getBody();
        Map<String, Object> own = controller.cancelClassify("proj-a", "t1").getBody();

        assertEquals(false, other.get("cancelled"));
        assertEquals("No running classification found for this task", other.get("message"));
        assertEquals("Classification already finished", own.get("message"));
    }

    @Test
    void aWorkerJobOfAnotherProjectIsNotReturned() {
        ReasonerController controller = new ReasonerController();
        ReasonerWorkerClient worker = mock(ReasonerWorkerClient.class);
        Map<String, Object> remote = new HashMap<>();
        remote.put("jobId", "j1");
        remote.put("projectId", "proj-a");
        remote.put("status", "COMPLETED");
        when(worker.getJob("j1")).thenReturn(remote);
        ReflectionTestUtils.setField(controller, "reasonerWorkerEnabled", true);
        ReflectionTestUtils.setField(controller, "reasonerWorkerClient", worker);

        assertEquals(404, controller.classifyStatus("proj-b", "j1").getStatusCode().value());
        assertEquals(200, controller.classifyStatus("proj-a", "j1").getStatusCode().value());
    }
}
