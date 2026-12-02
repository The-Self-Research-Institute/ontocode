package self.research.ontology.owlEditor.config;

import jakarta.servlet.http.HttpServletRequest;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;

class OwnEmailUserIdFilterTest {

    private static MockHttpServletRequest request(String userIdParam) {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/ontology/p/expression/add-class-axiom");
        request.setAttribute(EditorApiAuthInterceptor.VERIFIED_EMAIL_ATTRIBUTE, "Ana@Example.org");
        request.setAttribute(EditorApiAuthInterceptor.VERIFIED_USER_ID_ATTRIBUTE, "user-1");
        if (userIdParam != null) {
            request.setParameter("userId", userIdParam);
        }
        request.setParameter("draft", "true");
        return request;
    }

    private static HttpServletRequest filtered(boolean desktop, MockHttpServletRequest request) throws Exception {
        MockFilterChain chain = new MockFilterChain();
        new OwnEmailUserIdFilter(desktop).doFilter(request, new MockHttpServletResponse(), chain);
        return (HttpServletRequest) chain.getRequest();
    }

    @Test
    void theCallersOwnEmailIsReplacedByTheirUserId() throws Exception {
        HttpServletRequest seen = filtered(false, request("ana@example.org"));

        assertEquals("user-1", seen.getParameter("userId"));
        assertArrayEquals(new String[] {"user-1"}, seen.getParameterValues("userId"));
        Map<String, String[]> parameters = seen.getParameterMap();
        assertArrayEquals(new String[] {"user-1"}, parameters.get("userId"));
        assertArrayEquals(new String[] {"true"}, parameters.get("draft"));
    }

    @Test
    void someoneElsesEmailIsLeftAlone() throws Exception {
        assertEquals("bob@example.org", filtered(false, request("bob@example.org")).getParameter("userId"));
    }

    @Test
    void aUserIdIsLeftAlone() throws Exception {
        assertEquals("user-2", filtered(false, request("user-2")).getParameter("userId"));
    }

    @Test
    void requestsWithoutAUserIdAreLeftAlone() throws Exception {
        assertEquals(null, filtered(false, request(null)).getParameter("userId"));
    }

    @Test
    void theDesktopAppKeepsItsOwnUserId() throws Exception {
        assertEquals("ana@example.org", filtered(true, request("ana@example.org")).getParameter("userId"));
    }

    @Test
    void withoutAVerifiedUserIdTheEmailIsLeftAlone() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setAttribute(EditorApiAuthInterceptor.VERIFIED_EMAIL_ATTRIBUTE, "ana@example.org");
        request.setParameter("userId", "ana@example.org");

        assertEquals("ana@example.org", filtered(false, request).getParameter("userId"));
    }
}
