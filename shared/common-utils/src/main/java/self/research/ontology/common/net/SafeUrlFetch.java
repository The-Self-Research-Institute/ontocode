package self.research.ontology.common.net;

import org.apache.hc.client5.http.DnsResolver;
import org.apache.hc.client5.http.classic.methods.HttpGet;
import org.apache.hc.client5.http.config.ConnectionConfig;
import org.apache.hc.client5.http.config.RequestConfig;
import org.apache.hc.client5.http.impl.classic.CloseableHttpClient;
import org.apache.hc.client5.http.impl.classic.HttpClients;
import org.apache.hc.client5.http.impl.io.PoolingHttpClientConnectionManager;
import org.apache.hc.client5.http.impl.io.PoolingHttpClientConnectionManagerBuilder;
import org.apache.hc.core5.http.Header;
import org.apache.hc.core5.http.HttpEntity;
import org.apache.hc.core5.http.HttpHost;
import org.apache.hc.core5.util.Timeout;

import java.io.IOException;
import java.io.InputStream;
import java.net.Inet4Address;
import java.net.Inet6Address;
import java.net.InetAddress;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.net.URL;
import java.net.UnknownHostException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.function.Predicate;

public final class SafeUrlFetch {

    @FunctionalInterface
    interface Resolver {
        InetAddress[] resolve(String host) throws IOException;
    }

    private record Fetched(Path file, URI redirect) {
    }

    public record Limits(int connectTimeoutMs, int readTimeoutMs, Predicate<String> hostAllowed, long totalTimeoutMs,
                         Predicate<String> internalHostAllowed) {
        public static final Limits DEFAULT = new Limits(15_000, 60_000, host -> true, 0);

        public Limits(int connectTimeoutMs, int readTimeoutMs, Predicate<String> hostAllowed) {
            this(connectTimeoutMs, readTimeoutMs, hostAllowed, 0);
        }

        public Limits(int connectTimeoutMs, int readTimeoutMs, Predicate<String> hostAllowed, long totalTimeoutMs) {
            this(connectTimeoutMs, readTimeoutMs, hostAllowed, totalTimeoutMs, host -> true);
        }
    }

    public static final class BlockedAddressException extends UnknownHostException {
        public BlockedAddressException() {
            super(INTERNAL_MESSAGE);
        }
    }

    public static final class HostNotAllowedException extends IOException {
        public HostNotAllowedException() {
            super(NOT_ALLOWED_MESSAGE);
        }
    }

    public static final class TooLargeException extends IOException {
        public TooLargeException(long maxBytes) {
            super("The download is larger than " + maxBytes + " bytes");
        }
    }

    public static final class HttpStatusException extends IOException {
        private final int status;

        public HttpStatusException(int status) {
            super("HTTP " + status);
            this.status = status;
        }

        public int status() {
            return status;
        }
    }

    private static final int MAX_REDIRECTS = 5;
    private static final String INTERNAL_MESSAGE = "The URL points to an internal address";
    private static final String NOT_ALLOWED_MESSAGE = "The URL's host is not on the allowed list";

    private SafeUrlFetch() {
    }

    public static URL requirePublicHttpUrl(String uri) throws IOException {
        URI parsed = requireHttpUri(uri);
        vet(InetAddress.getAllByName(parsed.getHost()), SafeUrlFetch::isInternal);
        return parsed.toURL();
    }

    private static URI requireHttpUri(String uri) throws IOException {
        URI parsed;
        try {
            parsed = URI.create(uri.trim());
        } catch (IllegalArgumentException e) {
            throw new IOException("Not a valid URL");
        }
        String scheme = parsed.getScheme();
        if (scheme == null || !(scheme.equalsIgnoreCase("http") || scheme.equalsIgnoreCase("https"))) {
            throw new IOException("Only http and https URLs can be fetched");
        }
        String host = parsed.getHost();
        if (host == null || host.isBlank() || parsed.getUserInfo() != null) {
            throw new IOException("The URL has no usable host");
        }
        return parsed;
    }

    private static InetAddress[] vet(InetAddress[] addresses, Predicate<InetAddress> internal)
            throws UnknownHostException {
        if (addresses == null || addresses.length == 0) {
            throw new UnknownHostException("The host could not be found");
        }
        for (InetAddress address : addresses) {
            if (internal.test(address)) {
                throw new BlockedAddressException();
            }
        }
        return addresses;
    }

