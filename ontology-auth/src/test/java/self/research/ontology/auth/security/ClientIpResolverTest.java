package self.research.ontology.auth.security;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

import static org.junit.jupiter.api.Assertions.assertEquals;

class ClientIpResolverTest {

    private static MockHttpServletRequest request(String remote, String forwardedFor) {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setRemoteAddr(remote);
        if (forwardedFor != null) {
            request.addHeader("X-Forwarded-For", forwardedFor);
        }
        return request;
    }

    @Test
    void publicPeerIgnoresAForgedForwardedForHeader() {
        assertEquals("203.0.113.9", ClientIpResolver.resolve(request("203.0.113.9", "1.1.1.1")));
    }

    @Test
    void trustedProxyUsesTheLastEntryItAdded() {
        assertEquals("198.51.100.4", ClientIpResolver.resolve(request("172.18.0.5", "9.9.9.9, 198.51.100.4")));
    }

    @Test
    void noForwardedForUsesThePeerAddress() {
        assertEquals("10.0.0.7", ClientIpResolver.resolve(request("10.0.0.7", null)));
    }

    @Test
    void privateRangeBoundariesAreRecognised() {
        assertEquals("1.2.3.4", ClientIpResolver.resolve(request("172.31.255.1", "x, 1.2.3.4")));
        assertEquals("172.32.0.1", ClientIpResolver.resolve(request("172.32.0.1", "8.8.8.8")));
    }
}
