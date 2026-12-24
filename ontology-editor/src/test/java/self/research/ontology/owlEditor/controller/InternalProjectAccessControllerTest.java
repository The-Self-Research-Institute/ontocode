package self.research.ontology.owlEditor.controller;

import org.junit.jupiter.api.Test;
import org.springframework.http.ResponseEntity;
import self.research.ontology.owlEditor.service.ProjectAccessService;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class InternalProjectAccessControllerTest {

    private final ProjectAccessService service = mock(ProjectAccessService.class);
    private final InternalProjectAccessController controller = new InternalProjectAccessController(service);

    @Test
    void reportsAccessForAMemberAndNoAccessForAStranger() {
        when(service.hasProjectAccess("p1", "u-member", "member@x.org")).thenReturn(true);
        when(service.hasProjectAccess("p1", null, "mallory@x.org")).thenReturn(false);

        ResponseEntity<Map<String, Object>> member = controller.access("p1", "member@x.org", "u-member");
        ResponseEntity<Map<String, Object>> stranger = controller.access("p1", "mallory@x.org", null);

        assertEquals(true, member.getBody().get("allowed"));
        assertEquals(false, stranger.getBody().get("allowed"));
    }
}
