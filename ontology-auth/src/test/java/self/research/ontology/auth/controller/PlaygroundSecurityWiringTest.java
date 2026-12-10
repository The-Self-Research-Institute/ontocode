package self.research.ontology.auth.controller;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import self.research.ontology.auth.EmbeddedDatabaseSpringTest;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpRequest.BodyPublishers;
import java.net.http.HttpResponse;
import java.net.http.HttpResponse.BodyHandlers;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class PlaygroundSecurityWiringTest extends EmbeddedDatabaseSpringTest {

    @LocalServerPort
    int port;

    @Autowired
    JdbcTemplate jdbc;

    private final HttpClient client = HttpClient.newHttpClient();

    @BeforeEach
    void clean() {
        jdbc.update("delete from playground_interest");
        jdbc.update("delete from playground_visit_day");
    }

    private HttpResponse<String> send(String method, String path, String json, String cookie) throws Exception {
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                .header("X-Ontocode-Playground", "1");
        if (json != null) {
            builder.header("Content-Type", "application/json");
        }
        if (cookie != null) {
            builder.header("Cookie", "ontocode_pg_interest=" + cookie);
        }
        builder.method(method, json == null ? BodyPublishers.noBody() : BodyPublishers.ofString(json));
        return client.send(builder.build(), BodyHandlers.ofString());
    }

    @Test
    void anonymousVisitorCanPingAndSubmitThroughTheRealSecurityChain() throws Exception {
        assertEquals(204, send("POST", "/api/playground/visit", null, null).statusCode());

        HttpResponse<String> saved = send("POST", "/api/playground/interest",
                "{\"email\":\"wired@x.org\",\"consent\":true}", null);
        assertEquals(201, saved.statusCode());

        String cookie = saved.headers().firstValue("Set-Cookie").orElseThrow().split(";")[0].split("=")[1];
        HttpResponse<String> again = send("POST", "/api/playground/interest", "{\"consent\":true}", cookie);
        assertEquals(200, again.statusCode());
        assertTrue(again.body().contains("already"));

        assertEquals(1, jdbc.queryForObject("select count(*) from playground_interest", Long.class));
        assertEquals(1, jdbc.queryForObject("select count(*) from playground_visit_day", Long.class));
    }

    @Test
    void onlyTheTwoPostEndpointsAreOpenAndNothingNextToThemIs() throws Exception {
        int viaGet = send("GET", "/api/playground/interest", null, null).statusCode();
        int unknown = send("POST", "/api/playground/export", "{}", null).statusCode();

        assertTrue(viaGet == 401 || viaGet == 403, "GET interest was " + viaGet);
        assertTrue(unknown == 401 || unknown == 403, "unknown playground path was " + unknown);
    }
}
