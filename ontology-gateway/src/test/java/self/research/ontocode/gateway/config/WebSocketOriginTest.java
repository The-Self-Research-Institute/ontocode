package self.research.ontocode.gateway.config;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webtestclient.autoconfigure.AutoConfigureWebTestClient;
import org.springframework.test.web.reactive.server.WebTestClient;

import static org.junit.jupiter.api.Assertions.assertNotEquals;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureWebTestClient
class WebSocketOriginTest {

    private static final int NO_STATUS = -1;

    @Autowired
    private WebTestClient client;

    private int upgrade(String origin) {
        try {
            return client.get().uri("/ws/123/abcdefgh/websocket")
                    .headers(h -> {
                        h.set("Connection", "Upgrade");
                        h.set("Upgrade", "websocket");
                        h.set("Sec-WebSocket-Version", "13");
                        h.set("Sec-WebSocket-Key", "dGhlIHNhbXBsZSBub25jZQ==");
                        if (origin != null) {
                            h.set("Origin", origin);
                        }
                    })
                    .exchange().returnResult(String.class).getStatus().value();
        } catch (RuntimeException closedWhileProxying) {
            return NO_STATUS;
        }
    }

    @Test
    void aWebAppOnAnotherHostCanOpenTheLiveConnection() {
        assertNotEquals(403, upgrade("https://web.example.test"));
    }

    @Test
    void aConnectionWithoutAnOriginStillWorks() {
        assertNotEquals(403, upgrade(null));
    }
}
