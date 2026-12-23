package self.research.ontology.plugins.service;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

import static org.junit.jupiter.api.Assertions.assertEquals;

class EditorSizeProbeTest {

    private HttpServer editor;
    private final List<String> tokens = new CopyOnWriteArrayList<>();
    private final List<String> paths = new CopyOnWriteArrayList<>();
    private volatile int status = 200;
    private volatile String body = "{\"tripleCount\":1234}";

    @BeforeEach
    void setUp() throws Exception {
        editor = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        editor.createContext("/internal/reasoning", exchange -> {
            paths.add(exchange.getRequestURI().getRawPath());
            tokens.add(String.valueOf(exchange.getRequestHeaders().getFirst("X-Ontocode-Internal-Token")));
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        editor.start();
    }

    @AfterEach
    void tearDown() {
        editor.stop(0);
    }

    private EditorSizeProbe probe(String url) {
        EditorSizeProbe probe = new EditorSizeProbe();
        ReflectionTestUtils.setField(probe, "editorServiceUrl", url);
        ReflectionTestUtils.setField(probe, "internalToken", "secret-token");
        return probe;
    }

    @Test
    void readsTheTripleCountWithTheInternalToken() {
        assertEquals(1234L, probe("http://127.0.0.1:" + editor.getAddress().getPort()).tripleCount("P 1"));
        assertEquals(List.of("secret-token"), tokens);
        assertEquals(List.of("/internal/reasoning/P%201/triple-count"), paths);
    }

    @Test
    void aServerErrorIsReportedAsUnknownSize() {
        status = 500;
        body = "{\"success\":false}";
        assertEquals(-1L, probe("http://127.0.0.1:" + editor.getAddress().getPort()).tripleCount("P1"));
    }

    @Test
    void aReplyWithoutACountIsUnknownSize() {
        body = "{}";
        assertEquals(-1L, probe("http://127.0.0.1:" + editor.getAddress().getPort()).tripleCount("P1"));
    }

    @Test
    void anUnreachableEditorIsUnknownSize() {
        editor.stop(0);
        assertEquals(-1L, probe("http://127.0.0.1:" + editor.getAddress().getPort()).tripleCount("P1"));
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.NullAndEmptySource
    @org.junit.jupiter.params.provider.ValueSource(strings = {".", "..", "%2e%2e", "a/b", "a\\b", "../admin"})
    void aBadProjectIdIsUnknownSizeAndNeverReachesTheEditor(String id) {
        assertEquals(-1L, probe("http://127.0.0.1:" + editor.getAddress().getPort()).tripleCount(id));
        assertEquals(List.of(), paths);
        assertEquals(List.of(), tokens);
    }
}
