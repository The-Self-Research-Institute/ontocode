package self.research.ontology.auth.controller;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import self.research.ontology.auth.repository.JdbcPlaygroundRepository;
import self.research.ontology.auth.repository.PlaygroundRepository;
import self.research.ontology.auth.service.PlaygroundService;
import self.research.ontology.common.db.testing.EmbeddedTestDatabase;

import jakarta.servlet.http.Cookie;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class PlaygroundControllerTest {

    private final JdbcTemplate jdbc = EmbeddedTestDatabase.jdbc();
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        jdbc.update("delete from playground_interest");
        jdbc.update("delete from playground_visit_day");
        mvc = mvcFor(new JdbcPlaygroundRepository(jdbc, EmbeddedTestDatabase.transactions()));
    }

    private static MockMvc mvcFor(PlaygroundRepository repository) {
        PlaygroundService service = new PlaygroundService(repository, "s", "", 5, 60, 1000, 180);
        return MockMvcBuilders.standaloneSetup(new PlaygroundController(service)).build();
    }

    private static MockHttpServletRequestBuilder interest(String json) {
        return interestFrom(json, "https://ontocode.example");
    }

    private static MockHttpServletRequestBuilder interestFrom(String json, String origin) {
        return post("/api/playground/interest")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-Ontocode-Playground", "1")
                .header("Host", "ontocode.example")
                .header("Origin", origin)
                .with(r -> { r.setRemoteAddr("203.0.113.9"); return r; })
                .content(json);
    }

    private long rows(String table) {
        return jdbc.queryForObject("select count(*) from " + table, Long.class);
    }

    @Test
    void validSubmissionReturns201AndSetsAHardenedCookie() throws Exception {
        MvcResult result = mvc.perform(interest("{\"email\":\"a@x.org\",\"consent\":true}")
                        .header("X-Forwarded-Proto", "https"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("saved"))
                .andReturn();

        String cookie = result.getResponse().getHeader("Set-Cookie");
        assertNotNull(cookie);
        assertTrue(cookie.startsWith("ontocode_pg_interest="));
        assertTrue(cookie.contains("HttpOnly"));
        assertTrue(cookie.contains("Secure"));
        assertTrue(cookie.contains("SameSite=Strict"));
        assertTrue(cookie.contains("Path=/api/playground"));
        assertEquals(1, rows("playground_interest"));
    }

    @Test
    void secondSubmissionWithTheCookieReturns200Already() throws Exception {
        MvcResult first = mvc.perform(interest("{\"consent\":true}")).andExpect(status().isCreated()).andReturn();
        String value = first.getResponse().getHeader("Set-Cookie").split(";")[0].split("=")[1];

        mvc.perform(interest("{\"consent\":true}").cookie(new Cookie("ontocode_pg_interest", value)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("already"))
                .andExpect(jsonPath("$.canAddEmail").value(true));

        assertEquals(1, rows("playground_interest"));
    }

    @Test
    void sameEmailFromADifferentBrowserIsIndistinguishableFromAFirstSubmission() throws Exception {
        MvcResult first = mvc.perform(interest("{\"email\":\"s@x.org\",\"consent\":true}")).andReturn();
        MvcResult second = mvc.perform(interest("{\"email\":\"s@x.org\",\"consent\":true}")).andReturn();

        assertEquals(first.getResponse().getStatus(), second.getResponse().getStatus());
        assertEquals(first.getResponse().getContentAsString(), second.getResponse().getContentAsString());
    }

    @Test
    void invalidEmailReturns400WithAShortCode() throws Exception {
        mvc.perform(interest("{\"email\":\"nope\",\"consent\":true}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("invalid_email"));
    }

    @Test
    void missingConsentReturns400() throws Exception {
        mvc.perform(interest("{\"email\":\"a@x.org\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("consent_required"));
    }

    @Test
    void honeypotLooksLikeSuccessButStoresNothing() throws Exception {
        MvcResult result = mvc.perform(interest("{\"email\":\"b@x.org\",\"consent\":true,\"website\":\"spam\"}"))
                .andExpect(status().isCreated())
                .andReturn();

        assertNull(result.getResponse().getHeader("Set-Cookie"));
        assertEquals(0, rows("playground_interest"));
    }

    @Test
    void requestWithoutTheGuardHeaderIsForbidden() throws Exception {
        mvc.perform(post("/api/playground/interest").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"consent\":true}"))
                .andExpect(status().isForbidden());
        assertEquals(0, rows("playground_interest"));
    }

    @Test
    void requestFromAnotherOriginIsForbidden() throws Exception {
        mvc.perform(interestFrom("{\"consent\":true}", "https://evil.example"))
                .andExpect(status().isForbidden());
        assertEquals(0, rows("playground_interest"));
    }

    @Test
    void nonJsonBodyIsRejected() throws Exception {
        mvc.perform(post("/api/playground/interest").contentType(MediaType.TEXT_PLAIN)
                        .header("X-Ontocode-Playground", "1").content("consent=true"))
                .andExpect(status().isUnsupportedMediaType());
    }

    @Test
    void sixthSubmissionFromOneIpReturns429() throws Exception {
        for (int i = 0; i < 5; i++) {
            mvc.perform(interest("{\"email\":\"u" + i + "@x.org\",\"consent\":true}")).andExpect(status().isCreated());
        }

        mvc.perform(interest("{\"email\":\"u9@x.org\",\"consent\":true}"))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.error").value("rate_limited"));
    }

    @Test
    void databaseFailureReturns503WithAPlainCodeAndNoDetails() throws Exception {
        PlaygroundRepository broken = mock(PlaygroundRepository.class);
        when(broken.recordInterest(any(), any(), any(), any(), anyInt(), any()))
                .thenThrow(new DataAccessResourceFailureException("password=secret host=db"));

        MvcResult result = mvcFor(broken).perform(interest("{\"consent\":true}"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error").value("unavailable"))
                .andReturn();

        assertFalse(result.getResponse().getContentAsString().contains("secret"));
    }

    @Test
    void visitReturns204AndCountsOncePerDay() throws Exception {
        for (int i = 0; i < 3; i++) {
            mvc.perform(post("/api/playground/visit").header("X-Ontocode-Playground", "1")
                            .header("User-Agent", "Mozilla/5.0")
                            .with(r -> { r.setRemoteAddr("203.0.113.9"); return r; }))
                    .andExpect(status().isNoContent());
        }

        assertEquals(1, rows("playground_visit_day"));
    }

    @Test
    void visitWithoutTheGuardHeaderIsForbidden() throws Exception {
        mvc.perform(post("/api/playground/visit")).andExpect(status().isForbidden());
        assertEquals(0, rows("playground_visit_day"));
    }

    @Test
    void forgedForwardedForFromAPublicAddressDoesNotChangeTheVisitor() throws Exception {
        for (String forged : new String[]{"1.1.1.1", "2.2.2.2", "3.3.3.3"}) {
            mvc.perform(post("/api/playground/visit").header("X-Ontocode-Playground", "1")
                            .header("User-Agent", "ua").header("X-Forwarded-For", forged)
                            .with(r -> { r.setRemoteAddr("203.0.113.9"); return r; }))
                    .andExpect(status().isNoContent());
        }

        assertEquals(1, rows("playground_visit_day"));
    }
}