    static boolean isInternal(InetAddress address) {
        if (address.isAnyLocalAddress() || address.isLoopbackAddress() || address.isLinkLocalAddress()
                || address.isSiteLocalAddress() || address.isMulticastAddress()) {
            return true;
        }
        byte[] bytes = address.getAddress();
        if (address instanceof Inet4Address) {
            int first = bytes[0] & 0xff;
            int second = bytes[1] & 0xff;
            int third = bytes[2] & 0xff;
            return first == 0
                    || (first == 100 && second >= 64 && second <= 127)
                    || (first == 192 && second == 0 && (third == 0 || third == 2))
                    || (first == 192 && second == 88 && third == 99)
                    || (first == 198 && (second == 18 || second == 19))
                    || (first == 198 && second == 51 && third == 100)
                    || (first == 203 && second == 0 && third == 113)
                    || first >= 240;
        }
        if (address instanceof Inet6Address) {
            if (allZero(bytes, 0, 10) && (bytes[10] & 0xff) == 0xff && (bytes[11] & 0xff) == 0xff) {
                return isInternal(embeddedIpv4(bytes));
            }
            if (allZero(bytes, 0, 12)) {
                return true;
            }
            int first = bytes[0] & 0xff;
            int second = bytes[1] & 0xff;
            int third = bytes[2] & 0xff;
            int fourth = bytes[3] & 0xff;
            return (first & 0xfe) == 0xfc
                    || (first == 0x20 && second == 0x01 && third == 0x0d && fourth == 0xb8)
                    || (first == 0x20 && second == 0x01 && third == 0 && fourth == 0)
                    || (first == 0x20 && second == 0x02)
                    || (first == 0x01 && second == 0 && allZero(bytes, 2, 8))
                    || (first == 0x00 && second == 0x64 && third == 0xff && fourth == 0x9b);
        }
        return false;
    }

    private static InetAddress embeddedIpv4(byte[] bytes) {
        try {
            return InetAddress.getByAddress(Arrays.copyOfRange(bytes, 12, 16));
        } catch (UnknownHostException e) {
            throw new IllegalStateException(e);
        }
    }

    private static boolean allZero(byte[] bytes, int from, int to) {
        for (int i = from; i < to; i++) {
            if (bytes[i] != 0) {
                return false;
            }
        }
        return true;
    }

    public static Path downloadToTemp(String uri, long maxBytes, boolean allowInternal) throws IOException {
        return downloadToTemp(uri, maxBytes, allowInternal, Limits.DEFAULT, InetAddress::getAllByName);
    }

    public static Path downloadToTemp(String uri, long maxBytes, boolean allowInternal, Limits limits)
            throws IOException {
        return downloadToTemp(uri, maxBytes, allowInternal, limits, InetAddress::getAllByName);
    }

    static Path downloadToTemp(String uri, long maxBytes, boolean allowInternal, Resolver resolver)
            throws IOException {
        return downloadToTemp(uri, maxBytes, allowInternal, Limits.DEFAULT, resolver);
    }

    static Path downloadToTemp(String uri, long maxBytes, boolean allowInternal, Limits limits, Resolver resolver)
            throws IOException {
        return downloadToTemp(uri, maxBytes, allowInternal, limits, resolver, SafeUrlFetch::isInternal);
    }

    static Path downloadToTemp(String uri, long maxBytes, boolean allowInternal, Limits limits, Resolver resolver,
                               Predicate<InetAddress> internal) throws IOException {
        long deadline = limits.totalTimeoutMs() > 0 ? System.nanoTime() + limits.totalTimeoutMs() * 1_000_000L : 0;
        URI current = requireHttpUri(uri);
        for (int hop = 0; hop <= MAX_REDIRECTS; hop++) {
            String host = current.getHost().toLowerCase(java.util.Locale.ROOT);
            if (!limits.hostAllowed().test(host)) {
                throw new HostNotAllowedException();
            }
            InetAddress[] addresses = resolver.resolve(current.getHost());
            if (!allowInternal || !limits.internalHostAllowed().test(host)) {
                vet(addresses, internal);
            }
            Fetched fetched = fetchOnce(current, addresses, maxBytes, deadline, limits);
            if (fetched.file() != null) {
                return fetched.file();
            }
            current = requireHttpUri(fetched.redirect().toString());
        }
        throw new IOException("Too many redirects");
    }

