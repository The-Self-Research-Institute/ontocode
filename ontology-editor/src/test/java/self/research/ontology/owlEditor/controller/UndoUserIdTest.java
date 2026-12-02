package self.research.ontology.owlEditor.controller;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;
import self.research.ontology.owlEditor.service.ChangeRollbackService;
import self.research.ontology.owlEditor.service.UserUndoService.Identity;
import self.research.ontology.owlEditor.service.WorkspaceOwnershipService;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;

class UndoUserIdTest {

    private static RollbackRequestSupport support() {
        RollbackRequestSupport support = new RollbackRequestSupport(mock(WorkspaceOwnershipService.class));
        ReflectionTestUtils.setField(support, "desktopMode", false);
        return support;
    }

    private static MockHttpServletRequest signedIn(String claims) {
        MockHttpServletRequest request = new MockHttpServletRequest();
        String payload = Base64.getUrlEncoder().withoutPadding().encodeToString(claims.getBytes(StandardCharsets.UTF_8));
        request.addHeader("Authorization", "Bearer h." + payload + ".s");
        return request;
    }

    @Test
    void anUndoIsRecordedForTheUserIdAndStillMatchesOldEntriesRecordedByEmail() {
        Identity who = UndoIdentityResolver.resolve(support(),
                signedIn("{\"email\":\"ana@x.org\",\"userId\":\"u-ana\"}"), null);

        assertEquals("u-ana", who.primary());
        assertTrue(who.owns("u-ana"));
        assertTrue(who.owns("ana@x.org"));
    }

    @Test
    void aRollbackActorIsTheUserIdWithTheEmailAsTheDisplayName() {
        ChangeRollbackService.Actor actor = support().actor(
                signedIn("{\"email\":\"ana@x.org\",\"userId\":\"u-ana\"}"), Map.of());

        assertEquals("u-ana", actor.userId());
        assertEquals("ana@x.org", actor.username());
    }

    @Test
    void aTokenWithoutAUserIdStillUsesTheEmail() {
        ChangeRollbackService.Actor actor = support().actor(signedIn("{\"email\":\"ana@x.org\"}"), Map.of());

        assertEquals("ana@x.org", actor.userId());
    }
}
