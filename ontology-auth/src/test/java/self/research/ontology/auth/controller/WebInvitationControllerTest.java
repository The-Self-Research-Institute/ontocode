package self.research.ontology.auth.controller;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class WebInvitationControllerTest {

    private final WebInvitationController controller = new WebInvitationController();

    @ParameterizedTest
    @ValueSource(strings = {"0123456789abcdef0123456789abcdef", "123e4567-e89b-12d3-a456-426614174000"})
    void aRealTokenShowsTheOpenInVsCodeLink(String token) {
        ResponseEntity<String> response = controller.handleInviteRedirect(token);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertTrue(response.getBody().contains("href=\"vscode://SelfResearchInstitute.ontocode-studio/invite?token=" + token + "\""));
        assertFalse(response.getBody().contains("<script"));
        assertEquals("default-src 'none'; style-src 'unsafe-inline'",
                response.getHeaders().getFirst("Content-Security-Policy"));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "<script>alert(1)</script>",
            "';alert(1)//",
            "abc\"><img src=x onerror=alert(1)>",
            "short",
            "has space in it 123",
            "0123456789abcdef0123456789abcdef&x=1",
            ""})
    void aTokenWithOtherCharactersIsRefusedAndNeverEchoed(String token) {
        ResponseEntity<String> response = controller.handleInviteRedirect(token);

        assertEquals(HttpStatus.BAD_REQUEST, response.getStatusCode());
        assertNotNull(response.getBody());
        assertFalse(response.getBody().contains("alert"));
        assertFalse(response.getBody().contains(token.isEmpty() ? "vscode://" : token));
    }

    @ParameterizedTest
    @NullSource
    void aMissingTokenIsRefused(String token) {
        assertEquals(HttpStatus.BAD_REQUEST, controller.handleInviteRedirect(token).getStatusCode());
    }

    @Test
    void aTokenOver128CharactersIsRefused() {
        assertEquals(HttpStatus.BAD_REQUEST, controller.handleInviteRedirect("a".repeat(129)).getStatusCode());
    }
}
