package self.research.ontology.owlEditor.service;

import com.sun.net.httpserver.HttpServer;
import org.eclipse.rdf4j.http.client.spi.HttpRequest;
import org.eclipse.rdf4j.http.client.spi.HttpResponse;
import org.eclipse.rdf4j.http.client.spi.RDF4JHttpClient;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class FusekiHttpClientsTest {

    private HttpServer server;
    private final AtomicReference<String> seenAuth = new AtomicReference<>();
    private volatile long delayMillis;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/ds/query", exchange -> {
            seenAuth.set(exchange.getRequestHeaders().getFirst("Authorization"));
            try {
                Thread.sleep(delayMillis);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            byte[] body = "ok".getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(200, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        server.start();
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private URI uri() {
        return URI.create("http://127.0.0.1:" + server.getAddress().getPort() + "/ds/query");
    }

    @Test
    void everyRequestCarriesTheBasicAuthHeader() throws Exception {
        String header = FusekiHttpClients.basicAuth("admin", "secret");
        try (RDF4JHttpClient client = FusekiHttpClients.pooled(header)) {
            try (HttpResponse response = client.execute(HttpRequest.newBuilder("GET", uri()).build())) {
                assertEquals(200, response.getStatusCode());
            }
        }

        assertEquals(header, seenAuth.get());
    }

    @Test
    void aClientWithoutCredentialsSendsNoAuthorizationHeader() throws Exception {
        try (RDF4JHttpClient client = FusekiHttpClients.pooled(null)) {
            client.execute(HttpRequest.newBuilder("GET", uri()).build()).close();
        }

        assertNull(seenAuth.get());
    }

    @Test
    void aRequestMadeInsideACountBudgetStillReachesTheServerWithItsHeaders() throws Exception {
        String header = FusekiHttpClients.basicAuth("admin", "secret");
        try (RDF4JHttpClient client = FusekiHttpClients.pooled(header)) {
            long status = FusekiHttpClients.boundedCount(() -> {
                try (HttpResponse response = client.execute(HttpRequest.newBuilder("GET", uri()).build())) {
                    return response.getStatusCode();
                } catch (IOException e) {
                    throw new IllegalStateException(e);
                }
            });

            assertEquals(200L, status);
        }

        assertEquals(header, seenAuth.get());
    }

    @Test
    void aSlowAnswerIsCutOffByTheRequestTimeout() throws Exception {
        delayMillis = 3_000;
        try (RDF4JHttpClient client = FusekiHttpClients.pooled(null)) {
            long started = System.nanoTime();
            assertThrows(IOException.class, () -> client.execute(HttpRequest.newBuilder("GET", uri())
                    .responseTimeout(Duration.ofMillis(500)).build()).close());
            assertTrue(Duration.ofNanos(System.nanoTime() - started).toMillis() < 2_500);
        }
    }
}
