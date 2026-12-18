package self.research.ontocode.gateway.config;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webtestclient.autoconfigure.AutoConfigureWebTestClient;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.reactive.server.WebTestClient;
import org.springframework.web.server.ResponseStatusException;

import java.net.ConnectException;
import java.util.concurrent.TimeoutException;

import static org.junit.jupiter.api.Assertions.assertEquals;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureWebTestClient
@TestPropertySource(properties = {
    "spring.cloud.gateway.server.webflux.routes[0].id=test-route",
    "spring.cloud.gateway.server.webflux.routes[0].uri=http://httpbin.org:80",
    "spring.cloud.gateway.server.webflux.routes[0].predicates[0]=Path=/test/**"
})
class GatewayCorsConfigTest {

    @Autowired
    private WebTestClient client;

    @Test
    void aPathWithNoRouteIsReportedAsNotFoundRatherThanBadGateway() {
        client.get().uri("/api/v1/no-such-route")
                .exchange()
                .expectStatus().isNotFound()
                .expectBody().json("{\"error\":\"Not Found\"}");
    }

    @Test
    void aCredentialedPreflightListsTheRequestedHeadersByNameInsteadOfAWildcard() {
        client.options().uri("/api/auth/login")
                .header("Host", "ontocodedevapi.selfresearch.org")
                .header("Origin", "https://ontocodedev.selfresearch.org")
                .header("Access-Control-Request-Method", "POST")
                .header("Access-Control-Request-Headers", "content-type,x-session-client,authorization")
                .exchange()
                .expectStatus().isNoContent()
                .expectHeader().valueEquals("Access-Control-Allow-Origin", "https://ontocodedev.selfresearch.org")
                .expectHeader().valueEquals("Access-Control-Allow-Credentials", "true")
                .expectHeader().valueEquals("Access-Control-Allow-Headers", "content-type,x-session-client,authorization");
    }

    @Test
    void aPreflightThatNamesNoHeadersGetsTheKnownSessionHeaders() {
        client.options().uri("/api/auth/login")
                .header("Host", "ontocodedevapi.selfresearch.org")
                .header("Origin", "https://ontocodedev.selfresearch.org")
                .header("Access-Control-Request-Method", "POST")
                .exchange()
                .expectHeader().valueEquals("Access-Control-Allow-Headers", GatewayCorsConfig.DEFAULT_ALLOWED_HEADERS);
    }

    @Test
    void anErrorThatAlreadyCarriesAStatusKeepsIt() {
        assertEquals(HttpStatus.NOT_FOUND, GatewayCorsConfig.resolveStatus(new ResponseStatusException(HttpStatus.NOT_FOUND)));
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE,
                GatewayCorsConfig.resolveStatus(new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE)));
    }

    @Test
    void anUnreachableUpstreamIsStillABadGateway() {
        assertEquals(HttpStatus.BAD_GATEWAY, GatewayCorsConfig.resolveStatus(new ConnectException("Connection refused")));
    }

    @Test
    void anUpstreamTimeoutIsStillAGatewayTimeout() {
        assertEquals(HttpStatus.GATEWAY_TIMEOUT, GatewayCorsConfig.resolveStatus(new TimeoutException()));
    }

    @Test
    void rejectsUntrustedPreflightAndActualRequests() {
        for (var method : java.util.List.of(org.springframework.http.HttpMethod.OPTIONS, org.springframework.http.HttpMethod.POST)) {
            client.method(method).uri("/api/auth/refresh")
                    .header("Host", "ontocodedevapi.selfresearch.org")
                    .header("Origin", "https://other.selfresearch.org")
                    .header("Access-Control-Request-Method", "POST")
                    .exchange().expectStatus().isForbidden()
                    .expectHeader().doesNotExist("Access-Control-Allow-Origin");
        }
    }

    @Test
    void aVsCodeWebviewOriginIsAcceptedOnRoutesThatDoNotUseTheSessionCookie() {
        client.options().uri("/api/ontology/projects")
                .header("Host", "ontocodeapi.selfresearch.org")
                .header("Origin", "vscode-webview://abc")
                .header("Access-Control-Request-Method", "GET")
                .exchange()
                .expectStatus().isNoContent()
                .expectHeader().valueEquals("Access-Control-Allow-Origin", "vscode-webview://abc");
    }

    @Test
    void aVsCodeWebviewOriginIsRejectedOnTheSessionCookieRoutes() {
        for (String path : java.util.List.of("/api/auth/login", "/api/auth/refresh", "/api/auth/logout", "/api/auth/session")) {
            client.options().uri(path)
                    .header("Host", "ontocodeapi.selfresearch.org")
                    .header("Origin", "vscode-webview://abc")
                    .header("Access-Control-Request-Method", "POST")
                    .exchange().expectStatus().isForbidden();
        }
    }

    @Test
    void anotherLocalNameIsAcceptedOnRoutesThatDoNotUseTheSessionCookie() {
        client.options().uri("/api/ontology/projects")
                .header("Host", "localhost")
                .header("Origin", "http://127.0.0.1:5173")
                .header("Access-Control-Request-Method", "GET")
                .exchange()
                .expectStatus().isNoContent();
    }
}
