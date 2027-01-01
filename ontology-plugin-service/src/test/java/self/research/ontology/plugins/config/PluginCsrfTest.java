package self.research.ontology.plugins.config;

import jakarta.servlet.Filter;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.junit.jupiter.web.SpringJUnitWebConfig;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;
import self.research.ontology.common.SessionJwt;
import self.research.ontology.common.db.LoginSessions;

import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringJUnitWebConfig(PluginCsrfTest.Config.class)
class PluginCsrfTest {
    private static final String SECRET = Base64.getEncoder().encodeToString(java.security.SecureRandom.getSeed(32));

    @DynamicPropertySource
    static void settings(DynamicPropertyRegistry registry) {
        registry.add("jwt.secret", () -> SECRET);
        registry.add("ontocode.internal.token", () -> "test-internal");
    }

    @Configuration
    @EnableWebMvc
    @Import({SecurityConfig.class, JwtAuthenticationFilter.class, Endpoint.class})
    static class Config {
        @Bean
        @org.springframework.context.annotation.Primary
        CorsConfigurationSource cors() {
            return request -> null;
        }
    }

    @RestController
    static class Endpoint {
        @PostMapping({"/api/plugins", "/api/reasoner/clear-cache/example"})
        String write() {
            return "ok";
        }
    }

    @MockitoBean LoginSessions sessions;
    @Autowired WebApplicationContext context;
    @Autowired @Qualifier("springSecurityFilterChain") Filter security;

    @Test
    void cookiesCannotAuthorizePluginWritesAndExplicitCredentialsStillWork() throws Exception {
        var mvc = MockMvcBuilders.webAppContextSetup(context).addFilters(security).build();
        when(sessions.access("subject", "session")).thenReturn(Map.of("email", "tester@example.org", "userId", "u",
                "roles", List.of("ROLE_ADMIN")));
        String token = SessionJwt.issue(SECRET, Map.of("sid", "session"), "subject", 60000);
        mvc.perform(post("/api/plugins").header("Cookie", "example=test")).andExpect(status().isForbidden());
        mvc.perform(post("/api/plugins").header("Cookie", "example=test").header("Authorization", "Bearer invalid"))
                .andExpect(status().isUnauthorized());
        mvc.perform(post("/api/plugins").header("Cookie", "example=test").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk());
        String path = "/api/reasoner/clear-cache/example";
        mvc.perform(post(path).header("Cookie", "example=test").header("X-Ontocode-Internal-Token", "test-internal"))
                .andExpect(status().isForbidden());
        mvc.perform(post(path).header("X-Ontocode-Internal-Token", "test-internal")).andExpect(status().isOk());
    }
}
