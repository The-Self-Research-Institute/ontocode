package self.research.ontocode.gateway.config;

import org.springframework.boot.webflux.error.ErrorWebExceptionHandler;
import org.springframework.cloud.gateway.filter.GlobalFilter;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.server.reactive.ServerHttpResponse;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.server.ServerWebExchange;
import org.springframework.web.server.WebFilter;
import reactor.core.publisher.Mono;

import java.util.List;

@Configuration
public class GatewayCorsConfig {

    @Bean
    @Order(Ordered.HIGHEST_PRECEDENCE)
    public WebFilter corsEarlySetFilter() {
        return (exchange, chain) -> {
            String origin = exchange.getRequest().getHeaders().getOrigin();

            if (origin != null) {
                exchange.getResponse().getHeaders().add(HttpHeaders.VARY, HttpHeaders.ORIGIN);
                if (isSessionCookieRoute(exchange.getRequest().getPath().value())
                        && !self.research.ontology.common.BrowserOrigin.allowed(origin, exchange.getRequest().getURI().getHost())) {
                    exchange.getResponse().setStatusCode(HttpStatus.FORBIDDEN);
                    return exchange.getResponse().setComplete();
                }
            }
            boolean isPreflight = HttpMethod.OPTIONS.equals(exchange.getRequest().getMethod())
                    && exchange.getRequest().getHeaders().containsHeader(HttpHeaders.ORIGIN)
                    && exchange.getRequest().getHeaders().containsHeader(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD);
            if (isPreflight) {
                ServerHttpResponse res = exchange.getResponse();
                res.setStatusCode(HttpStatus.NO_CONTENT);
                HttpHeaders h = res.getHeaders();
                h.set(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN,
                        (origin != null && !origin.isEmpty()) ? origin : "*");
                credentials(exchange, h);
                h.set(HttpHeaders.ACCESS_CONTROL_ALLOW_METHODS,
                        "GET, POST, PUT, DELETE, OPTIONS, PATCH, HEAD");
                h.set(HttpHeaders.ACCESS_CONTROL_ALLOW_HEADERS, allowedHeaders(exchange));
                h.add(HttpHeaders.VARY, HttpHeaders.ACCESS_CONTROL_REQUEST_HEADERS);
                h.set(HttpHeaders.ACCESS_CONTROL_EXPOSE_HEADERS, "*");
                h.set(HttpHeaders.ACCESS_CONTROL_MAX_AGE, "3600");
                return res.setComplete();
            }

            if (origin != null && !origin.isEmpty()) {
                HttpHeaders h = exchange.getResponse().getHeaders();
                h.set(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, origin);
                credentials(exchange, h);
                h.set(HttpHeaders.ACCESS_CONTROL_EXPOSE_HEADERS, "*");
            }

            return chain.filter(exchange);
        };
    }

    @Bean
    @Order(Ordered.LOWEST_PRECEDENCE - 1)
    public GlobalFilter corsUpstreamHeaderStripFilter() {
        return (exchange, chain) -> chain.filter(exchange).then(Mono.fromRunnable(() -> {
            ServerHttpResponse response = exchange.getResponse();
            if (response.isCommitted()
                    || response.getStatusCode() == HttpStatus.SWITCHING_PROTOCOLS) {
                return;
            }
            String origin = exchange.getRequest().getHeaders().getOrigin();
            HttpHeaders headers = response.getHeaders();

            if (origin != null && !origin.isEmpty()) {
                headers.set(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, origin);
                credentials(exchange, headers);
            }
            dedup(headers, HttpHeaders.ACCESS_CONTROL_ALLOW_METHODS);
            dedup(headers, HttpHeaders.ACCESS_CONTROL_ALLOW_HEADERS);
            dedup(headers, HttpHeaders.ACCESS_CONTROL_EXPOSE_HEADERS);
            dedup(headers, HttpHeaders.ACCESS_CONTROL_MAX_AGE);
        }));
    }

    static boolean isSessionCookieRoute(String path) {
        return self.research.ontology.common.BrowserSessionPolicy.sessionRoute(path);
    }

    private static void credentials(ServerWebExchange exchange, HttpHeaders headers) {
        String path = exchange.getRequest().getPath().value();
        if (isSessionCookieRoute(path) || path.startsWith("/ws/")) {
            headers.set(HttpHeaders.ACCESS_CONTROL_ALLOW_CREDENTIALS, "true");
        } else {
            headers.remove(HttpHeaders.ACCESS_CONTROL_ALLOW_CREDENTIALS);
        }
    }

    static final String DEFAULT_ALLOWED_HEADERS = "Content-Type, Authorization, X-Session-Client, X-Session-Subject, X-Ontocode-CSRF";

    private static String allowedHeaders(ServerWebExchange exchange) {
        String requested = exchange.getRequest().getHeaders().getFirst(HttpHeaders.ACCESS_CONTROL_REQUEST_HEADERS);
        return requested == null || requested.isBlank() ? DEFAULT_ALLOWED_HEADERS : requested;
    }

    private static void dedup(HttpHeaders headers, String name) {
        List<String> values = headers.get(name);
        if (values != null && values.size() > 1) {
            headers.set(name, values.get(0));
        }
    }

    @Bean
    @Order(-2)
    public ErrorWebExceptionHandler corsErrorWebExceptionHandler() {
        return (exchange, ex) -> {
            addCorsHeaders(exchange);
            ServerHttpResponse response = exchange.getResponse();
            if (!response.isCommitted()) {
                HttpStatus status = resolveStatus(ex);
                response.setStatusCode(status);
                response.getHeaders().setContentType(org.springframework.http.MediaType.APPLICATION_JSON);
                String body = "{\"error\":\"" + status.getReasonPhrase() + "\"}";
                org.springframework.core.io.buffer.DataBuffer buf =
                        response.bufferFactory().wrap(body.getBytes(java.nio.charset.StandardCharsets.UTF_8));
                return response.writeWith(Mono.just(buf));
            }
            return Mono.empty();
        };
    }

    static HttpStatus resolveStatus(Throwable ex) {
        if (ex instanceof ResponseStatusException statusEx) {
            HttpStatus declared = HttpStatus.resolve(statusEx.getStatusCode().value());
            if (declared != null) {
                return declared;
            }
        }
        String className = ex.getClass().getName();
        String message = ex.getMessage();
        boolean isTimeout = ex instanceof java.util.concurrent.TimeoutException
                || className.contains("TimeoutException")
                || (message != null && message.toLowerCase().contains("timeout"));
        return isTimeout ? HttpStatus.GATEWAY_TIMEOUT : HttpStatus.BAD_GATEWAY;
    }

    private void addCorsHeaders(ServerWebExchange exchange) {
        ServerHttpResponse response = exchange.getResponse();
        if (response.isCommitted()
                || response.getStatusCode() == HttpStatus.SWITCHING_PROTOCOLS) {
            return;
        }
        HttpHeaders headers = response.getHeaders();
        String origin = exchange.getRequest().getHeaders().getOrigin();
        headers.remove(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN);
        headers.remove(HttpHeaders.ACCESS_CONTROL_ALLOW_CREDENTIALS);
        headers.remove(HttpHeaders.ACCESS_CONTROL_EXPOSE_HEADERS);
        if (origin != null && !origin.isEmpty()) {
            headers.set(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, origin);
            credentials(exchange, headers);
        } else {
            headers.set(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, "*");
        }
        headers.set(HttpHeaders.ACCESS_CONTROL_EXPOSE_HEADERS, "*");
        headers.set(HttpHeaders.ACCESS_CONTROL_MAX_AGE, "3600");
    }
}