    private static Fetched fetchOnce(URI target, InetAddress[] addresses, long maxBytes, long deadline, Limits limits)
            throws IOException {
        DnsResolver dns = new DnsResolver() {
            @Override
            public InetAddress[] resolve(String host) throws UnknownHostException {
                if (!target.getHost().equalsIgnoreCase(host)) {
                    throw new BlockedAddressException();
                }
                return addresses.clone();
            }

            @Override
            public String resolveCanonicalHostname(String host) {
                return host;
            }
        };
        PoolingHttpClientConnectionManager manager = PoolingHttpClientConnectionManagerBuilder.create()
                .setDnsResolver(dns)
                .setMaxConnTotal(1)
                .setMaxConnPerRoute(1)
                .setDefaultConnectionConfig(ConnectionConfig.custom()
                        .setConnectTimeout(Timeout.ofMilliseconds(limits.connectTimeoutMs()))
                        .setSocketTimeout(Timeout.ofMilliseconds(limits.readTimeoutMs()))
                        .build())
                .build();
        RequestConfig requestConfig = RequestConfig.custom()
                .setRedirectsEnabled(false)
                .setResponseTimeout(Timeout.ofMilliseconds(limits.readTimeoutMs()))
                .build();
        try (CloseableHttpClient client = HttpClients.custom()
                .setConnectionManager(manager)
                .setDefaultRequestConfig(requestConfig)
                .disableAutomaticRetries()
                .disableRedirectHandling()
                .disableCookieManagement()
                .build()) {
            HttpHost destination = new HttpHost(target.getScheme(), target.getHost(), target.getPort());
            URI ascii = URI.create(target.toASCIIString());
            String path = ascii.getRawPath();
            if (path == null || path.isEmpty()) {
                path = "/";
            }
            if (!path.startsWith("/") || path.startsWith("//") || path.indexOf('\\') >= 0) {
                throw new IOException("Ambiguous import path");
            }
            HttpGet get = new HttpGet("/");
            get.setPath(ascii.getRawQuery() == null ? path : path + "?" + ascii.getRawQuery());
            return readResponse(client, destination, get, target, maxBytes, deadline);
        }
    }

    private static Fetched readResponse(CloseableHttpClient client, HttpHost destination, HttpGet get,
                                        URI target, long maxBytes, long deadline) throws IOException {
        get.setHeader("Accept", "application/rdf+xml, text/turtle, application/n-triples, */*");
        return client.execute(destination, get, response -> {
            int code = response.getCode();
            if (code >= 300 && code < 400) {
                Header location = response.getFirstHeader("Location");
                get.cancel();
                if (location == null || location.getValue().isBlank()) {
                    throw new IOException("Redirect without a location");
                }
                try {
                    return new Fetched(null, target.resolve(location.getValue().trim()));
                } catch (IllegalArgumentException e) {
                    throw new IOException("Bad redirect", e);
                }
            }
            if (code < 200 || code >= 300) {
                get.cancel();
                throw new HttpStatusException(code);
            }
            HttpEntity entity = response.getEntity();
            if (entity == null) {
                throw new IOException("The server sent no content");
            }
            Path tmp = Files.createTempFile("owl-import-", suffixOf(target));
            InputStream in = entity.getContent();
            try {
                copyBounded(in, tmp, maxBytes, deadline);
                in.close();
            } catch (IOException | RuntimeException e) {
                get.cancel();
                closeQuietly(in);
                Files.deleteIfExists(tmp);
                throw e;
            }
            return new Fetched(tmp, null);
        });
    }

    private static void closeQuietly(InputStream in) {
        try {
            in.close();
        } catch (IOException | RuntimeException ignored) {
        }
    }

    private static String suffixOf(URI url) {
        String path = url.getPath() == null ? "" : url.getPath();
        String leaf = path.substring(path.lastIndexOf('/') + 1);
        return leaf.contains(".") ? leaf.substring(leaf.lastIndexOf('.')) : ".owl";
    }

    private static void copyBounded(InputStream in, Path target, long maxBytes, long deadline) throws IOException {
        try (var out = Files.newOutputStream(target, java.nio.file.StandardOpenOption.TRUNCATE_EXISTING)) {
            byte[] buffer = new byte[64 * 1024];
            long total = 0;
            int read;
            while ((read = in.read(buffer)) != -1) {
                total += read;
                if (total > maxBytes) {
                    throw new TooLargeException(maxBytes);
                }
                if (deadline != 0 && System.nanoTime() > deadline) {
                    throw new SocketTimeoutException("The download took too long");
                }
                out.write(buffer, 0, read);
            }
        }
    }
}
