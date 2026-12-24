package self.research.ontology.plugins.config;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.util.ReflectionTestUtils;
import self.research.ontology.common.SessionJwt;

import java.security.SecureRandom;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;

import static org.junit.jupiter.api.Assertions.*;

class JwtAuthenticationFilterTest {
    @Test
    void rejectsBadBearerWithoutForwardingOrReflectingIt() throws Exception {
        byte[] bytes = new byte[32];
        new SecureRandom().nextBytes(bytes);
        String secret = Base64.getEncoder().encodeToString(bytes);
        JwtAuthenticationFilter filter = new JwtAuthenticationFilter();
        ReflectionTestUtils.setField(filter, "jwtSecret", secret);
        String token = SessionJwt.issue(secret, Map.of("roles", List.of("ROLE_USER"), "userId", "u1"),
                "private-marker", 60000);
        for (boolean valid : new boolean[]{true, false}) {
            var req = new MockHttpServletRequest("GET", "/api/reasoner");
            req.addHeader("Authorization", "Bearer " + token + (valid ? "" : "x"));
            var res = new MockHttpServletResponse();
            AtomicBoolean reached = new AtomicBoolean();
            try {
                filter.doFilter(req, res, (request, response) -> reached.set(true));
                assertEquals(valid, reached.get());
                if (valid) {
                    assertEquals("u1", req.getAttribute("authenticatedUserId"));
                    assertEquals("private-marker", SecurityContextHolder.getContext().getAuthentication().getName());
                } else {
                    assertNull(SecurityContextHolder.getContext().getAuthentication());
                    assertNull(req.getAttribute("authenticatedUserId"));
                    assertEquals(401, res.getStatus());
                    assertTrue("Invalid or expired token".equals(res.getErrorMessage()));
                }
            } finally {
                SecurityContextHolder.clearContext();
            }
        }
    }
}
