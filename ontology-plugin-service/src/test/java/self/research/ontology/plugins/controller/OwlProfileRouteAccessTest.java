package self.research.ontology.plugins.controller;

import self.research.ontology.plugins.service.LocalProfileLoader;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import self.research.ontology.plugins.config.ProjectAccessGuard;
import self.research.ontology.plugins.service.ReasonerWorkerClient;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicBoolean;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class OwlProfileRouteAccessTest {

    private HttpServer fakeEditor;
    private final AtomicBoolean allowed = new AtomicBoolean(true);
    private final List<String> asked = new CopyOnWriteArrayList<>();
    private final ReasonerWorkerClient worker = mock(ReasonerWorkerClient.class);
    private MockMvc mvc;
    private ProjectAccessGuard guard;

    @BeforeEach
    @SuppressWarnings("unchecked")
    void setUp() throws Exception {
        fakeEditor = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        fakeEditor.createContext("/internal/access", exchange -> {
            asked.add(exchange.getRequestURI().toString());
            byte[] body = ("{\"allowed\":" + allowed.get() + "}").getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        fakeEditor.start();
        guard = guardFor("http://127.0.0.1:" + fakeEditor.getAddress().getPort());
        ObjectProvider<ReasonerWorkerClient> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(worker);
        when(worker.submitProfileCheck(any(), any(), any())).thenReturn(Map.of("success", true, "jobId", "j-1", "status", "QUEUED"));
        OwlProfileController controller = new OwlProfileController(mock(LocalProfileLoader.class), provider, true, 500_000L, 200, 0.15, mock(self.research.ontology.plugins.service.EditorSizeProbe.class), 5_000_000L);
        mvc = MockMvcBuilders.standaloneSetup(controller).addMappedInterceptors(new String[] {"/api/reasoner/**"}, guard).build();
    }

    private static ProjectAccessGuard guardFor(String editorUrl) {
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
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(name, "n/a", List.of()));
    }

    @Test
    void aSignedInStrangerCannotStartACheckOnSomeoneElsesProject() throws Exception {
        allowed.set(false);
        signInAs("mallory@x.org");

        mvc.perform(post("/api/reasoner/someone-elses-project/owl-profile")).andExpect(status().isForbidden());

        verify(worker, never()).submitProfileCheck(any(), any(), any());
    }

    @Test
    void aMemberOfTheProjectGetsTheJobAccepted() throws Exception {
        signInAs("member@x.org");

        mvc.perform(post("/api/reasoner/their-project/owl-profile")).andExpect(status().isAccepted());

        verify(worker).submitProfileCheck("their-project", null, List.of("DL", "EL", "QL", "RL"));
    }

    @Test
    void anAnonymousCallerIsRefusedWithoutAskingTheEditorOrStartingWork() throws Exception {
        mvc.perform(post("/api/reasoner/their-project/owl-profile")).andExpect(status().isForbidden());

        verify(worker, never()).submitProfileCheck(any(), any(), any());
        org.junit.jupiter.api.Assertions.assertTrue(asked.isEmpty());
    }

    @Test
    void whenTheEditorCannotBeReachedNothingIsStarted() throws Exception {
        fakeEditor.stop(0);
        guard = guardFor("http://127.0.0.1:" + fakeEditor.getAddress().getPort());
        mvc = MockMvcBuilders.standaloneSetup(new OwlProfileController(mock(LocalProfileLoader.class),
                        providerOf(worker), true, 500_000L, 200, 0.15, mock(self.research.ontology.plugins.service.EditorSizeProbe.class), 5_000_000L))
                .addMappedInterceptors(new String[] {"/api/reasoner/**"}, guard).build();
        signInAs("member@x.org");

        mvc.perform(post("/api/reasoner/their-project/owl-profile")).andExpect(status().isServiceUnavailable());

        verify(worker, never()).submitProfileCheck(any(), any(), any());
    }

    @SuppressWarnings("unchecked")
    private static ObjectProvider<ReasonerWorkerClient> providerOf(ReasonerWorkerClient client) {
        ObjectProvider<ReasonerWorkerClient> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(client);
        return provider;
    }
}
