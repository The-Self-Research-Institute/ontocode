package self.research.ontocode.gateway.utils;

import org.junit.jupiter.api.Test;
import org.springframework.mock.http.server.reactive.MockServerHttpRequest;
import org.springframework.mock.web.server.MockServerWebExchange;
import org.springframework.test.util.ReflectionTestUtils;
import reactor.core.publisher.Mono;
import self.research.ontology.common.SessionJwt;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;
import static org.junit.jupiter.api.Assertions.*;

class GatewayAuthFilterTest {
    @Test
    void signedSessionOnlyAndGenericFailure() {
        byte[] bytes = new byte[48];
        new SecureRandom().nextBytes(bytes);
        String secret = Base64.getEncoder().encodeToString(bytes);
        GatewayAuthFilter filter = new GatewayAuthFilter();
        ReflectionTestUtils.setField(filter, "jwtSecret", secret);
        ReflectionTestUtils.setField(filter, "requireJwt", true);
        String token = SessionJwt.issue(secret, Map.of("userId", "private-id"), "private-subject", 60000);
        for (boolean valid : new boolean[]{true, false}) {
            var exchange = MockServerWebExchange.from(MockServerHttpRequest.get("/api/ontology/project")
                    .header("Authorization", "Bearer " + token + (valid ? "" : "x")).build());
            AtomicBoolean forwarded = new AtomicBoolean();
            filter.filter(exchange, next -> {
                forwarded.set(true);
                return Mono.empty();
            }).block();
            assertEquals(valid, forwarded.get());
            if (!valid) {
                assertEquals(401, exchange.getResponse().getStatusCode().value());
                assertTrue("{\"error\":\"Invalid or expired token\"}".equals(exchange.getResponse().getBodyAsString().block()));
            }
        }
    }
}
