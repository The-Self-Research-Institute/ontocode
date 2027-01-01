package self.research.ontology.plugins.config;

import jakarta.servlet.Filter;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpMethod;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.junit.jupiter.web.SpringJUnitWebConfig;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;
import self.research.ontology.common.SessionJwt;
import self.research.ontology.common.db.LoginSessions;
import self.research.ontology.plugins.service.PluginPermissions;

import java.util.Base64;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringJUnitWebConfig(PluginPublishAccessTest.Config.class)
class PluginPublishAccessTest {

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
        @Primary
        CorsConfigurationSource cors() {
            return request -> null;
        }
    }

    @RestController
    static class Endpoint {
        @RequestMapping({"/api/plugins", "/api/plugins/", "/api/plugins/{id}", "/api/plugins/{id}/{action}"})
        String any() {
            return "ok";
        }
    }

    @MockitoBean LoginSessions sessions;
    @Autowired WebApplicationContext context;
    @Autowired @Qualifier("springSecurityFilterChain") Filter security;
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.webAppContextSetup(context).addFilters(security).build();
        when(sessions.access("user", "s")).thenReturn(Map.of("email", "user@x.org", "userId", "u", "roles", List.of("ROLE_USER")));
        when(sessions.access("admin", "s")).thenReturn(Map.of("email", "admin@x.org", "userId", "a", "roles", List.of("ROLE_ADMIN")));
    }

    private int call(String who, HttpMethod method, String path) throws Exception {
        var call = request(method, path);
        if (who != null) {
            call.header("Authorization", "Bearer " + SessionJwt.issue(SECRET, Map.of("sid", "s"), who, 60000));
        }
        return mvc.perform(call).andReturn().getResponse().getStatus();
    }

    @Test
    void onlyAnAdminCanPublishChangeOrDeleteAPlugin() throws Exception {
        for (var write : List.of(Map.entry(HttpMethod.POST, "/api/plugins"), Map.entry(HttpMethod.POST, "/api/plugins/"),
                Map.entry(HttpMethod.PUT, "/api/plugins/p"), Map.entry(HttpMethod.DELETE, "/api/plugins/p"))) {
            assertEquals(403, call("user", write.getKey(), write.getValue()), write.toString());
            assertEquals(403, call(null, write.getKey(), write.getValue()), write.toString());
            assertEquals(200, call("admin", write.getKey(), write.getValue()), write.toString());
        }
    }

    @Test
    void aSignedInUserCanStillRateInstallAndTakeBackTheirRating() throws Exception {
        assertEquals(200, call("user", HttpMethod.POST, "/api/plugins/p/rate"));
        assertEquals(200, call("user", HttpMethod.POST, "/api/plugins/p/install"));
        assertEquals(200, call("user", HttpMethod.DELETE, "/api/plugins/p/my-rating"));
        mvc.perform(request(HttpMethod.GET, "/api/plugins")).andExpect(status().isOk());
    }

    @Test
    void nobodySignedInIsNotAnAdmin() {
        assertFalse(PluginPermissions.isAdmin(null));
        assertFalse(PluginPermissions.authorEmail(null).contains("@"));
    }
}
