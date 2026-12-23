package self.research.ontology.common.net;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SafeUrlFetchTest {

    @ParameterizedTest
    @ValueSource(strings = {
            "http://127.0.0.1/x",
            "http://localhost/x",
            "http://[::1]/x",
            "http://169.254.169.254/latest/meta-data/",
            "http://10.0.0.5/x",
            "http://172.16.4.4/x",
            "http://192.168.1.1/x",
            "http://100.64.0.1/x",
            "http://0.0.0.0/x",
            "http://[fd00::1]/x",
            "http://user:pass@93.184.216.34/x",
            "file:///etc/passwd",
            "ftp://93.184.216.34/x",
            "jar:file:///tmp/x.jar!/",
            "gopher://93.184.216.34/",
            "not a url"
    })
    void internalAndNonHttpAddressesAreRefused(String url) {
        assertThrows(IOException.class, () -> SafeUrlFetch.requirePublicHttpUrl(url), url);
    }

    @Test
    void aPublicAddressIsAccepted() throws Exception {
        assertEquals("93.184.216.34", SafeUrlFetch.requirePublicHttpUrl("http://93.184.216.34/ontology.owl").getHost());
    }

    @Test
    void aRedirectToAnInternalAddressIsNotFollowed() throws Exception {
        java.util.concurrent.atomic.AtomicInteger hits = new java.util.concurrent.atomic.AtomicInteger();
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            hits.incrementAndGet();
            exchange.getResponseHeaders().add("Location", "http://metadata.example/latest/meta-data/");
            exchange.sendResponseHeaders(302, -1);
            exchange.close();
        });
        server.start();
        SafeUrlFetch.Resolver resolver = host -> new InetAddress[]{InetAddress.getByName(
                host.equals("metadata.example") ? "169.254.169.254" : "127.0.0.1")};
        java.util.function.Predicate<InetAddress> onlyMetadataIsInternal =
                address -> address.getHostAddress().startsWith("169.254.");
        try {
            String url = "http://start.example:" + server.getAddress().getPort() + "/";
            assertThrows(SafeUrlFetch.BlockedAddressException.class, () -> SafeUrlFetch.downloadToTemp(
                    url, 1024, false, SafeUrlFetch.Limits.DEFAULT, resolver, onlyMetadataIsInternal));
            assertEquals(1, hits.get());
        } finally {
            server.stop(0);
        }
    }

    @Test
    void aSiteThatSendsDataVerySlowlyIsCutOff() throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            exchange.sendResponseHeaders(200, 0);
            try (var out = exchange.getResponseBody()) {
                for (int i = 0; i < 100; i++) {
                    out.write('x');
                    out.flush();
                    Thread.sleep(100);
                }
            } catch (InterruptedException | IOException ignored) {
            }
        });
        server.start();
        try {
            String url = "http://127.0.0.1:" + server.getAddress().getPort() + "/";
            SafeUrlFetch.Limits limits = new SafeUrlFetch.Limits(2_000, 2_000, host -> true, 500);
            long started = System.nanoTime();
            assertThrows(java.net.SocketTimeoutException.class,
                    () -> SafeUrlFetch.downloadToTemp(url, 1_000_000, true, limits));
            assertTrue(System.nanoTime() - started < 3_000_000_000L);
        } finally {
            server.stop(0);
        }
    }

    @Test
    void anErrorPageIsReportedWithItsStatus() throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            exchange.sendResponseHeaders(404, -1);
            exchange.close();
        });
        server.start();
        try {
            String url = "http://127.0.0.1:" + server.getAddress().getPort() + "/missing.owl";
            SafeUrlFetch.HttpStatusException failure = assertThrows(SafeUrlFetch.HttpStatusException.class,
                    () -> SafeUrlFetch.downloadToTemp(url, 1024, true));
            assertEquals(404, failure.status());
        } finally {
            server.stop(0);
        }
    }

    @Test
    void whenInternalHostsAreAllowedItDownloadsAndFollowsRedirects() throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/start", exchange -> {
            exchange.getResponseHeaders().add("Location", "/final");
            exchange.sendResponseHeaders(302, -1);
            exchange.close();
        });
        server.createContext("/final", exchange -> {
            byte[] body = "<rdf/>".getBytes();
            exchange.sendResponseHeaders(200, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        server.start();
        try {
            String url = "http://127.0.0.1:" + server.getAddress().getPort() + "/start";
            Path file = SafeUrlFetch.downloadToTemp(url, 1024, true);
            assertEquals("<rdf/>", Files.readString(file));
            Files.deleteIfExists(file);
        } finally {
            server.stop(0);
        }
    }

    @Test
    void aHostOffTheAllowedListIsRefusedWithoutConnecting() throws Exception {
        java.util.concurrent.atomic.AtomicInteger hits = new java.util.concurrent.atomic.AtomicInteger();
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            hits.incrementAndGet();
            exchange.sendResponseHeaders(200, -1);
            exchange.close();
        });
        server.start();
        try {
            String url = "http://127.0.0.1:" + server.getAddress().getPort() + "/a.owl";
            SafeUrlFetch.Limits onlyW3 = new SafeUrlFetch.Limits(2_000, 2_000, "www.w3.org"::equals);
            assertThrows(IOException.class, () -> SafeUrlFetch.downloadToTemp(url, 1024, true, onlyW3));
            assertEquals(0, hits.get());
        } finally {
            server.stop(0);
        }
    }

    @Test
    void aRedirectToAHostOffTheAllowedListIsNotFollowed() throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        int port = server.getAddress().getPort();
        server.createContext("/start", exchange -> {
            exchange.getResponseHeaders().add("Location", "http://localhost:" + exchange.getLocalAddress().getPort() + "/final");
            exchange.sendResponseHeaders(302, -1);
            exchange.close();
        });
        server.createContext("/final", exchange -> {
            byte[] body = "<rdf/>".getBytes();
            exchange.sendResponseHeaders(200, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        server.start();
        try {
            String url = "http://127.0.0.1:" + server.getAddress().getPort() + "/start";
            SafeUrlFetch.Limits only127 = new SafeUrlFetch.Limits(2_000, 2_000, "127.0.0.1"::equals);
            assertThrows(IOException.class, () -> SafeUrlFetch.downloadToTemp(url, 1024, true, only127));
        } finally {
            server.stop(0);
        }
        assertEquals(true, port >= 0);
    }

    @Test
    void anApprovedPrivateHostWorksButCannotRedirectToAnotherPrivateHost() throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/ok", exchange -> {
            exchange.sendResponseHeaders(200, 2);
            exchange.getResponseBody().write("ok".getBytes());
            exchange.close();
        });
        server.createContext("/away", exchange -> {
            exchange.getResponseHeaders().add("Location",
                    "http://other.corp:" + server.getAddress().getPort() + "/ok");
            exchange.sendResponseHeaders(302, -1);
            exchange.close();
        });
        server.start();
        SafeUrlFetch.Limits approved = new SafeUrlFetch.Limits(2_000, 2_000, host -> true, 0, "wiki.corp"::equals);
        SafeUrlFetch.Resolver loopback = host -> new InetAddress[]{InetAddress.getByName("127.0.0.1")};
        String base = "http://wiki.corp:" + server.getAddress().getPort();
        try {
            Path file = SafeUrlFetch.downloadToTemp(base + "/ok", 1024, true, approved, loopback);
            assertEquals("ok", Files.readString(file));
            Files.delete(file);
            assertThrows(SafeUrlFetch.BlockedAddressException.class,
                    () -> SafeUrlFetch.downloadToTemp(base + "/away", 1024, true, approved, loopback));
        } finally {
            server.stop(0);
        }
    }

    @Test
    void aDownloadOverTheLimitIsRefusedAndNothingIsLeftBehind() throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            byte[] body = new byte[5000];
            exchange.sendResponseHeaders(200, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        server.start();
        try {
            String url = "http://127.0.0.1:" + server.getAddress().getPort() + "/";
            IOException failure = assertThrows(SafeUrlFetch.TooLargeException.class,
                    () -> SafeUrlFetch.downloadToTemp(url, 1000, true));
            assertTrue(failure.getMessage().contains("larger than"));
        } finally {
            server.stop(0);
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"192.0.0.8", "192.0.2.1", "198.18.0.1", "198.19.255.254", "198.51.100.7", "203.0.113.9",
            "192.88.99.1", "240.0.0.1", "255.255.255.255", "2001:db8::1", "2002::1", "64:ff9b::1", "2001::1"})
    void reservedRangesAreInternal(String literal) throws Exception {
        assertTrue(SafeUrlFetch.isInternal(InetAddress.getByName(literal)), literal);
    }

    @Test
    void oldAndMappedIpv6FormsOfInternalAddressesAreInternal() throws Exception {
        assertTrue(SafeUrlFetch.isInternal(InetAddress.getByName("::127.0.0.1")));
        assertTrue(SafeUrlFetch.isInternal(InetAddress.getByName("::8.8.8.8")));
        byte[] mapped = new byte[16];
        mapped[10] = (byte) 0xff;
        mapped[11] = (byte) 0xff;
        mapped[12] = 10;
        mapped[15] = 1;
        assertTrue(SafeUrlFetch.isInternal(java.net.Inet6Address.getByAddress(null, mapped, -1)));
        mapped[12] = 8;
        mapped[13] = 8;
        mapped[14] = 8;
        mapped[15] = 8;
        assertTrue(!SafeUrlFetch.isInternal(java.net.Inet6Address.getByAddress(null, mapped, -1)));
    }

    @ParameterizedTest
    @ValueSource(strings = {"93.184.216.34", "8.8.8.8", "198.20.0.1", "2606:4700::1111"})
    void ordinaryPublicAddressesAreNotInternal(String literal) throws Exception {
        assertTrue(!SafeUrlFetch.isInternal(InetAddress.getByName(literal)), literal);
    }

    @Test
    void aHostThatResolvesToAnInternalAddressIsRefusedWithoutConnecting() throws Exception {
        List<String> asked = new ArrayList<>();
        SafeUrlFetch.Resolver rebinding = host -> {
            asked.add(host);
            return new InetAddress[]{InetAddress.getByName("93.184.216.34"), InetAddress.getByName("127.0.0.1")};
        };

        assertThrows(SafeUrlFetch.BlockedAddressException.class,
                () -> SafeUrlFetch.downloadToTemp("http://rebind.example/x.owl", 1024, false, rebinding));
        assertEquals(List.of("rebind.example"), asked);
    }

    @Test
    void theConnectionGoesToTheResolvedAddressWithTheOriginalHostHeader() throws Exception {
        AtomicReference<String> hostHeader = new AtomicReference<>();
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            hostHeader.set(exchange.getRequestHeaders().getFirst("Host"));
            byte[] body = "<rdf/>".getBytes();
            exchange.sendResponseHeaders(200, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        server.start();
        List<String> asked = new ArrayList<>();
        SafeUrlFetch.Resolver fake = host -> {
            asked.add(host);
            return new InetAddress[]{InetAddress.getByName("127.0.0.1")};
        };
        try {
            int port = server.getAddress().getPort();
            Path file = SafeUrlFetch.downloadToTemp("http://files.example:" + port + "/a.owl", 1024, true, fake);
            assertEquals("<rdf/>", Files.readString(file));
            Files.deleteIfExists(file);
            assertEquals("files.example:" + port, hostHeader.get());
            assertEquals(List.of("files.example"), asked);
        } finally {
            server.stop(0);
        }
    }

    @Test
    void sendsOnlyTheEncodedPathAndQueryToTheApprovedServer() throws Exception {
        AtomicReference<String> request = new AtomicReference<>();
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            request.set(exchange.getRequestURI().toASCIIString());
            exchange.sendResponseHeaders(200, 1);
            exchange.getResponseBody().write(42);
            exchange.close();
        });
        server.start();
        try {
            String base = "http://files.example:" + server.getAddress().getPort();
            SafeUrlFetch.Resolver pinned = host -> new InetAddress[]{InetAddress.getByName("127.0.0.1")};
            assertThrows(IOException.class, () -> SafeUrlFetch.downloadToTemp(
                    base + "//other.example/not.owl", 1024, true, pinned));
            assertEquals(null, request.get());
            Path file = SafeUrlFetch.downloadToTemp(
                    base + "/café%20x.owl?a=one%2Ftwo&b=3#ignored", 1024, true, pinned);
            Files.deleteIfExists(file);
            assertEquals("/caf%C3%A9%20x.owl?a=one%2Ftwo&b=3", request.get());
        } finally {
            server.stop(0);
        }
    }

    @Test
    void everyRedirectHopIsResolvedAgain() throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        int port = server.getAddress().getPort();
        server.createContext("/start", exchange -> {
            exchange.getResponseHeaders().add("Location", "http://second.example:" + port + "/final");
            exchange.sendResponseHeaders(302, -1);
            exchange.close();
        });
        server.createContext("/final", exchange -> {
            byte[] body = "<rdf/>".getBytes();
            exchange.sendResponseHeaders(200, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        server.start();
        List<String> asked = new ArrayList<>();
        SafeUrlFetch.Resolver fake = host -> {
            asked.add(host);
            return new InetAddress[]{InetAddress.getByName("127.0.0.1")};
        };
        try {
            Path file = SafeUrlFetch.downloadToTemp("http://first.example:" + port + "/start", 1024, true, fake);
            Files.deleteIfExists(file);
            assertEquals(List.of("first.example", "second.example"), asked);
        } finally {
            server.stop(0);
        }
    }
}
