package self.research.ontology.auth.controller;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import self.research.ontology.auth.EmbeddedDatabaseSpringTest;
import self.research.ontology.auth.model.User;
import self.research.ontology.auth.repository.UserRepository;
import self.research.ontology.common.BrowserSessionPolicy;

import java.net.CookieManager;
import java.net.CookiePolicy;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.LocalDateTime;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class BrowserSessionHttpTest extends EmbeddedDatabaseSpringTest {
    @LocalServerPort int port;
    @Autowired UserRepository users;

    private HttpRequest.Builder request(String path) {
        String origin = "http://localhost:" + port;
        return HttpRequest.newBuilder(URI.create(origin + "/api/auth/" + path))
                .header("Origin", origin).header("Sec-Fetch-Site", "same-origin")
                .header("X-Session-Client", "web").header("Content-Type", "application/json");
    }

    private int send(HttpClient client, String path, String token, String json) throws Exception {
        var builder = request(path).POST(HttpRequest.BodyPublishers.ofString(json));
        if (token != null) {
            builder.header(BrowserSessionPolicy.CSRF_HEADER, token);
        }
        return client.send(builder.build(), HttpResponse.BodyHandlers.discarding()).statusCode();
    }

    @Test
    void getAndRejectedPostsCannotConsumeVerificationThenWebCanVerifyRefreshAndLogout() throws Exception {
        String id = UUID.randomUUID().toString();
        User u = new User();
        u.setUsername("verify-" + id.substring(0, 8));
        u.setEmail(id + "@example.invalid");
        u.setPassword("unused");
        u.setEnabled(false);
        u.setRoles(Set.of("ROLE_USER"));
        u.setVerificationToken(id);
        u.setVerificationTokenExpiry(LocalDateTime.now().plusHours(1));
        u.setSubscriptionPlanName("FREE");
        users.save(u);
        var cookies = new CookieManager(null, CookiePolicy.ACCEPT_ALL);
        try (HttpClient client = HttpClient.newBuilder().cookieHandler(cookies).build()) {
            String payload = "{\"token\":\"" + id + "\"}";
            int get = client.send(request("verify-email?token=" + id).GET().build(),
                    HttpResponse.BodyHandlers.discarding()).statusCode();
            assertTrue(get >= 400 && get < 500, "Unexpected verification GET status " + get);
            assertEquals(403, send(client, "verify", null, payload));
            assertEquals(403, send(client, "verify-email", "wrong", payload));
            assertTrue(users.findByVerificationToken(id).isPresent());
            var received = client.send(request("csrf").GET().build(), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, received.statusCode());
            String csrf = new tools.jackson.databind.ObjectMapper().readTree(received.body()).get("token").asString();
            assertEquals(200, send(client, "verify-email", csrf, payload));
            assertTrue(users.findByVerificationToken(id).isEmpty());
            assertEquals(400, send(client, "verify-email", csrf, payload));
            assertEquals(403, send(client, "logout", null, "{}"));
            assertEquals(200, send(client, "refresh", csrf, "{}"));
            assertEquals(204, send(client, "logout", csrf, "{}"));
            assertEquals(401, send(client, "refresh", csrf, "{}"));
        }
    }
}
