package self.research.ontology.owlEditor.service;

import org.eclipse.rdf4j.http.client.spi.HttpRequest;
import org.eclipse.rdf4j.http.client.spi.HttpResponse;
import org.eclipse.rdf4j.http.client.spi.RDF4JHttpClient;
import org.eclipse.rdf4j.http.client.spi.RDF4JHttpClientConfig;
import org.eclipse.rdf4j.http.client.spi.RDF4JHttpClients;

import java.io.IOException;
import java.time.Duration;

import java.util.concurrent.TimeUnit;
import java.util.function.LongSupplier;

final class FusekiHttpClients {

    static final String HTTP_CLIENT_FACTORY = "apache5";
    static final int MAX_CONNECTIONS = 60;
    static final int CONNECT_TIMEOUT_MILLIS = 30_000;
    static final int SOCKET_TIMEOUT_MILLIS = 7_200_000;
    static final int POOL_WAIT_MILLIS = 10_000;
    static final int COUNT_BUDGET_MILLIS = 25_000;
    private static final ThreadLocal<Long> COUNT_DEADLINE = new ThreadLocal<>();

    private FusekiHttpClients() {
    }

    static String basicAuth(String user, String password) {
        return "Basic " + java.util.Base64.getEncoder().encodeToString(
                (user + ":" + password).getBytes(java.nio.charset.StandardCharsets.UTF_8));
    }

    static long boundedCount(LongSupplier count) {
        COUNT_DEADLINE.set(System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(COUNT_BUDGET_MILLIS));
        try {
            return count.getAsLong();
        } finally {
            COUNT_DEADLINE.remove();
        }
    }

    private static int remainingCountMillis() {
        Long deadline = COUNT_DEADLINE.get();
        if (deadline == null) {
            return 0;
        }
        long remaining = deadline - System.nanoTime();
        if (remaining <= 0) {
            throw new IllegalStateException("Fuseki graph count exceeded its time budget");
        }
        return Math.max(1, (int) TimeUnit.NANOSECONDS.toMillis(remaining));
    }

    static int countQueryTimeoutSeconds() {
        return (remainingCountMillis() + 999) / 1000;
    }

    static RDF4JHttpClient pooled(String basicAuthHeader) {
        RDF4JHttpClientConfig.Builder config = RDF4JHttpClientConfig.newBuilder()
                .maxConnectionsTotal(MAX_CONNECTIONS)
                .maxConnectionsPerRoute(MAX_CONNECTIONS)
                .connectTimeoutMs(CONNECT_TIMEOUT_MILLIS)
                .socketTimeoutMs(SOCKET_TIMEOUT_MILLIS)
                .connectionRequestTimeoutMs(POOL_WAIT_MILLIS);
        if (basicAuthHeader != null) {
            config.defaultHeader("Authorization", basicAuthHeader);
        }
        return new CountBoundedClient(RDF4JHttpClients.factory(HTTP_CLIENT_FACTORY).create(config.build()));
    }

    private static final class CountBoundedClient implements RDF4JHttpClient {

        private final RDF4JHttpClient delegate;

        CountBoundedClient(RDF4JHttpClient delegate) {
            this.delegate = delegate;
        }

        @Override
        public HttpResponse execute(HttpRequest request) throws IOException {
            int remaining = remainingCountMillis();
            if (remaining <= 0) {
                return delegate.execute(request);
            }
            Duration budget = Duration.ofMillis(remaining);
            Duration bounded = request.getResponseTimeout()
                    .map(existing -> existing.compareTo(budget) < 0 ? existing : budget)
                    .orElse(budget);
            return delegate.execute(HttpRequest.copyOf(request, request.getUri()).responseTimeout(bounded).build());
        }

        @Override
        public void close() {
            delegate.close();
        }
    }
}
