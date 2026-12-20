package self.research.ontology.auth.config;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.User;
import org.springframework.test.util.ReflectionTestUtils;
import self.research.ontology.auth.util.JwtUtil;
import java.security.SecureRandom;
import java.util.Base64;
import static org.junit.jupiter.api.Assertions.*;

@ExtendWith(OutputCaptureExtension.class)
class JwtPrivacyTest {
    @Test
    void loginAndInvalidBearerKeepTokensAndIdentityOutOfOutput(CapturedOutput logs) throws Exception {
        byte[] bytes = new byte[48];
        new SecureRandom().nextBytes(bytes);
        String secret = Base64.getEncoder().encodeToString(bytes);
        JwtUtil issuer = new JwtUtil();
        JwtAuthenticationFilter filter = new JwtAuthenticationFilter();
        ReflectionTestUtils.setField(issuer, "SECRET_KEY", secret);
        ReflectionTestUtils.setField(issuer, "EXPIRATION_TIME", 60000L);
        ReflectionTestUtils.setField(filter, "jwtSecret", secret);
        String email = "privacy-marker@example.invalid";
        String token = issuer.generateToken(User.withUsername(email).password("").roles("USER").build(),
                email, "private-id", "pro");
        for (boolean valid : new boolean[]{true, false}) {
            var request = new MockHttpServletRequest("GET", "/api/private");
            var response = new MockHttpServletResponse();
            request.addHeader("Authorization", "Bearer " + token + (valid ? "" : "x"));
            try {
                filter.doFilter(request, response, (req, res) ->
                        assertEquals(valid, SecurityContextHolder.getContext().getAuthentication() != null));
            } finally {
                SecurityContextHolder.clearContext();
            }
            String output = logs.getAll() + response.getContentAsString();
            assertFalse(output.contains(token.substring(0, 20)));
            assertFalse(output.contains(secret));
            assertFalse(output.contains(email));
            assertFalse(output.contains("private-id"));
        }
    }
}
