package self.research.ontology.auth.config;

import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.junit.jupiter.SpringExtension;
import org.springframework.test.context.web.WebAppConfiguration;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;
import self.research.ontology.auth.controller.SessionController;
import self.research.ontology.auth.security.RateLimitingFilter;
import self.research.ontology.auth.security.SecurityValidationFilter;
import self.research.ontology.auth.service.AuthSessions;
import self.research.ontology.auth.service.CustomUserDetailsService;
import self.research.ontology.common.BrowserSessionPolicy;
import self.research.ontology.common.db.LoginSessions;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ExtendWith(SpringExtension.class)
@WebAppConfiguration
@ContextConfiguration(classes = BrowserCsrfTest.Config.class)
@TestPropertySource(properties = {"jwt.secret=test-only", "security.rate-limit.enabled=false"})
class BrowserCsrfTest {
    @Configuration
    @EnableWebMvc
    @Import({SecurityConfig.class, JwtAuthenticationFilter.class, RateLimitingFilter.class,
            SecurityValidationFilter.class, SessionController.class})
    static class Config {}

    @MockitoBean CustomUserDetailsService users;
    @MockitoBean LoginSessions database;
    @MockitoBean AuthSessions sessions;
    @Autowired WebApplicationContext context;
    private MockMvc mvc;

    @BeforeEach
    void setup() {
        mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
    }

    @Test
    void browserMustEchoMaskedTokenBeforeSessionMutation() throws Exception {
        for (String route : new String[]{"login", "verify", "verify-email", "refresh", "signup", "logout"}) {
            mvc.perform(post("/api/auth/" + route).header("X-Session-Client", "web"))
                    .andExpect(status().isForbidden());
        }
        mvc.perform(get("/api/auth/csrf").header("X-Session-Client", "web")
                .header("Origin", "https://unrelated.invalid")).andExpect(status().isForbidden());
        var sent = mvc.perform(get("/api/auth/csrf").header("X-Session-Client", "web"))
                .andExpect(status().isOk()).andReturn().getResponse();
        Cookie cookie = sent.getCookie(BrowserSessionPolicy.CSRF_COOKIE);
        assertTrue(cookie.isHttpOnly());
        String token = new tools.jackson.databind.ObjectMapper().readTree(sent.getContentAsString()).get("token").asString();
        mvc.perform(post("/api/auth/logout").header("X-Session-Client", "web")
                .header(BrowserSessionPolicy.CSRF_HEADER, "wrong").cookie(cookie)).andExpect(status().isForbidden());
        verifyNoInteractions(sessions);
        mvc.perform(post("/api/auth/logout").header("X-Session-Client", "web")
                .header(BrowserSessionPolicy.CSRF_HEADER, token).cookie(cookie)).andExpect(status().isNoContent());
        verify(sessions).logout("test-only");
    }

    @Test
    void nativeClientCanStillReachSessionControllerWithoutBrowserCookie() throws Exception {
        mvc.perform(post("/api/auth/logout").header("X-Session-Client", "vscode"))
                .andExpect(status().isNoContent());
        verify(sessions).logout("test-only");
    }
}
