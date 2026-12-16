package self.research.ontology.owlEditor.controller;

import org.junit.jupiter.api.Test;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;
import self.research.ontology.owlEditor.config.EditorApiAuthInterceptor;
import self.research.ontology.owlEditor.document.GraphView;
import self.research.ontology.owlEditor.repository.GraphViewRepository;

import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class SharedGraphViewControllerTest {

    private final GraphViewRepository repository = mock(GraphViewRepository.class);
    private final SharedGraphViewController controller = new SharedGraphViewController(repository);

    private MockHttpServletRequest signedIn() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setAttribute(EditorApiAuthInterceptor.VERIFIED_USER_ID_ATTRIBUTE, "user-1");
        request.setAttribute(EditorApiAuthInterceptor.VERIFIED_EMAIL_ATTRIBUTE, "a@b.c");
        return request;
    }

    @Test
    void createsAShareCodeAndStoresTheState() {
        when(repository.insert(any())).thenAnswer(inv -> inv.getArgument(0));
        var response = controller.create("p--f", Map.of("state", Map.of("visualizationType", "vowl")), signedIn());

        assertThat(response.getStatusCode().value()).isEqualTo(200);
        String code = (String) response.getBody().get("shareCode");
        assertThat(code).hasSize(12);
        verify(repository).insert(argThat(view -> view.getProjectId().equals("p--f")
                && view.getCreatedByUserId().equals("user-1")
                && view.getShareCode().equals(code)
                && "vowl".equals(view.getState().get("visualizationType"))));
    }

    @Test
    void returnsTheFullLinkWhenTheWebAddressIsSet() {
        ReflectionTestUtils.setField(controller, "webUrl", "https://app.example.com/");
        when(repository.insert(any())).thenAnswer(inv -> inv.getArgument(0));
        var body = controller.create("p--f", Map.of("state", Map.of("a", 1)), signedIn()).getBody();

        assertThat(body.get("link")).isEqualTo("https://app.example.com/?graphProject=p--f&graphCode=" + body.get("shareCode"));
    }

    @Test
    void leavesTheLinkOutWhenTheWebAddressIsNotSet() {
        when(repository.insert(any())).thenAnswer(inv -> inv.getArgument(0));
        var body = controller.create("p--f", Map.of("state", Map.of("a", 1)), signedIn()).getBody();

        assertThat(body).containsKey("shareCode").doesNotContainKey("link");
    }

    @Test
    void retriesWhenTheShareCodeClashes() {
        when(repository.insert(any())).thenThrow(new DuplicateKeyException("dup")).thenAnswer(inv -> inv.getArgument(0));
        var response = controller.create("p--f", Map.of("state", Map.of("a", 1)), signedIn());

        assertThat(response.getStatusCode().value()).isEqualTo(200);
        verify(repository, times(2)).insert(any());
    }

    @Test
    void rejectsMissingStateAndUnsignedCallers() {
        assertThat(controller.create("p--f", Map.of(), signedIn()).getStatusCode().value()).isEqualTo(400);
        assertThat(controller.create("p--f", Map.of("state", Map.of("a", 1)), new MockHttpServletRequest())
                .getStatusCode().value()).isEqualTo(401);
        verify(repository, never()).insert(any());
    }

    @Test
    void rejectsTooLargeBodies() {
        MockHttpServletRequest request = signedIn();
        request.setContent(new byte[(int) SharedGraphViewController.MAX_STATE_BYTES + 1]);
        assertThat(controller.create("p--f", Map.of("state", Map.of("a", 1)), request).getStatusCode().value())
                .isEqualTo(413);
    }

    @Test
    void returnsTheStateOnlyForTheSameProject() {
        GraphView view = new GraphView("id", "CODE", "p--f", null, "user-1", Map.of("a", 1), null);
        when(repository.findByShareCode("CODE")).thenReturn(Optional.of(view));

        assertThat(controller.get("p--f", "CODE").getBody()).containsEntry("state", Map.of("a", 1));
        assertThat(controller.get("other--f", "CODE").getStatusCode().value()).isEqualTo(404);
        assertThat(controller.get("p--f", "MISSING").getStatusCode().value()).isEqualTo(404);
    }
}
