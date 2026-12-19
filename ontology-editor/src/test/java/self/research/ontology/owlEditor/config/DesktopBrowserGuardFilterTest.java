package self.research.ontology.owlEditor.config;

import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

class DesktopBrowserGuardFilterTest {

    private static final String KEY = "launch-key-123";
    private static final String CHROME = "Mozilla/5.0 (Windows NT 10.0) Chrome/130 Safari/537.36";

    private final DesktopBrowserGuardFilter filter = new DesktopBrowserGuardFilter(KEY);

    private MockHttpServletRequest request(String method, String path, String origin, String key) {
        MockHttpServletRequest request = new MockHttpServletRequest(method, path);
        request.addHeader("User-Agent", CHROME);
        if (origin != null) {
            request.addHeader("Origin", origin);
        }
        if (key != null) {
            request.addHeader("X-Ontocode-Desktop-Key", key);
        }
        return request;
    }

    @Test
    void aWebsiteRequestWithoutTheKeyGets403AndNeverReachesTheApi() throws Exception {
        FilterChain chain = mock(FilterChain.class);
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request("GET", "/api/projects", "https://evil.example", null), response, chain);

        assertEquals(403, response.getStatus());
        assertTrue(response.getContentAsString().contains("Only the OntoCode window"));
        verify(chain, never()).doFilter(any(), any());
    }

    @Test
    void theAppWindowWithTheKeyPassesThrough() throws Exception {
        FilterChain chain = mock(FilterChain.class);
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request("POST", "/api/projects", "null", KEY), response, chain);

        assertEquals(200, response.getStatus());
        verify(chain).doFilter(any(), any());
    }

    @Test
    void aServerToServerCallWithoutBrowserHeadersPassesThrough() throws Exception {
        FilterChain chain = mock(FilterChain.class);
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/projects");
        request.addHeader("User-Agent", "Java-http-client/25");

        filter.doFilter(request, new MockHttpServletResponse(), chain);

        verify(chain).doFilter(any(), any());
    }

    @Test
    void preflightsAndHealthChecksPassThrough() throws Exception {
        FilterChain chain = mock(FilterChain.class);

        filter.doFilter(request("OPTIONS", "/api/projects", "https://evil.example", null), new MockHttpServletResponse(), chain);
        filter.doFilter(request("GET", "/actuator/health", "null", null), new MockHttpServletResponse(), chain);

        verify(chain, org.mockito.Mockito.times(2)).doFilter(any(), any());
    }

    @Test
    void withoutAConfiguredKeyNothingIsBlocked() throws Exception {
        FilterChain chain = mock(FilterChain.class);

        new DesktopBrowserGuardFilter("").doFilter(request("GET", "/api/projects", "https://evil.example", null),
                new MockHttpServletResponse(), chain);

        verify(chain).doFilter(any(), any());
    }
}
