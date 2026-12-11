package self.research.ontology.plugins.config;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.servlet.HandlerMapping;

import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicBoolean;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ProjectAccessGuardTest {

    private HttpServer fakeEditor;
    private final AtomicBoolean answerAllowed = new AtomicBoolean(true);
    private final List<String> asked = new CopyOnWriteArrayList<>();
    private final List<String> tokens = new CopyOnWriteArrayList<>();
    private ProjectAccessGuard guard;

    @BeforeEach
    void setUp() throws Exception {
        fakeEditor = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        fakeEditor.createContext("/internal/access", exchange -> {
            asked.add(exchange.getRequestURI().toString());
            tokens.add(String.valueOf(exchange.getRequestHeaders().getFirst("X-Ontocode-Internal-Token")));
            byte[] body = ("{\"allowed\":" + answerAllowed.get() + "}").getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        fakeEditor.start();
        guard = newGuard("http://127.0.0.1:" + fakeEditor.getAddress().getPort());
    }

    private static ProjectAccessGuard newGuard(String editorUrl) {
        ProjectAccessGuard g = new ProjectAccessGuard();
        ReflectionTestUtils.setField(g, "editorServiceUrl", editorUrl);
        ReflectionTestUtils.setField(g, "internalToken", "secret-token");
        ReflectionTestUtils.setField(g, "desktopMode", false);
        ReflectionTestUtils.setField(g, "cacheMillis", 60_000L);
        return g;
    }

    @AfterEach
    void tearDown() {
        fakeEditor.stop(0);
        SecurityContextHolder.clearContext();
    }

    private static void signInAs(String name) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(name, null, List.of()));
    }

    private static MockHttpServletRequest requestFor(String projectId) {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/reasoner/" + projectId + "/classify");
        request.setAttribute(HandlerMapping.URI_TEMPLATE_VARIABLES_ATTRIBUTE, Map.of("projectId", projectId));
        return request;
    }

    @Test
    void aStrangerIsRefusedAndTheEditorWasAskedWithTheInternalToken() throws Exception {
        answerAllowed.set(false);
        signInAs("mallory@x.org");
        MockHttpServletResponse response = new MockHttpServletResponse();

        assertFalse(guard.preHandle(requestFor("p1"), response, new Object()));

        assertEquals(403, response.getStatus());
        assertEquals(List.of("secret-token"), tokens);
        assertTrue(asked.get(0).contains("email=mallory@x.org"));
    }

    @Test
    void aMemberIsAllowedAndTheAnswerIsReusedForRepeatedPolls() throws Exception {
        signInAs("member@x.org");

        assertTrue(guard.preHandle(requestFor("p1"), new MockHttpServletResponse(), new Object()));
        assertTrue(guard.preHandle(requestFor("p1"), new MockHttpServletResponse(), new Object()));

        assertEquals(1, asked.size());
    }

    @Test
    void aDifferentProjectIsCheckedAgain() throws Exception {
        signInAs("member@x.org");

        assertTrue(guard.preHandle(requestFor("p1"), new MockHttpServletResponse(), new Object()));
        assertTrue(guard.preHandle(requestFor("p2"), new MockHttpServletResponse(), new Object()));

        assertEquals(2, asked.size());
    }

    @Test
    void theVerifiedUserIdIsPassedAlongNotAnythingTheClientSent() throws Exception {
        signInAs("member@x.org");
        MockHttpServletRequest request = requestFor("p1");
        request.setAttribute(JwtAuthenticationFilter.AUTHENTICATED_USER_ID_ATTRIBUTE, "u-member");
        request.setParameter("userId", "u-victim");

        assertTrue(guard.preHandle(request, new MockHttpServletResponse(), new Object()));

        assertTrue(asked.get(0).contains("userId=u-member"));
        assertFalse(asked.get(0).contains("u-victim"));
    }

    @Test
    void whenTheEditorCannotBeReachedTheRequestIsRefused() throws Exception {
        ProjectAccessGuard unreachable = newGuard("http://127.0.0.1:1");
        signInAs("member@x.org");
        MockHttpServletResponse response = new MockHttpServletResponse();

        assertFalse(unreachable.preHandle(requestFor("p1"), response, new Object()));

        assertEquals(503, response.getStatus());
    }

    @Test
    void aRequestWithoutASignedInUserIsRefusedWithoutAskingTheEditor() throws Exception {
        MockHttpServletResponse response = new MockHttpServletResponse();

        assertFalse(guard.preHandle(requestFor("p1"), response, new Object()));

        assertEquals(403, response.getStatus());
        assertTrue(asked.isEmpty());
    }

    @Test
    void theInternalServicePrincipalIsLetThroughForCacheClearing() throws Exception {
        signInAs(JwtAuthenticationFilter.INTERNAL_SERVICE_PRINCIPAL);

        assertTrue(guard.preHandle(requestFor("p1"), new MockHttpServletResponse(), new Object()));

        assertTrue(asked.isEmpty());
    }

    @Test
    void desktopModeSkipsTheCheck() throws Exception {
        ReflectionTestUtils.setField(guard, "desktopMode", true);

        assertTrue(guard.preHandle(requestFor("p1"), new MockHttpServletResponse(), new Object()));

        assertTrue(asked.isEmpty());
    }

    @Test
    void routesWithoutAProjectIdAreNotChecked() throws Exception {
        signInAs("member@x.org");
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/reasoner/clear-cache");

        assertTrue(guard.preHandle(request, new MockHttpServletResponse(), new Object()));

        assertTrue(asked.isEmpty());
    }

    @RestController
    @RequestMapping("/api/reasoner")
    static class PingController {
        @PostMapping("/{projectId}/classify")
        String classify(@PathVariable String projectId) {
            return "ran " + projectId;
        }
    }

    @Test
    void theRealRoutingMakesTheProjectIdVisibleToTheGuard() throws Exception {
        MockMvc mvc = MockMvcBuilders.standaloneSetup(new PingController())
                .addMappedInterceptors(new String[] {"/api/reasoner/**"}, guard).build();
        answerAllowed.set(false);
        signInAs("mallory@x.org");

        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                        .post("/api/reasoner/someone-elses-project/classify"))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isForbidden());

        answerAllowed.set(true);
        signInAs("member@x.org");
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                        .post("/api/reasoner/their-project/classify"))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isOk());
    }

    @Test
    @SuppressWarnings("unchecked")
    void aFullCacheDropsOldEntriesOneByOneInsteadOfForgettingEveryone() throws Exception {
        Map<String, Long> cache = (Map<String, Long>) ReflectionTestUtils.getField(guard, "allowedUntil");
        long farFuture = System.currentTimeMillis() + 3_600_000L;
        for (int i = 0; i < 5000; i++) {
            cache.put("filler-" + i + "|x@x.org", farFuture);
        }
        signInAs("member@x.org");

        assertTrue(guard.preHandle(requestFor("p-new"), new MockHttpServletResponse(), new Object()));

        assertEquals(5000, cache.size());
        assertTrue(cache.containsKey("p-new|member@x.org"));
    }
}
