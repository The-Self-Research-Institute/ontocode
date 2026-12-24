package self.research.ontology.auth.service;

import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import self.research.ontology.common.db.LoginSessions;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class AuthSessionsTest {
    final MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/auth/login");
    final MockHttpServletResponse response = new MockHttpServletResponse();
    final LoginSessions store = mock(LoginSessions.class);
    final AuthSessions sessions = new AuthSessions(store, request, response);
    final String key = Base64.getEncoder().encodeToString(UUID.randomUUID().toString().getBytes());

    @Test
    void browserGetsOnlyMinimalClaimsAndProtectedCookie() {
        request.setSecure(true);
        request.addHeader("X-Session-Client", "web");
        request.addHeader("Sec-Fetch-Site", "same-origin");
        String token = sessions.issue(key, Map.of("userId", "user"), "user@example.invalid");
        var jwt = com.auth0.jwt.JWT.decode(token);
        assertEquals(Set.of("sub", "sid", "iat", "exp"), jwt.getClaims().keySet());
        assertEquals(900000, jwt.getExpiresAt().getTime() - jwt.getIssuedAt().getTime());
        when(store.access(jwt.getSubject(), jwt.getClaim("sid").asString()))
                .thenReturn(Map.of("userId", "user", "email", "user@example.invalid"));
        assertEquals("user", sessions.verify(token, key).get("userId"));
        String cookie = response.getHeader("Set-Cookie");
        assertTrue(cookie.contains("HttpOnly") && cookie.contains("Secure") && cookie.contains("SameSite=Strict"));
        assertNull(response.getHeader("X-Session-Refresh"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void theReturnedProfileNamesTheSessionButTheStoredProfileDoesNot() {
        request.setSecure(true);
        request.addHeader("X-Session-Client", "web");
        request.addHeader("Sec-Fetch-Site", "same-origin");
        String token = sessions.issue(key, Map.of("userId", "user"), "user@example.invalid");
        String subject = com.auth0.jwt.JWT.decode(token).getSubject();
        assertEquals(subject, ((Map<String, Object>) sessions.issuedProfile()).get("sessionSubject"));
        var stored = org.mockito.ArgumentCaptor.forClass(Map.class);
        verify(store).create(any(), any(), any(), stored.capture());
        assertFalse(stored.getValue().containsKey("sessionSubject"));
    }

    @Test
    void crossSiteAndImpersonatedNativeRequestsAreRejected() {
        request.addHeader("Origin", "https://example.invalid");
        request.addHeader("X-Session-Client", "vscode");
        assertThrows(IllegalArgumentException.class, sessions::beginRefresh);
        assertThrows(IllegalArgumentException.class, () -> sessions.logout(key));
        verifyNoInteractions(store);
    }

    @Test
    void webAppOnASiblingHostOfTheApiCanLogIn() {
        request.setSecure(true);
        request.addHeader("X-Session-Client", "web");
        request.setServerName("ontocodedevapi.selfresearch.org");
        request.addHeader("Origin", "https://ontocodedev.selfresearch.org");
        request.addHeader("Sec-Fetch-Site", "same-site");
        assertNotNull(sessions.issue(key, Map.of("userId", "user"), "user@example.invalid"));
        assertTrue(response.getHeader("Set-Cookie").contains("SameSite=Strict"));
    }

    @Test
    void browserRequestsFromOtherSitesOrWithoutTheWebMarkerAreRejected() {
        request.addHeader("X-Session-Client", "web");
        request.addHeader("Sec-Fetch-Site", "cross-site");
        assertThrows(IllegalArgumentException.class, () -> sessions.issue(key, Map.of("userId", "user"), "user@example.invalid"));
        MockHttpServletRequest noMarker = new MockHttpServletRequest("POST", "/api/auth/login");
        noMarker.addHeader("Sec-Fetch-Site", "same-site");
        AuthSessions other = new AuthSessions(store, noMarker, new MockHttpServletResponse());
        assertThrows(IllegalArgumentException.class, () -> other.issue(key, Map.of("userId", "user"), "user@example.invalid"));
        verifyNoInteractions(store);
    }

    @Test
    void nativeCredentialIsSeparate() {
        request.addHeader("X-Session-Client", "vscode");
        sessions.issue(key, Map.of("userId", "user"), "user@example.invalid");
        assertNull(response.getHeader("Set-Cookie"));
        assertEquals(43, response.getHeader("X-Session-Refresh").length());
    }

    @Test
    void staleTabCannotRefreshOrSignOutAnotherSession() {
        request.addHeader("X-Session-Client", "web");
        request.addHeader("Sec-Fetch-Site", "same-origin");
        request.addHeader("X-Session-Subject", "previous");
        String value = "r".repeat(43);
        request.setCookies(new jakarta.servlet.http.Cookie("ontocode-refresh-local", value));
        when(store.refresh(value)).thenReturn(Map.of("sessionSubject", "different"));
        assertThrows(IllegalArgumentException.class, sessions::beginRefresh);
        assertThrows(IllegalArgumentException.class, () -> sessions.logout(key));
        verify(store, never()).revoke(anyString());
        assertNull(response.getHeader("Set-Cookie"));
    }

    @Test
    void anotherSiblingCannotUseTheSessionCookie() {
        request.setServerName("ontocodedevapi.selfresearch.org");
        request.addHeader("Origin", "https://other.selfresearch.org");
        request.addHeader("Sec-Fetch-Site", "same-site");
        request.addHeader("X-Session-Client", "web");
        assertThrows(IllegalArgumentException.class, sessions::beginRefresh);
        assertThrows(IllegalArgumentException.class, () -> sessions.logout(key));
        verifyNoInteractions(store);
    }
}
